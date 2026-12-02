const assert = require('node:assert/strict');
const { test } = require('node:test');
const sms = require('./sms.cjs');
const account = 'AC' + 'c'.repeat(32), sid = 'SM' + 'a'.repeat(32);
global.Twilio = { twiml: { MessagingResponse: class { toString() { return '<Response/>'; } } } };
const invoke = (f, event = f.event) => new Promise((resolve, reject) => sms.handler(f.context, event,
  (error, result) => error ? reject(error) : resolve(result)));
function fixture(number = '+13653897707') {
  const docs = new Map(), outgoing = [], records = new Map();
  const inbound = { sid, accountSid: account, to: number, from: '+14165551212',
    direction: 'inbound', status: 'receiving', body: 'Please call me about an appointment.', numMedia: '0' };
  records.set(sid, inbound);
  const documents = name => ({ fetch: async () => ({ data: docs.get(name) }),
    update: async ({ data }) => docs.set(name, data) });
  documents.create = async ({ uniqueName, data }) => {
    if (docs.has(uniqueName)) throw Object.assign(new Error('Duplicate'), { status: 409 });
    docs.set(uniqueName, data);
  };
  const messages = id => ({ fetch: async () => records.get(id) });
  messages.create = async data => {
    outgoing.push(data);
    const result = { ...data, sid: 'SM' + String(outgoing.length).padStart(32, '0'),
      direction: 'outbound-api', accountSid: account, status: 'queued' };
    records.set(result.sid, result); return result;
  };
  const client = { messages, sync: { v1: { services: () => ({ documents }) } } };
  const context = { ACCOUNT_SID: account, DOMAIN_NAME: 'anderhue-voice-3358.twil.io', getTwilioClient: () => client };
  const event = { AccountSid: account, MessageSid: sid, To: number, From: inbound.from, Body: 'untrusted payload' };
  return { docs, outgoing, records, inbound, client, context, event };
}
test('both business numbers forward verified text only to Don, with no customer reply', async () => {
  for (const [number, brand] of [['+13653897707', 'AnderHue Canada'], ['+13653894004', 'AnderHue Paralegal']]) {
    const f = fixture(number); const response = await invoke(f);
    assert.equal(response.toString(), '<Response/>'); assert.equal(f.outgoing.length, 1);
    const message = f.outgoing[0];
    assert.equal(message.from, number); assert.equal(message.to, '+19058091659');
    assert.ok(message.body.startsWith(`${brand}: Text from +14165551212`));
    assert.ok(message.body.includes(f.inbound.body)); assert.ok(!message.body.includes(f.event.Body));
    assert.ok(message.body.includes('Forwarded alert only; contact the sender directly.'));
  }
});
test('formatting preserves long Unicode messages including whitespace without overlength bodies', () => {
  const body = '  ' + 'x'.repeat(1099) + '😀'.repeat(1000) + '\nlast\n';
  const parts = sms.formatForward('AnderHue Canada', '+14165551212', body);
  const content = parts.map(part => part.slice(part.indexOf('\n') + 1, part.lastIndexOf('\nForwarded'))).join('');
  assert.equal(content, body); assert.ok(parts.length > 1);
  assert.ok(parts.every(part => part.length < 1600 && !/(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]|[\uD800-\uDBFF](?![\uDC00-\uDFFF])/.test(part)));
  assert.ok(sms.formatForward('AnderHue Canada', '+14165551212', '')[0].includes('(No text)'));
});
test('concurrent duplicate webhooks produce exactly one forwarding attempt', async () => {
  const f = fixture(); await Promise.all([invoke(f), invoke(f)]);
  assert.equal(f.outgoing.length, 1);
});
test('Don replies and messages from either business number do not loop', async () => {
  for (const from of ['+19058091659', '+13653897707', '+13653894004']) {
    const f = fixture(); f.inbound.from = from; f.event.From = from;
    await invoke(f); assert.equal(f.outgoing.length, 0); assert.equal(f.docs.size, 0);
  }
});
test('foreign accounts, wrong numbers and outbound messages cannot forward', async () => {
  for (const alter of [f => f.event.AccountSid = 'wrong', f => f.inbound.accountSid = 'wrong',
    f => f.inbound.direction = 'outbound-api', f => f.inbound.to = '+14165550000',
    f => f.event.From = '+14165559999', f => f.inbound.status = 'failed']) {
    const f = fixture(); alter(f); await assert.rejects(invoke(f)); assert.equal(f.outgoing.length, 0);
  }
});
test('uncertain send leaves claim and never retries automatically', async () => {
  const f = fixture(); let attempts = 0;
  f.client.messages.create = async () => { attempts++; throw new Error('Timeout'); };
  const log = console.error; console.error = () => {};
  try { await assert.rejects(invoke(f)); } finally { console.error = log; }
  await invoke(f); assert.equal(attempts, 1);
  assert.equal(f.docs.get('anderhue-incoming-text-' + sid).status, 'forwarding');
});
test('delivery receipt validates the actual outbound message and preserves an early callback', async () => {
  const f = fixture(), create = f.client.messages.create;
  f.client.messages.create = async data => {
    const result = await create(data); f.records.get(result.sid).status = 'delivered';
    await invoke(f, { AccountSid: account, step: 'delivery', r: sid, p: '0',
      MessageSid: result.sid, MessageStatus: 'delivered' });
    return { ...result, status: 'queued' };
  };
  await invoke(f);
  const name = 'anderhue-incoming-text-' + sid + '-0';
  assert.equal(f.docs.get(name).status, 'delivered');
  const outgoingSid = f.docs.get(name).message_sid;
  f.records.get(outgoingSid).body = 'altered'; f.records.get(outgoingSid).status = 'failed';
  await invoke(f, { AccountSid: account, step: 'delivery', r: sid, p: '0', MessageSid: outgoingSid });
  assert.equal(f.docs.get(name).status, 'delivered');
});
test('attachments generate an explicit notice without exposing a media URL', async () => {
  const f = fixture(); f.inbound.body = ''; f.inbound.numMedia = '1';
  await invoke(f); assert.match(f.outgoing[0].body, /1 attachment\(s\) received/);
  assert.match(f.outgoing[0].body, /not included/); assert.equal(f.outgoing[0].mediaUrl, undefined);
});
