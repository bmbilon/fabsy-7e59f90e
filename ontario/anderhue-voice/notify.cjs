// Deploy as /notify, Protected. Only Twilio-signed callbacks may invoke this.
const { createHmac } = require('node:crypto');
const SERVICE = 'ISbec95fe181c1a788591f944203cd37d9';
const RECIPIENT = '+19058091659';
const BRANDS = { '+13653897707': 'AnderHue Canada', '+13653894004': 'AnderHue Paralegal' };
const SID = /^RE[0-9a-f]{32}$/;
const sign = (secret, sid, expires) => createHmac('sha256', secret)
  .update(`anderhue-voicemail-v1|${sid}|${expires}`).digest('base64url');

exports.handler = async function (context, event, callback) {
  const respond = body => callback(null, body);
  if (event.AccountSid !== context.ACCOUNT_SID) return callback(new Error('Wrong account'));
  const sid = event.step === 'delivery' ? event.r : event.RecordingSid;
  if (!SID.test(sid || '')) return callback(new Error('Invalid recording identifier'));
  const client = context.getTwilioClient();
  const documents = client.sync.v1.services(SERVICE).documents;
  const name = `anderhue-voicemail-${sid}`;
  let claimed = false;
  try {
    if (event.step === 'delivery') {
      const doc = await documents(name).fetch();
      if (doc.data.message_sid !== event.MessageSid) return respond('Ignored unmatched status');
      await documents(name).update({ data: { ...doc.data, status: event.MessageStatus,
        error_code: event.ErrorCode || null } });
      return respond('Status saved');
    }
    if (event.RecordingStatus !== 'completed') return respond('Recording not ready');
    const recording = await client.recordings(sid).fetch();
    if (recording.accountSid !== context.ACCOUNT_SID || recording.callSid !== event.CallSid ||
        recording.status !== 'completed' || recording.source !== 'RecordVerb' ||
        !Number.isInteger(Number(recording.duration)) || Number(recording.duration) < 1 || Number(recording.duration) > 180) {
      throw new Error('Recording is not an eligible voicemail');
    }
    const call = await client.calls(recording.callSid).fetch();
    const brand = BRANDS[call.to];
    if (!brand || call.direction !== 'inbound') throw new Error('Wrong business call');
    const expires = Math.floor(Date.now() / 1000) + 604800;
    try {
      await documents.create({ uniqueName: name, data: {
        status: 'sending', recording_sid: sid, call_sid: recording.callSid,
        expires, number: call.to, recipient: RECIPIENT,
      } });
      claimed = true;
    } catch (error) {
      if (error.status === 409 || error.code === 54301) return respond('Already handled');
      throw error;
    }
    const signature = sign(context.AUTH_TOKEN, sid, expires);
    const link = `https://${context.DOMAIN_NAME}/listen?r=${sid}&e=${expires}&s=${signature}`;
    const caller = /^\+\d{6,15}$/.test(call.from || '') ? call.from : 'a withheld number';
    const message = await client.messages.create({
      from: call.to, to: RECIPIENT,
      body: `${brand}: New voicemail from ${caller} (${recording.duration}s). Listen privately: ${link}\nLink expires in 7 days.`,
      statusCallback: `https://${context.DOMAIN_NAME}/notify?step=delivery&r=${sid}`,
    });
    await documents(name).update({ data: {
      status: message.status, message_sid: message.sid, recording_sid: sid,
      call_sid: recording.callSid, expires, number: call.to, recipient: RECIPIENT,
    } });
    return respond('Voicemail text submitted');
  } catch (error) {
    // Once claimed, never retry an uncertain send automatically. Reconcile the
    // durable document against Twilio's message receipt before a manual retry.
    if (claimed) console.error('Voicemail delivery needs reconciliation', sid, error.code || 'unknown');
    return callback(new Error(`Voicemail notification failed (${error.code || 'check logs'})`));
  }
};
