# AnderHue forwarding and voicemail

`voice.cjs` is deployed as `/voice` in the AnderHue Twilio Functions service `anderhue-voice`. The public business number is **365-389-4004** and Don's forwarding destination is **905-809-1659**. Brett authorized this greeting and forwarding behaviour in chat `01a0f8a9-8777-7f12-917c-e3b8dffba0dc`.

## Call flow

1. Twilio calls Don while the caller continues to hear ringing.
2. Don privately hears “AnderHue business call. Press 1 to accept.” Only keypad **1** connects him to the caller. Silence, another digit or his carrier voicemail cannot accept.
3. If Don does not accept, the caller hears a prerecorded ElevenLabs **Matilda** greeting: “Thank you for calling AnderHue Paralegal. Our regular business hours are 9 a.m. to 5 p.m., Monday through Friday, Eastern Time. We can't take your call right now, but if you leave your name, number, and reason for calling, we will get back to you.” A matching **AnderHue Canada** recording is deployed for the separate corporate line. The scripts differ only in the entity name.
4. A beep starts a voicemail recording of up to 180 seconds. Five seconds of silence or **#** ends recording. Twilio then says “Thank you for your message. Goodbye.” and hangs up.
5. A completed conversation ends without recording or a voicemail prompt. The forwarding route is active at all hours; the greeting's business hours do not implement a schedule.

## Effective configuration checked December 2, 2026

- Number SID: `PN348d61aba4cbffe7e18dd9acc9408c13`
- Service SID: `ZS96f736804252ae03b0ff51d485b16aa1`
- Environment SID: `ZE2c3c7b85cd040851406616190924b486`
- Function SID: `ZHeeb18e97623d0fec02c6ba45717a27ba`
- Incoming voice URL: `https://anderhue-voice-3358.twil.io/voice`, HTTP POST
- Function visibility: **Protected** (Twilio signature required)
- Dial timeout: 25 seconds, subject to Twilio's call-setup timing
- Private acceptance timeout: 6 seconds
- HTTP Basic authentication for media access: **Enabled** (already enabled; unchanged)
- Connected-call recording: off. Voicemail transcription: off.
- The incoming `To` number selects Paralegal for `+13653894004`; the corporate default is Canada. A fixed `brand` value is carried through callbacks, including the separate call to Don.
- All four spoken prompts use Matilda WAV assets through `Play`; no built-in `Say` voice remains. The two greetings, private acceptance prompt and goodbye clip are **Protected** assets in the same service. Version 2 was deployed on December 2 at 09:42:39 in the Console's displayed timezone.

Messages are available under **Communications → Voice → Recordings** in the AnderHue account. Staff must sign in to Twilio to review them. No automatic email/SMS delivery or transcript service was added.

## Deployment and rollback

The website deployment does not publish this function. Upload the four files in `audio/` as **Protected** assets with their existing filenames. Update `/voice` in the existing Twilio Functions service with the checked `voice.cjs` source, keep visibility **Protected**, then save and deploy all. Inspect the deployment result and each number's effective route. Do not publish authentication secrets in source or change this function to Public for testing.

The audio masters were generated in Brett's ElevenLabs account with Matilda and Eleven v4, stability 50 and similarity 75. `Ander Hue` was spaced in the TTS scripts for pronunciation. Downloads were converted to mono 8 kHz, 16-bit PCM WAV with metadata removed. `audio/manifest.json` records the scripts and hashes. These public company prompts are separate from private caller recordings.

The former TwiML Bin `EH06d114feba033c46859d7ae105559ed4` remains retained as historical configuration. It forwards directly without acceptance screening or company voicemail, so restoring it would restore Don's personal-voicemail exposure. Prefer restoring a known working version of this screened function if a rollback becomes necessary.

## Verification

Eight focused tests in `voice.test.cjs` exercise call-flow decisions with a TwiML construction spy: initial forwarding, the acceptance prompt, exact-key acceptance, unanswered/busy/failed/declined handling, completed-call termination, recording termination, brand continuity and safe media selection. They do not simulate Twilio's SDK serialization, the phone network, recorded audio or media playback.

The working source was copied into the Studio sandbox for execution. Version 2 run `d8796fd29e5b474d` completed with exit code **0**, eight passes and no failures. The saved editor source matched the tested file exactly (SHA-256 `3ef077e9ee0145149c373de9668c44279b3f0fe183fb38296fa9a9434337a198`). Twilio showed the latest version deployed. Version 1 run `7f7f71a148774648` is retained as historical evidence; it passed six tests. An unsigned request to the protected handler returned HTTP **403**.

Local evidence is retained under `/Users/brettbilon/fabsy/outputs/anderhue-voicemail-2026-12-02/`, including the deployment receipt, test receipt and unsigned HTTP response. Version 2 sandbox log: `/Users/brettbilon/.local/share/studio-sandbox/runs/d8796fd29e5b474d/command-32dd1309a107.log`. Test artifact: `/Users/brettbilon/.local/share/studio-sandbox/runs/d8796fd29e5b474d/artifact-0b227dd9-test-results-v2.txt`.

Before the audio revision, live Twilio receipts confirmed an accepted call (`Digits=1`, `DialBridged=true`, followed by `Hangup`) and a call that was not accepted (`DialBridged=false`, followed by the company greeting and `Record`). The second call created a one-second recording. Brett heard the greeting and requested the Matilda replacement. These receipts establish the screening branches, but do not verify the new WAV playback or the contents of a substantive voicemail. Exact call and recording identifiers are retained in the local receipt.

### Remaining real-call check

Call the business number from a separate phone and verify these behaviours:

- Don answers and presses 1: both parties can hear each other; ending the conversation does not trigger voicemail.
- Don lets the call ring or his carrier voicemail answers: the caller never hears his personal greeting and instead hears the AnderHue greeting, followed by a beep.
- Don declines the call or answers without pressing 1: the caller reaches company voicemail.
- Leave a short test message, then find and play the resulting recording in Twilio.

The new Matilda audio test was requested from Brett after deployment. Do not treat the earlier synthetic-voice test as proof of WAV playback.

References: [Twilio Number screening](https://www.twilio.com/docs/voice/twiml/number), [Dial callbacks](https://www.twilio.com/docs/voice/twiml/dial), [Record behaviour](https://www.twilio.com/docs/voice/twiml/record), [Play](https://www.twilio.com/docs/voice/twiml/play), [Protected assets](https://www.twilio.com/docs/serverless/functions-assets/assets).
