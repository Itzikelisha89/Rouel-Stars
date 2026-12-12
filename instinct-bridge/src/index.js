// Instinct <-> WhatsApp bridge (Cloudflare Worker)
//
// You write on WhatsApp to a WhatsApp Cloud API number  -> the Worker emails
// your Instinct from your own Gmail -> Instinct replies by email -> a cron
// (every minute) picks the reply up and sends it back to you on WhatsApp.

import {
  base64UrlToBytes,
  bytesToBase64,
  buildMime,
  bytesToBase64Url,
  chunkText,
  extFor,
  header,
  hmacSha256Hex,
  htmlToText,
  normalizePhone,
  stripQuoted,
  timingSafeEqual,
  walkPayload,
  waTypeFor,
} from './lib.js';

const GMAIL = 'https://gmail.googleapis.com/gmail/v1/users/me';
const GMAIL_SCOPES = [
  'https://www.googleapis.com/auth/gmail.readonly',
  'https://www.googleapis.com/auth/gmail.send',
].join(' ');
const NEW_THREAD_SUBJECT = 'שיחה מוואטסאפ';
const MAX_WA_UPLOAD = 15 * 1024 * 1024;

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    try {
      if (url.pathname === '/webhook' && request.method === 'GET') return verifyWebhook(url, env);
      if (url.pathname === '/webhook' && request.method === 'POST') return await receiveWebhook(request, env, ctx);
      if (url.pathname === '/oauth/start') return await oauthStart(url, env);
      if (url.pathname === '/oauth/callback') return await oauthCallback(url, env);
      if (url.pathname === '/health') return await health(env);
      return new Response('Instinct bridge is running.', { status: 200 });
    } catch (err) {
      console.error('fetch error', err.stack || err);
      return new Response('error', { status: 500 });
    }
  },

  async scheduled(_event, env, ctx) {
    ctx.waitUntil(pollInstinctMail(env).catch((e) => console.error('poll error', e.stack || e)));
  },
};

// ---------------------------------------------------------------- WhatsApp in

function verifyWebhook(url, env) {
  const ok =
    url.searchParams.get('hub.mode') === 'subscribe' &&
    url.searchParams.get('hub.verify_token') === env.WA_VERIFY_TOKEN;
  return ok ? new Response(url.searchParams.get('hub.challenge')) : new Response('forbidden', { status: 403 });
}

async function receiveWebhook(request, env, ctx) {
  const raw = await request.text();
  const sig = (request.headers.get('x-hub-signature-256') || '').replace(/^sha256=/, '');
  const expected = await hmacSha256Hex(env.WA_APP_SECRET, raw);
  if (!sig || !timingSafeEqual(sig, expected)) return new Response('bad signature', { status: 401 });

  const body = JSON.parse(raw);
  const allowed = normalizePhone(env.ALLOWED_WA_NUMBER);
  for (const entry of body.entry || []) {
    for (const change of entry.changes || []) {
      for (const msg of change.value?.messages || []) {
        if (normalizePhone(msg.from) !== allowed) {
          console.log('ignored message from unknown number');
          continue;
        }
        ctx.waitUntil(handleWhatsAppMessage(env, msg).catch((e) => reportError(env, e)));
      }
    }
  }
  // Answer Meta right away; the work continues in waitUntil.
  return new Response('ok');
}

async function handleWhatsAppMessage(env, msg) {
  const seenKey = `seen:wa:${msg.id}`;
  if (await env.STATE.get(seenKey)) return; // Meta retries deliveries
  await env.STATE.put(seenKey, '1', { expirationTtl: 3 * 24 * 3600 });

  await waMarkRead(env, msg.id);
  await flushPending(env);

  const text = (msg.text?.body || '').trim();
  if (text === '/new' || text === '/חדש') {
    await env.STATE.delete('thread');
    await waSendText(env, '🆕 השיחה הבאה תתחיל בשרשור מייל חדש.');
    return;
  }

  const { body, attachments } = await whatsappToEmailContent(env, msg);
  if (!body && !attachments.length) {
    await waSendText(env, `⚠️ סוג ההודעה "${msg.type}" עוד לא נתמך.`);
    return;
  }
  await sendEmailToInstinct(env, body, attachments);
  await waReact(env, msg.id, '📨');
}

async function whatsappToEmailContent(env, msg) {
  switch (msg.type) {
    case 'text':
      return { body: msg.text.body, attachments: [] };

    case 'audio': {
      const media = await waDownloadMedia(env, msg.audio.id);
      const transcript = await transcribe(env, media);
      if (transcript) return { body: transcript, attachments: [] };
      return { body: '(הודעה קולית מצורפת)', attachments: [media] };
    }

    case 'image':
    case 'video':
    case 'document':
    case 'sticker': {
      const part = msg[msg.type];
      const media = await waDownloadMedia(env, part.id, part.filename);
      return { body: part.caption || '', attachments: [media] };
    }

    case 'location': {
      const l = msg.location;
      const name = [l.name, l.address].filter(Boolean).join(', ');
      return { body: `📍 ${name ? `${name}\n` : ''}https://maps.google.com/?q=${l.latitude},${l.longitude}`, attachments: [] };
    }

    case 'contacts': {
      const lines = (msg.contacts || []).map(
        (c) => `${c.name?.formatted_name || ''}: ${(c.phones || []).map((p) => p.phone).join(', ')}`,
      );
      return { body: `👤 ${lines.join('\n')}`, attachments: [] };
    }

    case 'interactive':
    case 'button':
      return {
        body:
          msg.button?.text ||
          msg.interactive?.button_reply?.title ||
          msg.interactive?.list_reply?.title ||
          '',
        attachments: [],
      };

    default:
      return { body: '', attachments: [] };
  }
}

async function transcribe(env, media) {
  if (env.GEMINI_API_KEY) return transcribeGemini(env, media);
  if (!env.ELEVENLABS_API_KEY) return '';
  const form = new FormData();
  form.append('model_id', 'scribe_v1');
  form.append('file', new Blob([media.bytes], { type: media.mimeType }), media.filename);
  const res = await fetch('https://api.elevenlabs.io/v1/speech-to-text', {
    method: 'POST',
    headers: { 'xi-api-key': env.ELEVENLABS_API_KEY },
    body: form,
  });
  if (!res.ok) {
    console.error('transcription failed', res.status, await res.text());
    return '';
  }
  const data = await res.json();
  return (data.text || '').trim();
}

async function transcribeGemini(env, media) {
  const model = env.GEMINI_MODEL || 'gemini-flash-latest';
  const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': env.GEMINI_API_KEY },
    body: JSON.stringify({
      contents: [{
        parts: [
          { inlineData: { mimeType: media.mimeType, data: bytesToBase64(media.bytes) } },
          { text: 'Transcribe this voice message verbatim in its original language (usually Hebrew). Output only the transcript.' },
        ],
      }],
    }),
  });
  if (!res.ok) {
    console.error('gemini transcription failed', res.status, await res.text());
    return '';
  }
  const data = await res.json();
  return (data.candidates?.[0]?.content?.parts || []).map((p) => p.text || '').join('').trim();
}

// ---------------------------------------------------------------- Gmail out

async function sendEmailToInstinct(env, body, attachments) {
  const thread = (await env.STATE.get('thread', 'json')) || {};
  const subject = thread.subject ? (/^re:/i.test(thread.subject) ? thread.subject : `Re: ${thread.subject}`) : NEW_THREAD_SUBJECT;
  const mime = buildMime({
    from: env.MY_EMAIL,
    to: env.INSTINCT_EMAIL,
    subject,
    text: body || ' ',
    inReplyTo: thread.lastMessageId,
    references: thread.references || thread.lastMessageId,
    attachments,
  });
  const payload = { raw: bytesToBase64Url(new TextEncoder().encode(mime)) };
  if (thread.threadId) payload.threadId = thread.threadId;

  const sent = await gmail(env, '/messages/send', { method: 'POST', body: JSON.stringify(payload) });
  if (!thread.threadId) {
    await env.STATE.put('thread', JSON.stringify({ threadId: sent.threadId, subject: NEW_THREAD_SUBJECT }));
  }
}

// ---------------------------------------------------------------- Gmail in

async function pollInstinctMail(env) {
  let cursor = Number(await env.STATE.get('mail:cursor'));
  if (!cursor) {
    // First run: start from now, don't replay the whole mailbox.
    await env.STATE.put('mail:cursor', String(Date.now()));
    return;
  }

  const after = Math.floor(cursor / 1000) - 120; // small overlap; seen:mail dedupes
  const q = encodeURIComponent(`from:${env.INSTINCT_EMAIL} after:${after}`);
  const list = await gmail(env, `/messages?q=${q}&maxResults=20`);
  if (!list.messages?.length) return;

  const full = await Promise.all(list.messages.map((m) => gmail(env, `/messages/${m.id}?format=full`)));
  full.sort((a, b) => Number(a.internalDate) - Number(b.internalDate));

  for (const m of full) {
    const seenKey = `seen:mail:${m.id}`;
    if (await env.STATE.get(seenKey)) continue;
    await forwardInstinctMail(env, m);
    await env.STATE.put(seenKey, '1', { expirationTtl: 14 * 24 * 3600 });
    cursor = Math.max(cursor, Number(m.internalDate));
  }
  await env.STATE.put('mail:cursor', String(cursor));
}

async function forwardInstinctMail(env, m) {
  const parts = walkPayload(m.payload);
  const rawText = parts.text || htmlToText(parts.html);
  const text = stripQuoted(rawText, env.MY_EMAIL);

  // Keep replying in the thread Instinct last wrote in.
  const messageId = header(m.payload, 'Message-ID');
  const refs = [header(m.payload, 'References'), messageId].filter(Boolean).join(' ').trim();
  await env.STATE.put(
    'thread',
    JSON.stringify({
      threadId: m.threadId,
      lastMessageId: messageId,
      references: refs.split(/\s+/).slice(-10).join(' '),
      subject: header(m.payload, 'Subject') || NEW_THREAD_SUBJECT,
    }),
  );

  for (const chunk of chunkText(text)) await deliver(env, { kind: 'text', body: chunk });

  for (const a of parts.attachments) {
    if (a.inline) continue; // logos / signature images
    if (a.size > MAX_WA_UPLOAD) {
      await deliver(env, { kind: 'text', body: `📎 ${a.filename} (קובץ גדול מדי לוואטסאפ, נמצא במייל)` });
      continue;
    }
    const data = a.data || (await gmail(env, `/messages/${m.id}/attachments/${a.attachmentId}`)).data;
    const bytes = base64UrlToBytes(data);
    const mediaId = await waUploadMedia(env, bytes, a.mimeType, a.filename);
    await deliver(env, { kind: 'media', type: waTypeFor(a.mimeType), mediaId, filename: a.filename });
  }
}

// ------------------------------------------------- WhatsApp out + 24h window

// WhatsApp only allows free-form messages within 24h of your last message.
// If Instinct writes later than that, queue it and deliver it the next time
// you send anything on WhatsApp.
async function deliver(env, item) {
  try {
    await waSendItem(env, item);
  } catch (err) {
    if (err.waCode === 131047) {
      const pending = (await env.STATE.get('pending', 'json')) || [];
      pending.push(item);
      await env.STATE.put('pending', JSON.stringify(pending.slice(-50)), { expirationTtl: 25 * 24 * 3600 });
      return;
    }
    throw err;
  }
}

async function flushPending(env) {
  const pending = (await env.STATE.get('pending', 'json')) || [];
  if (!pending.length) return;
  await env.STATE.delete('pending');
  await waSendText(env, `📬 ${pending.length} הודעות מ-Instinct שהגיעו כשהחלון של וואטסאפ היה סגור:`);
  for (const item of pending) {
    try {
      await waSendItem(env, item);
    } catch (e) {
      // Uploaded media ids expire after ~30 days; don't block on that.
      console.error('pending item failed', e.message);
    }
  }
}

async function waSendItem(env, item) {
  if (item.kind === 'text') return waSend(env, { type: 'text', text: { body: item.body, preview_url: true } });
  const media = { id: item.mediaId };
  if (item.type === 'document') media.filename = item.filename;
  return waSend(env, { type: item.type, [item.type]: media });
}

const waSendText = (env, body) => waSend(env, { type: 'text', text: { body } });

const waReact = (env, messageId, emoji) =>
  waSend(env, { type: 'reaction', reaction: { message_id: messageId, emoji } }).catch(() => {});

function graph(env, path) {
  return `https://graph.facebook.com/${env.GRAPH_VERSION || 'v24.0'}${path}`;
}

async function waSend(env, message) {
  const res = await fetch(graph(env, `/${env.WA_PHONE_NUMBER_ID}/messages`), {
    method: 'POST',
    headers: { Authorization: `Bearer ${env.WA_TOKEN}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ messaging_product: 'whatsapp', to: normalizePhone(env.ALLOWED_WA_NUMBER), ...message }),
  });
  const data = await res.json();
  if (!res.ok) {
    const err = new Error(`WhatsApp send failed: ${JSON.stringify(data.error || data)}`);
    err.waCode = data.error?.code;
    throw err;
  }
  return data;
}

async function waMarkRead(env, messageId) {
  await fetch(graph(env, `/${env.WA_PHONE_NUMBER_ID}/messages`), {
    method: 'POST',
    headers: { Authorization: `Bearer ${env.WA_TOKEN}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ messaging_product: 'whatsapp', status: 'read', message_id: messageId }),
  }).catch(() => {});
}

async function waDownloadMedia(env, mediaId, filename) {
  const auth = { Authorization: `Bearer ${env.WA_TOKEN}` };
  const metaRes = await fetch(graph(env, `/${mediaId}`), { headers: auth });
  if (!metaRes.ok) throw new Error(`media lookup failed: ${await metaRes.text()}`);
  const meta = await metaRes.json();
  const fileRes = await fetch(meta.url, { headers: auth });
  if (!fileRes.ok) throw new Error(`media download failed: ${fileRes.status}`);
  const bytes = new Uint8Array(await fileRes.arrayBuffer());
  const mimeType = (meta.mime_type || 'application/octet-stream').split(';')[0].trim();
  return { bytes, mimeType, filename: filename || `whatsapp-${mediaId}.${extFor(mimeType)}` };
}

async function waUploadMedia(env, bytes, mimeType, filename) {
  const form = new FormData();
  form.append('messaging_product', 'whatsapp');
  form.append('type', mimeType);
  form.append('file', new Blob([bytes], { type: mimeType }), filename);
  const res = await fetch(graph(env, `/${env.WA_PHONE_NUMBER_ID}/media`), {
    method: 'POST',
    headers: { Authorization: `Bearer ${env.WA_TOKEN}` },
    body: form,
  });
  const data = await res.json();
  if (!res.ok) throw new Error(`media upload failed: ${JSON.stringify(data)}`);
  return data.id;
}

async function reportError(env, err) {
  console.error('bridge error', err.stack || err);
  await waSendText(env, `⚠️ הגשר נתקל בשגיאה ולא העביר את ההודעה:\n${String(err.message).slice(0, 300)}`).catch(() => {});
}

// ---------------------------------------------------------------- Gmail auth

let memToken = null; // reused while the isolate is warm

async function gmailAccessToken(env) {
  if (memToken && memToken.exp > Date.now() + 60_000) return memToken.token;
  const cached = await env.STATE.get('gmail:token', 'json');
  if (cached && cached.exp > Date.now() + 60_000) {
    memToken = cached;
    return cached.token;
  }
  const refresh = (await env.STATE.get('gmail:refresh')) || env.GMAIL_REFRESH_TOKEN;
  if (!refresh) throw new Error('Gmail is not connected yet. Open /oauth/start?key=<SETUP_KEY>');
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: env.GMAIL_CLIENT_ID,
      client_secret: env.GMAIL_CLIENT_SECRET,
      refresh_token: refresh,
      grant_type: 'refresh_token',
    }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(`Gmail token refresh failed: ${data.error_description || data.error}`);
  memToken = { token: data.access_token, exp: Date.now() + data.expires_in * 1000 };
  await env.STATE.put('gmail:token', JSON.stringify(memToken), { expirationTtl: Math.max(60, data.expires_in - 60) });
  return memToken.token;
}

async function gmail(env, path, init = {}) {
  const token = await gmailAccessToken(env);
  const res = await fetch(`${GMAIL}${path}`, {
    ...init,
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', ...(init.headers || {}) },
  });
  const data = await res.json();
  if (!res.ok) throw new Error(`Gmail ${path.split('?')[0]} failed: ${data.error?.message || res.status}`);
  return data;
}

// One-time browser flow that stores the Gmail refresh token in KV.
async function oauthStart(url, env) {
  if (!env.SETUP_KEY || url.searchParams.get('key') !== env.SETUP_KEY) return new Response('forbidden', { status: 403 });
  const state = crypto.randomUUID();
  await env.STATE.put(`oauth:state:${state}`, '1', { expirationTtl: 600 });
  const auth = new URL('https://accounts.google.com/o/oauth2/v2/auth');
  auth.search = new URLSearchParams({
    client_id: env.GMAIL_CLIENT_ID,
    redirect_uri: `${url.origin}/oauth/callback`,
    response_type: 'code',
    scope: GMAIL_SCOPES,
    access_type: 'offline',
    prompt: 'consent',
    login_hint: env.MY_EMAIL,
    state,
  }).toString();
  return Response.redirect(auth.toString(), 302);
}

async function oauthCallback(url, env) {
  const state = url.searchParams.get('state') || '';
  if (!(await env.STATE.get(`oauth:state:${state}`))) return html('הקישור פג תוקף. התחל שוב.', 400);
  await env.STATE.delete(`oauth:state:${state}`);

  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      code: url.searchParams.get('code') || '',
      client_id: env.GMAIL_CLIENT_ID,
      client_secret: env.GMAIL_CLIENT_SECRET,
      redirect_uri: `${url.origin}/oauth/callback`,
      grant_type: 'authorization_code',
    }),
  });
  const data = await res.json();
  if (!res.ok || !data.refresh_token) return html(`החיבור נכשל: ${data.error_description || data.error || 'no refresh token'}`, 400);

  const profile = await fetch(`${GMAIL}/profile`, { headers: { Authorization: `Bearer ${data.access_token}` } }).then((r) => r.json());
  if ((profile.emailAddress || '').toLowerCase() !== env.MY_EMAIL.toLowerCase()) {
    return html(`התחברת עם ${profile.emailAddress}, אבל הגשר מוגדר ל-${env.MY_EMAIL}.`, 400);
  }
  await env.STATE.put('gmail:refresh', data.refresh_token);
  await env.STATE.delete('gmail:token');
  memToken = null;
  return html('✅ Gmail חובר בהצלחה. אפשר לסגור את הדף ולכתוב ל-Instinct בוואטסאפ.');
}

function html(msg, status = 200) {
  return new Response(`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><body dir="rtl" style="font:18px system-ui;padding:2em">${msg}</body>`, {
    status,
    headers: { 'Content-Type': 'text/html; charset=utf-8' },
  });
}

async function health(env) {
  const checks = {
    whatsapp: !!(env.WA_TOKEN && env.WA_PHONE_NUMBER_ID && env.WA_APP_SECRET && env.WA_VERIFY_TOKEN),
    gmail_client: !!(env.GMAIL_CLIENT_ID && env.GMAIL_CLIENT_SECRET),
    gmail_connected: !!((await env.STATE.get('gmail:refresh')) || env.GMAIL_REFRESH_TOKEN),
    transcription: !!(env.GEMINI_API_KEY || env.ELEVENLABS_API_KEY),
    allowed_number: !!env.ALLOWED_WA_NUMBER,
  };
  return Response.json(checks);
}
