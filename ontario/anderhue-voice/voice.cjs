// Deploy as /voice with Protected visibility in AnderHue's Twilio account.
// Number screening runs on Don's leg before the caller can hear that leg.
exports.handler = function (context, event, callback) {
  const response = new Twilio.twiml.VoiceResponse();
  const base = `https://${context.DOMAIN_NAME}/voice`;
  // Carry the original business through callbacks on Don's separate call leg.
  const brand = event.brand === 'paralegal' || event.To === '+13653894004'
    ? 'paralegal' : 'canada';
  const url = step => `${base}?step=${step}&brand=${brand}`;
  const audio = name => `https://${context.DOMAIN_NAME}/anderhue-${name}-v2.wav`;

  switch (event.step || 'initial') {
    case 'initial': {
      const dial = response.dial({
        answerOnBridge: true, timeout: 25,
        action: url('dial-result'), method: 'POST',
      });
      dial.number({ url: url('screen'), method: 'POST' }, '+19058091659');
      break;
    }
    case 'screen': {
      const gather = response.gather({
        input: 'dtmf', numDigits: 1, timeout: 6,
        action: url('accept'), method: 'POST', actionOnEmptyResult: true,
      });
      gather.play(audio('accept'));
      response.hangup();
      break;
    }
    case 'accept':
      // An empty response finishes screening and permits bridging only for 1.
      if (event.Digits !== '1') response.hangup();
      break;
    case 'dial-result': {
      const bridged = event.DialBridged === true || event.DialBridged === 'true';
      const completedWithoutBridgeFlag = event.DialBridged == null &&
        ['completed', 'answered'].includes(event.DialCallStatus);
      if (bridged || completedWithoutBridgeFlag || event.DialCallStatus === 'canceled') {
        response.hangup();
        break;
      }
      response.play(audio(`${brand}-greeting`));
      response.record({
        action: url('recorded'), method: 'POST',
        recordingStatusCallback: `https://${context.DOMAIN_NAME}/notify`,
        recordingStatusCallbackMethod: 'POST', recordingStatusCallbackEvent: 'completed',
        playBeep: true, timeout: 5, maxLength: 180,
        finishOnKey: '#', transcribe: false, trim: 'trim-silence',
      });
      break;
    }
    case 'recorded':
      response.play(audio('goodbye'));
      response.hangup();
      break;
    default:
      response.hangup();
  }
  callback(null, response);
};
