import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildMime, stripQuoted, chunkText, walkPayload, htmlToText, encodeHeader,
  bytesToBase64Url, base64UrlToBytes, hmacSha256Hex, waTypeFor, normalizePhone,
} from '../src/lib.js';

const b64url = (s) => bytesToBase64Url(new TextEncoder().encode(s));

test('Hebrew subject is RFC2047 encoded, ASCII left alone', () => {
  assert.equal(encodeHeader('Test'), 'Test');
  assert.match(encodeHeader('שיחה מוואטסאפ'), /^=\?UTF-8\?B\?.+\?=$/);
});

test('buildMime plain text round-trips Hebrew body and threading headers', () => {
  const m = buildMime({ from: 'a@x.com', to: 'b@y.com', subject: 'Re: שלום', text: 'מה יש לי מחר?', inReplyTo: '<id1@y>', references: '<id0@y> <id1@y>' });
  assert.match(m, /In-Reply-To: <id1@y>/);
  assert.match(m, /References: <id0@y> <id1@y>/);
  const body = m.split('\r\n\r\n')[1].replace(/\r\n/g, '');
  assert.equal(Buffer.from(body, 'base64').toString('utf8'), 'מה יש לי מחר?');
});

test('buildMime multipart includes attachment', () => {
  const m = buildMime({ from: 'a@x.com', to: 'b@y.com', subject: 's', text: 'hi', attachments: [{ filename: 'v.ogg', mimeType: 'audio/ogg', bytes: new Uint8Array([1, 2, 3]) }], boundary: 'BB' });
  assert.match(m, /Content-Type: multipart\/mixed; boundary="BB"/);
  assert.match(m, /filename="v.ogg"/);
  assert.match(m, /AQID/);
  assert.ok(m.endsWith('--BB--'));
});

test('stripQuoted cuts English and Gmail-Hebrew quote headers', () => {
  const en = 'Sure, done.\n\nOn Thu, Dec 11, 2026 at 8:40 PM Itzik <me@gmail.com> wrote:\n> hi';
  assert.equal(stripQuoted(en, 'me@gmail.com'), 'Sure, done.');
  const he = 'הגיע, הכל עובד.\n\n‫בתאריך יום ה׳, 11 בדצמ׳ 2026 ב-20:40 מאת ‪Itzik‬‏ <‪me@gmail.com‬>:‬\n> בדיקה';
  assert.equal(stripQuoted(he, 'me@gmail.com'), 'הגיע, הכל עובד.');
  assert.equal(stripQuoted('line1\nline2', 'me@gmail.com'), 'line1\nline2');
});

test('walkPayload finds text, html and real attachments', () => {
  const p = {
    mimeType: 'multipart/mixed',
    parts: [
      { mimeType: 'multipart/alternative', parts: [
        { mimeType: 'text/plain', body: { data: b64url('שלום') } },
        { mimeType: 'text/html', body: { data: b64url('<p>שלום</p>') } },
      ] },
      { mimeType: 'application/pdf', filename: 'a.pdf', headers: [{ name: 'Content-Disposition', value: 'attachment' }], body: { attachmentId: 'X', size: 10 } },
      { mimeType: 'image/png', filename: 'logo.png', headers: [{ name: 'Content-ID', value: '<logo>' }], body: { attachmentId: 'Y', size: 5 } },
    ],
  };
  const r = walkPayload(p);
  assert.equal(r.text, 'שלום');
  assert.equal(htmlToText(r.html), 'שלום');
  assert.equal(r.attachments.length, 2);
  assert.equal(r.attachments[0].inline, false);
  assert.equal(r.attachments[1].inline, true);
});

test('chunkText respects the WhatsApp limit', () => {
  const long = ('פסקה '.repeat(300) + '\n\n').repeat(5);
  const chunks = chunkText(long, 4000);
  assert.ok(chunks.length > 1);
  assert.ok(chunks.every((c) => c.length <= 4000));
});

test('helpers', async () => {
  assert.deepEqual([...base64UrlToBytes(bytesToBase64Url(new Uint8Array([250, 251, 252])))], [250, 251, 252]);
  assert.equal(await hmacSha256Hex('key', 'The quick brown fox jumps over the lazy dog'), 'f7bc83f430538424b13298e6aa6fb143ef4d59a14946175997479dbc2d1a3cd8');
  assert.equal(waTypeFor('image/jpeg'), 'image');
  assert.equal(waTypeFor('application/pdf'), 'document');
  assert.equal(normalizePhone('+972-50-123 4567'), '972501234567');
});
