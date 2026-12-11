// Pure helpers (no network) so they can be unit-tested in Node.

const enc = new TextEncoder();
const dec = new TextDecoder();

export function bytesToBase64(bytes) {
  let bin = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    bin += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
  }
  return btoa(bin);
}

export function base64ToBytes(b64) {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export function base64UrlToBytes(s) {
  let b64 = s.replace(/-/g, '+').replace(/_/g, '/');
  while (b64.length % 4) b64 += '=';
  return base64ToBytes(b64);
}

export function bytesToBase64Url(bytes) {
  return bytesToBase64(bytes).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export const utf8ToBase64 = (s) => bytesToBase64(enc.encode(s));
export const utf8Decode = (bytes) => dec.decode(bytes);

// RFC 2047 encoded-word for non-ASCII headers (e.g. Hebrew subjects).
export function encodeHeader(value) {
  return /^[\x20-\x7e]*$/.test(value) ? value : `=?UTF-8?B?${utf8ToBase64(value)}?=`;
}

function wrap76(b64) {
  return b64.replace(/.{1,76}/g, '$&\r\n').trimEnd();
}

/**
 * Build an RFC 822 message.
 * attachments: [{ filename, mimeType, bytes: Uint8Array }]
 */
export function buildMime({ from, to, subject, text, inReplyTo, references, attachments = [], boundary }) {
  const headers = [
    `From: ${from}`,
    `To: ${to}`,
    `Subject: ${encodeHeader(subject)}`,
    'MIME-Version: 1.0',
  ];
  if (inReplyTo) headers.push(`In-Reply-To: ${inReplyTo}`);
  if (references) headers.push(`References: ${references}`);

  const textPart = [
    'Content-Type: text/plain; charset="UTF-8"',
    'Content-Transfer-Encoding: base64',
    '',
    wrap76(utf8ToBase64(text)),
  ].join('\r\n');

  if (!attachments.length) {
    return [...headers, textPart].join('\r\n');
  }

  const b = boundary || `b_${crypto.randomUUID().replace(/-/g, '')}`;
  const parts = [`--${b}\r\n${textPart}`];
  for (const a of attachments) {
    const name = encodeHeader(a.filename);
    parts.push(
      [
        `--${b}`,
        `Content-Type: ${a.mimeType}; name="${name}"`,
        `Content-Disposition: attachment; filename="${name}"`,
        'Content-Transfer-Encoding: base64',
        '',
        wrap76(bytesToBase64(a.bytes)),
      ].join('\r\n'),
    );
  }
  headers.push(`Content-Type: multipart/mixed; boundary="${b}"`);
  return `${headers.join('\r\n')}\r\n\r\n${parts.join('\r\n')}\r\n--${b}--`;
}

// Remove bidi control characters that Gmail puts around Hebrew quote headers.
const BIDI = /[‎‏‪-‮⁦-⁩]/g;

/**
 * Keep only the new part of an email reply: cut at the quoted-reply header
 * ("On ... wrote:", Gmail's Hebrew "... מאת ... <me@...>:") or a quote block.
 */
export function stripQuoted(text, myEmail) {
  const lines = text.replace(/\r\n/g, '\n').split('\n');
  const me = (myEmail || '').toLowerCase();
  const out = [];
  for (let i = 0; i < lines.length; i++) {
    const clean = lines[i].replace(BIDI, '').trim();
    // Quote headers can wrap onto two lines; look at this line + next.
    const joined = `${clean} ${(lines[i + 1] || '').replace(BIDI, '').trim()}`;
    const isHeader =
      /^On .+wrote:$/i.test(clean) ||
      /^On .+wrote:$/i.test(joined) ||
      /^-{2,}\s*(Original Message|Forwarded message)/i.test(clean) ||
      (/כתב|מאת/.test(joined) && /:$/.test(joined) && (!me || joined.toLowerCase().includes(me))) ||
      (me && clean.toLowerCase().includes(`<${me}>`) && /:$/.test(clean));
    if (isHeader) break;
    if (clean.startsWith('>')) break;
    out.push(lines[i]);
  }
  return out.join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

export function htmlToText(html) {
  return html
    .replace(/<(script|style)[\s\S]*?<\/\1>/gi, '')
    .replace(/<blockquote[\s\S]*?<\/blockquote>/gi, '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|li|tr|h\d)>/gi, '\n')
    .replace(/<li[^>]*>/gi, '• ')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/** Walk a Gmail API message payload: returns { text, html, attachments[] }. */
export function walkPayload(payload) {
  const res = { text: '', html: '', attachments: [] };
  const visit = (p) => {
    if (!p) return;
    const mime = p.mimeType || '';
    if (p.filename && (p.body?.attachmentId || p.body?.data)) {
      res.attachments.push({
        filename: p.filename,
        mimeType: mime,
        attachmentId: p.body.attachmentId,
        data: p.body.data,
        size: p.body.size || 0,
        inline: /^inline/i.test(header(p, 'Content-Disposition')) || !!header(p, 'Content-ID'),
      });
    } else if (mime === 'text/plain' && p.body?.data && !res.text) {
      res.text = utf8Decode(base64UrlToBytes(p.body.data));
    } else if (mime === 'text/html' && p.body?.data && !res.html) {
      res.html = utf8Decode(base64UrlToBytes(p.body.data));
    }
    (p.parts || []).forEach(visit);
  };
  visit(payload);
  return res;
}

export function header(payload, name) {
  const h = (payload?.headers || []).find((x) => x.name.toLowerCase() === name.toLowerCase());
  return h ? h.value : '';
}

/** Split text into WhatsApp-sized chunks (limit 4096), preferring paragraph breaks. */
export function chunkText(text, max = 4000) {
  const chunks = [];
  let rest = text;
  while (rest.length > max) {
    let cut = rest.lastIndexOf('\n\n', max);
    if (cut < max / 2) cut = rest.lastIndexOf('\n', max);
    if (cut < max / 2) cut = rest.lastIndexOf(' ', max);
    if (cut < max / 2) cut = max;
    chunks.push(rest.slice(0, cut).trim());
    rest = rest.slice(cut).trim();
  }
  if (rest) chunks.push(rest);
  return chunks;
}

export function normalizePhone(p) {
  return String(p || '').replace(/\D/g, '');
}

const EXT = {
  'audio/ogg': 'ogg', 'audio/mpeg': 'mp3', 'audio/mp4': 'm4a', 'audio/aac': 'aac', 'audio/amr': 'amr',
  'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp',
  'video/mp4': 'mp4', 'video/3gpp': '3gp', 'application/pdf': 'pdf',
};
export function extFor(mime) {
  return EXT[(mime || '').split(';')[0].trim()] || 'bin';
}

/** Which WhatsApp message type to use when forwarding an email attachment. */
export function waTypeFor(mime) {
  const m = (mime || '').toLowerCase();
  if (/^image\/(jpeg|png)$/.test(m)) return 'image';
  if (/^audio\/(aac|amr|mpeg|mp4|ogg)/.test(m)) return 'audio';
  if (/^video\/(mp4|3gpp)$/.test(m)) return 'video';
  return 'document';
}

export async function hmacSha256Hex(secret, body) {
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = new Uint8Array(await crypto.subtle.sign('HMAC', key, typeof body === 'string' ? enc.encode(body) : body));
  return [...sig].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export function timingSafeEqual(a, b) {
  if (a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}
