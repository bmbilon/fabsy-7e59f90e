const assert = require('node:assert/strict');
const { test } = require('node:test');
const { createHmac } = require('node:crypto');
const notify = require('./notify.cjs');
const listen = require('./listen.cjs');
const account = 'AC' + 'c'.repeat(32), sid = 'RE' + 'a'.repeat(32), callSid = 'CA' + 'b'.repeat(32);
const secret = 'test-secret-not-a-real-credential';
const signature = expires => createHmac('sha256', secret).update(`anderhue-voicemail-v1|${sid}|${expires}`).digest('base64url');
const invoke = (module, context, event) => new Promise((resolve, reject) => module.handler(context, event,
  (error, response) => error ? reject(error) : resolve(response)));
class Response {
  constructor() { this.headers = {}; this.status = 200; }
  appendHeader(key, value) { this.headers[key] = value; return this; }
  setStatusCode(value) { this.status = value; return this; }
  setBody(value) { this.body = value; return this; }
}
global.Twilio = { Response };
function fixture(number = '+13653897707') {
  const docs = new Map(), messages = [], counters = { recording: 0, call: 0 };
  const recording = { accountSid: account, callSid, status: 'completed', source: 'RecordVerb', duration: '9' };
  const call = { to: number, from: '+14165551212', direction: 'inbound' };
  const documents = name => ({ fetch: async () => ({ data: docs.get(name) }), update: async ({ data }) => docs.set(name, data) });
  documents.create = async ({ uniqueName, data }) => {
    if (docs.has(uniqueName)) throw Object.assign(new Error('Duplicate'), { status: 409 });
    docs.set(uniqueName, data);
  };
  const client = {
    recordings: () => ({ fetch: async () => { counters.recording++; return recording; } }),
    calls: () => ({ fetch: async () => { counters.call++; return call; } }),
    sync: { v1: { services: () => ({ documents }) } },
    messages: { create: async data => { messages.push(data); return { sid: 'SM' + 'd'.repeat(32), status: 'queued' }; } },
  };
  const context = { ACCOUNT_SID: account, AUTH_TOKEN: secret, DOMAIN_NAME: 'anderhue-voice-3358.twil.io', getTwilioClient: () => client };
  const event = { AccountSid: account, RecordingSid: sid, CallSid: callSid, RecordingStatus: 'completed' };
  return { docs, messages, recording, call, client, counters, context, event };
}
test('private links reject expired, altered, excessive and malformed tokens', () => {
  const now = 1800000000, expires = now + 604800, sig = signature(expires);
  assert.equal(listen.valid(secret, sid, String(expires), sig, now), true);
  assert.equal(listen.valid(secret, sid, expires, sig, expires), false);
  assert.equal(listen.valid(secret, sid, expires + 1, signature(expires + 1), now), false);
  assert.equal(listen.valid(secret, 'RE' + 'e'.repeat(32), expires, sig, now), false);
  assert.equal(listen.valid('wrong', sid, expires, sig, now), false);
  for (const value of [null, {}, [], '', 'x', sig + 'x', [sig]])
    assert.equal(listen.valid(secret, sid, expires, value, now), false);
});
test('each completed business voicemail texts only Don with the matching brand', async () => {
  for (const [number, brand] of [['+13653897707', 'AnderHue Canada'], ['+13653894004', 'AnderHue Paralegal']]) {
    const f = fixture(number); await invoke(notify, f.context, f.event);
    assert.equal(f.messages.length, 1); const message = f.messages[0];
    assert.equal(message.to, '+19058091659'); assert.equal(message.from, number);
    assert.ok(message.body.startsWith(brand + ': New voicemail'));
    assert.ok(!message.body.includes(secret));
    const url = new URL(message.body.match(/https:\/\/\S+/)[0]);
    assert.equal(listen.valid(secret, url.searchParams.get('r'), url.searchParams.get('e'), url.searchParams.get('s')), true);
    assert.equal(f.docs.get('anderhue-voicemail-' + sid).message_sid, 'SM' + 'd'.repeat(32));
  }
});
test('concurrent duplicate callbacks cannot send a second text', async () => {
  const f = fixture(); await Promise.all([invoke(notify, f.context, f.event), invoke(notify, f.context, f.event)]);
  assert.equal(f.messages.length, 1);
});
test('unrelated calls and non-voicemail recordings cannot send notifications', async () => {
  for (const change of [f => f.call.to = '+14165550000', f => f.call.direction = 'outbound-api',
    f => f.recording.source = 'DialVerb', f => f.recording.accountSid = 'different',
    f => f.recording.callSid = 'different', f => f.recording.duration = 'invalid']) {
    const f = fixture(); change(f); await assert.rejects(invoke(notify, f.context, f.event));
    assert.equal(f.messages.length, 0);
  }
});
test('processing recordings are held without a send or media lookup', async () => {
  const f = fixture(); f.event.RecordingStatus = 'processing';
  await invoke(notify, f.context, f.event);
  assert.equal(f.messages.length, 0); assert.equal(f.counters.recording, 0);
});
test('uncertain send retains its claim and is not retried', async () => {
  const f = fixture(); let attempts = 0;
  f.client.messages.create = async () => { attempts++; throw new Error('Network timeout'); };
  const log = console.error; console.error = () => {};
  try { await assert.rejects(invoke(notify, f.context, f.event)); } finally { console.error = log; }
  await invoke(notify, f.context, f.event); assert.equal(attempts, 1);
  assert.equal(f.docs.get('anderhue-voicemail-' + sid).status, 'sending');
});
test('delivery callbacks only update the matching submitted message', async () => {
  const f = fixture(); await invoke(notify, f.context, f.event);
  const status = { AccountSid: account, step: 'delivery', r: sid, MessageSid: 'wrong', MessageStatus: 'delivered' };
  await invoke(notify, f.context, status);
  assert.equal(f.docs.get('anderhue-voicemail-' + sid).status, 'queued');
  status.MessageSid = 'SM' + 'd'.repeat(32); await invoke(notify, f.context, status);
  assert.equal(f.docs.get('anderhue-voicemail-' + sid).status, 'delivered');
});
test('unauthorized playback never requests recording metadata', async () => {
  const f = fixture(); const result = await invoke(listen, f.context, { r: sid, e: '2000000000', s: 'bad' });
  assert.equal(result.status, 403); assert.equal(f.counters.recording, 0);
  assert.equal(result.headers['Cache-Control'], 'private, no-store');
});
test('authorized playback embeds authenticated audio without exposing credentials', async () => {
  const f = fixture(), expires = Math.floor(Date.now() / 1000) + 604800;
  const original = global.fetch; let request;
  global.fetch = async (url, options) => {
    request = { url, options }; return { ok: true, headers: { get: () => 'audio/mpeg' }, arrayBuffer: async () => Buffer.from('mp3 fixture') };
  };
  try {
    const result = await invoke(listen, f.context, { r: sid, e: String(expires), s: signature(expires) });
    assert.equal(result.status, 200); assert.match(result.body, /AnderHue Canada voicemail/);
    assert.match(result.body, /data:audio\/mpeg;base64,/); assert.ok(!result.body.includes(secret));
    assert.equal(request.url, `https://api.twilio.com/2010-04-01/Accounts/${account}/Recordings/${sid}.mp3`);
    assert.ok(request.options.headers.Authorization.startsWith('Basic '));
  } finally { global.fetch = original; }
});
