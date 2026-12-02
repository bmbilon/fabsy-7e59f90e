// Deploy as /listen, Public. The signed, expiring link is the authorization.
// Twilio recording media remains Basic-auth protected; credentials stay here.
const { createHmac, timingSafeEqual } = require('node:crypto');
const BRANDS = { '+13653897707': 'AnderHue Canada', '+13653894004': 'AnderHue Paralegal' };
function valid(secret, sid, expiry, signature, now = Math.floor(Date.now() / 1000)) {
  if (typeof secret !== 'string' || !secret || typeof sid !== 'string' || typeof signature !== 'string' ||
      !/^RE[0-9a-f]{32}$/.test(sid) ||
      !/^[1-9]\d{9}$/.test(String(expiry || '')) || !/^[A-Za-z0-9_-]{43}$/.test(signature || '')) return false;
  const expires = Number(expiry);
  if (!Number.isSafeInteger(expires) || expires <= now || expires > now + 604800) return false;
  const expected = createHmac('sha256', secret)
    .update(`anderhue-voicemail-v1|${sid}|${expires}`).digest('base64url');
  return timingSafeEqual(Buffer.from(signature), Buffer.from(expected));
}
exports.valid = valid;
exports.handler = async function (context, event, callback) {
  const response = new Twilio.Response();
  response.appendHeader('Cache-Control', 'private, no-store');
  response.appendHeader('Referrer-Policy', 'no-referrer');
  response.appendHeader('X-Content-Type-Options', 'nosniff');
  response.appendHeader('X-Robots-Tag', 'noindex, nofollow');
  response.appendHeader('Content-Security-Policy', "default-src 'none'; media-src data:; style-src 'unsafe-inline'; frame-ancestors 'none'");
  if (!valid(context.AUTH_TOKEN, event.r, event.e, event.s)) {
    response.setStatusCode(403).setBody('This private voicemail link is invalid or has expired.');
    return callback(null, response);
  }
  try {
    const client = context.getTwilioClient();
    const recording = await client.recordings(event.r).fetch();
    if (recording.accountSid !== context.ACCOUNT_SID || recording.status !== 'completed' ||
        recording.source !== 'RecordVerb' || !Number.isInteger(Number(recording.duration)) ||
        Number(recording.duration) < 1 || Number(recording.duration) > 180) throw new Error('Unavailable');
    const call = await client.calls(recording.callSid).fetch();
    const brand = BRANDS[call.to];
    if (!brand || call.direction !== 'inbound') throw new Error('Unavailable');
    const url = `https://api.twilio.com/2010-04-01/Accounts/${context.ACCOUNT_SID}/Recordings/${event.r}.mp3`;
    const media = await fetch(url, { signal: AbortSignal.timeout(6000), headers: {
      Authorization: `Basic ${Buffer.from(`${context.ACCOUNT_SID}:${context.AUTH_TOKEN}`).toString('base64')}`,
    } });
    if (!media.ok || !/audio\//i.test(media.headers.get('content-type') || '')) throw new Error('Unavailable');
    const buffer = Buffer.from(await media.arrayBuffer());
    if (!buffer.length || buffer.length > 1500000) throw new Error('Unavailable');
    response.appendHeader('Content-Type', 'text/html; charset=utf-8');
    response.setBody(`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${brand} voicemail</title><style>body{font:18px/1.5 system-ui,sans-serif;margin:40px auto;padding:0 24px;max-width:620px;background:#faf8fc;color:#251738}h1{font-size:28px}audio{width:100%;margin:20px 0}p{color:#584d63}</style><h1>${brand} voicemail</h1><p>This recording is private. Please keep this link confidential.</p><audio controls preload="metadata" src="data:audio/mpeg;base64,${buffer.toString('base64')}">Your browser does not support audio playback.</audio><p>The listening link expires after seven days.</p></html>`);
    return callback(null, response);
  } catch {
    response.setStatusCode(503).setBody('This voicemail is temporarily unavailable. Please try again shortly.');
    return callback(null, response);
  }
};
