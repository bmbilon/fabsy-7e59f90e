// Deploy as /sms, Protected. Forward incoming text to Don; no customer replies.
const { createHash } = require('node:crypto');
const SERVICE = 'ISbec95fe181c1a788591f944203cd37d9';
const RECIPIENT = '+19058091659';
const BRANDS = { '+13653897707': 'AnderHue Canada', '+13653894004': 'AnderHue Paralegal' };
const SID = /^(SM|MM)[0-9a-f]{32}$/i;
const hash = body => createHash('sha256').update(body).digest('hex');

function formatForward(brand, from, body) {
  const chunks = []; let chunk = '';
  for (const character of body || '(No text)') {
    if (chunk.length + character.length > 1100) { chunks.push(chunk); chunk = ''; }
    chunk += character;
  }
  if (chunk) chunks.push(chunk);
  return chunks.map((text, i) => `${brand}: Text from ${from} (part ${i + 1}/${chunks.length})\n${text}\nForwarded alert only; contact the sender directly.`);
}
exports.formatForward = formatForward;
exports.handler = async function (context, event, callback) {
  const empty = () => callback(null, new Twilio.twiml.MessagingResponse());
  if (event.AccountSid !== context.ACCOUNT_SID) return callback(new Error('Wrong account'));
  const sid = event.step === 'delivery' ? event.r : event.MessageSid;
  if (typeof sid !== 'string' || !SID.test(sid)) return callback(new Error('Invalid message identifier'));
  const client = context.getTwilioClient();
  const documents = client.sync.v1.services(SERVICE).documents;
  const name = `anderhue-incoming-text-${sid}`;
  let claimed = false;
  try {
    if (event.step === 'delivery') {
      if (!/^(0|[1-9]\d?)$/.test(String(event.p)) || typeof event.MessageSid !== 'string' || !SID.test(event.MessageSid)) return empty();
      const receiptName = `${name}-${event.p}`;
      const doc = await documents(receiptName).fetch();
      // A carrier status can arrive before the create-message response. Verify
      // the actual outbound message against the frozen content hash either way.
      if (doc.data.message_sid && doc.data.message_sid !== event.MessageSid) return empty();
      const sent = await client.messages(event.MessageSid).fetch();
      if (sent.accountSid !== context.ACCOUNT_SID || sent.direction !== 'outbound-api' ||
          sent.to !== RECIPIENT || sent.from !== doc.data.number || hash(sent.body || '') !== doc.data.body_hash) return empty();
      await documents(receiptName).update({ data: { ...doc.data,
        message_sid: sent.sid, status: sent.status, error_code: sent.errorCode || null } });
      return empty();
    }
    const inbound = await client.messages(sid).fetch();
    const brand = BRANDS[inbound.to];
    if (inbound.accountSid !== context.ACCOUNT_SID || inbound.direction !== 'inbound' || !brand ||
        !['receiving', 'received'].includes(inbound.status) || inbound.to !== event.To || inbound.from !== event.From ||
        !/^\+\d{6,15}$/.test(inbound.from || '')) throw new Error('Not an eligible incoming text');
    // Don replying to an alert, or either business number, must not make a loop.
    if (inbound.from === RECIPIENT || BRANDS[inbound.from]) return empty();
    let body = inbound.body || '';
    if (typeof body !== 'string' || body.length > 20000) throw new Error('Unexpected text size');
    const mediaCount = Number(inbound.numMedia || 0);
    if (!Number.isInteger(mediaCount) || mediaCount < 0 || mediaCount > 10) throw new Error('Invalid media count');
    if (mediaCount) body += `\n[${mediaCount} attachment(s) received. Attachments are stored in Twilio and are not included in this text alert.]`;
    const parts = formatForward(brand, inbound.from, body);
    try {
      await documents.create({ uniqueName: name, data: { status: 'forwarding',
        inbound_sid: sid, number: inbound.to, recipient: RECIPIENT, parts: parts.length } });
      claimed = true;
    } catch (error) {
      if (error.status === 409 || error.code === 54301) return empty();
      throw error;
    }
    for (let i = 0; i < parts.length; i++) {
      const receiptName = `${name}-${i}`;
      const data = { inbound_sid: sid, number: inbound.to, recipient: RECIPIENT,
        part: i, body_hash: hash(parts[i]), status: 'sending' };
      await documents.create({ uniqueName: receiptName, data });
      const sent = await client.messages.create({ from: inbound.to, to: RECIPIENT, body: parts[i],
        statusCallback: `https://${context.DOMAIN_NAME}/sms?step=delivery&r=${sid}&p=${i}` });
      // Do not overwrite a faster carrier callback with the earlier queued state.
      const current = await documents(receiptName).fetch();
      if (!current.data.message_sid) await documents(receiptName).update({ data: {
        ...data, message_sid: sent.sid, status: sent.status } });
    }
    await documents(name).update({ data: { status: 'submitted', inbound_sid: sid,
      number: inbound.to, recipient: RECIPIENT, parts: parts.length } });
    return empty();
  } catch (error) {
    // Keep the durable claim after uncertain/partial sends. Reconcile message
    // receipts before any manual retry; webhook retries must not send duplicates.
    if (claimed) console.error('Incoming text forwarding needs reconciliation', sid, error.code || 'unknown');
    return callback(new Error(`Incoming text forwarding failed (${error.code || 'check logs'})`));
  }
};
