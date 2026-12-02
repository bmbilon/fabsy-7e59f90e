const assert = require('node:assert/strict');
const { test } = require('node:test');
const { handler } = require(process.env.VOICE_HANDLER || './voice.cjs');

// A TwiML construction spy tests call-flow decisions without placing calls.
class VoiceResponse {
  constructor() { this.nodes = []; }
  add(name, attrs = {}, text) {
    const child = new VoiceResponse();
    this.nodes.push({ name, attrs, text, children: child.nodes });
    return child;
  }
  dial(attrs) { return this.add('Dial', attrs); }
  number(attrs, text) { return this.add('Number', attrs, text); }
  gather(attrs) { return this.add('Gather', attrs); }
  say(attrs, text) { return this.add('Say', attrs, text); }
  play(text) { return this.add('Play', {}, text); }
  record(attrs) { return this.add('Record', attrs); }
  hangup() { return this.add('Hangup'); }
}
global.Twilio = { twiml: { VoiceResponse } };
const base = 'https://anderhue-voice-3358.twil.io/voice';
function run(event) {
  let result; let calls = 0;
  handler({ DOMAIN_NAME: 'anderhue-voice-3358.twil.io' }, event, (error, response) => {
    assert.ifError(error); result = response.nodes; calls++;
  });
  assert.equal(calls, 1);
  return result;
}

test('incoming callers remain unbridged until the destination accepts', () => {
  const [dial, ...rest] = run({});
  assert.equal(dial.name, 'Dial'); assert.deepEqual(rest, []);
  assert.equal(dial.attrs.answerOnBridge, true);
  assert.equal(dial.attrs.action, `${base}?step=dial-result&brand=canada`);
  assert.equal(dial.children[0].text, '+19058091659');
  assert.equal(dial.children[0].attrs.url, `${base}?step=screen&brand=canada`);
  assert.equal(dial.attrs.record, undefined);
});
test('screening gathers exactly one keypad digit and hangs up on timeout', () => {
  const [gather, hangup] = run({ step: 'screen' });
  assert.equal(gather.name, 'Gather'); assert.equal(gather.attrs.input, 'dtmf');
  assert.equal(gather.attrs.numDigits, 1); assert.equal(gather.attrs.actionOnEmptyResult, true);
  assert.equal(gather.attrs.action, `${base}?step=accept&brand=canada`);
  assert.equal(gather.children[0].name, 'Play');
  assert.equal(gather.children[0].text, 'https://anderhue-voice-3358.twil.io/anderhue-accept-v2.wav');
  assert.equal(hangup.name, 'Hangup');
});
test('only exactly 1 accepts; voicemail audio, silence and other digits cannot bridge', () => {
  assert.deepEqual(run({ step: 'accept', Digits: '1' }), []);
  for (const Digits of [undefined, '', '0', '2', '#', '11'])
    assert.deepEqual(run({ step: 'accept', Digits }).map(x => x.name), ['Hangup']);
});
test('unanswered, declined, busy and failed calls receive the requested greeting and recording', () => {
  for (const DialCallStatus of ['no-answer', 'busy', 'failed', 'completed']) {
    const result = run({ step: 'dial-result', DialCallStatus, DialBridged: 'false' });
    assert.deepEqual(result.map(x => x.name), ['Play', 'Record']);
    assert.equal(result[0].text, 'https://anderhue-voice-3358.twil.io/anderhue-canada-greeting-v2.wav');
    assert.equal(result[1].attrs.action, `${base}?step=recorded&brand=canada`);
    assert.equal(result[1].attrs.maxLength, 180); assert.equal(result[1].attrs.playBeep, true);
    assert.equal(result[1].attrs.transcribe, false);
    assert.equal(result[1].attrs.recordingStatusCallback, 'https://anderhue-voice-3358.twil.io/notify');
    assert.equal(result[1].attrs.recordingStatusCallbackEvent, 'completed');
  }
});
test('completed conversations and canceled calls end without voicemail', () => {
  for (const event of [
    { DialBridged: 'true', DialCallStatus: 'completed' },
    { DialBridged: true, DialCallStatus: 'completed' },
    { DialCallStatus: 'completed' }, { DialCallStatus: 'answered' },
    { DialBridged: 'false', DialCallStatus: 'canceled' },
  ]) assert.deepEqual(run({ step: 'dial-result', ...event }).map(x => x.name), ['Hangup']);
});
test('recording completion and unknown actions cannot redial or restart recording', () => {
  const recorded = run({ step: 'recorded' });
  assert.deepEqual(recorded.map(x => x.name), ['Play', 'Hangup']);
  assert.equal(recorded[0].text, 'https://anderhue-voice-3358.twil.io/anderhue-goodbye-v2.wav');
  assert.deepEqual(run({ step: 'unknown' }).map(x => x.name), ['Hangup']);
});

test('the paralegal business identity survives every callback on Don\'s leg', () => {
  const [dial] = run({ To: '+13653894004' });
  assert.equal(dial.attrs.action, `${base}?step=dial-result&brand=paralegal`);
  assert.equal(dial.children[0].attrs.url, `${base}?step=screen&brand=paralegal`);
  const [gather] = run({ step: 'screen', brand: 'paralegal', To: '+19058091659' });
  assert.equal(gather.attrs.action, `${base}?step=accept&brand=paralegal`);
  const result = run({ step: 'dial-result', brand: 'paralegal', DialBridged: 'false', DialCallStatus: 'completed' });
  assert.equal(result[0].text, 'https://anderhue-voice-3358.twil.io/anderhue-paralegal-greeting-v2.wav');
  assert.equal(result[1].attrs.action, `${base}?step=recorded&brand=paralegal`);
});

test('unknown brand input cannot select an arbitrary media URL or inject TwiML', () => {
  const result = run({ step: 'dial-result', brand: '../../private', DialCallStatus: 'no-answer' });
  assert.equal(result[0].text, 'https://anderhue-voice-3358.twil.io/anderhue-canada-greeting-v2.wav');
});
