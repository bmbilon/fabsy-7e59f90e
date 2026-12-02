# AnderHue forwarding and voicemail

`voice.cjs` is deployed as `/voice` in the AnderHue Twilio Functions service `anderhue-voice`. **365-389-7707** serves AnderHue Canada and **365-389-4004** serves AnderHue Paralegal. Don's forwarding and voicemail-text destination is **905-809-1659**. Brett authorized the greeting, forwarding and SMS delivery in chat `01a0f8a9-8777-7f12-917c-e3b8dffba0dc`.

## Call flow

1. Twilio calls Don while the caller continues to hear ringing.
2. Don privately hears “AnderHue business call. Press 1 to accept.” Only keypad **1** connects him to the caller. Silence, another digit or his carrier voicemail cannot accept.
3. If Don does not accept, the caller hears a prerecorded ElevenLabs **Matilda** greeting: “Thank you for calling AnderHue Paralegal. Our regular business hours are 9 a.m. to 5 p.m., Monday through Friday, Eastern Time. We can't take your call right now, but if you leave your name, number, and reason for calling, we will get back to you.” A matching **AnderHue Canada** recording is deployed for the separate corporate line. The scripts differ only in the entity name.
4. A beep starts a voicemail recording of up to 180 seconds. Five seconds of silence or **#** ends recording. Twilio then says “Thank you for your message. Goodbye.” and hangs up.
5. A completed conversation ends without recording or a voicemail prompt. The forwarding route is active at all hours; the greeting's business hours do not implement a schedule.
6. Once a voicemail recording is ready, Twilio calls `/notify`. Don receives a text from the business number with the business name, caller number when available, duration and a private listening link. The link opens an audio player without a Twilio login and expires after seven days. Recordings are not inserted into Don's carrier voicemail mailbox.

## Effective configuration checked December 2, 2026

- Paralegal number SID: `PN348d61aba4cbffe7e18dd9acc9408c13`
- Canada number SID: `PN5581f5eaab1fc561f3576be1feb9aa49`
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

The originals remain available under **Communications → Voice → Recordings** in the AnderHue account. Routine access is through Don's text messages; he does not need the Console. No email delivery or transcript service is enabled.

## SMS delivery and private playback

- `notify.cjs` is uploaded as the **Private** asset `/notify.js`. Protected Function `/notify` contains `exports.handler = require(Runtime.getAssets()['/notify.js'].path).handler;`.
- `listen.cjs` is uploaded as the **Private** asset `/listen.js`. Public Function `/listen` contains `exports.handler = require(Runtime.getAssets()['/listen.js'].path).handler;`. Public routing is required for the phone browser, but the handler requires an HMAC-signed recording ID and expiry before any API lookup or media access. Missing, tampered and expired tokens return 403.
- The runtime is Node 24. The service's existing `ACCOUNT_SID` and `AUTH_TOKEN` access remains enabled. Those credentials stay server-side. No secret was extracted or copied to another service.
- The notifier independently fetches the completed recording and its inbound call, permits only `RecordVerb` recordings of 1–180 seconds on the two approved business numbers, and fixes the recipient to Don. It never accepts a destination or media URL from a callback.
- Sync service `ISbec95fe181c1a788591f944203cd37d9` retains one document per recording, named `anderhue-voicemail-<RecordingSid>`. Atomic creation claims the send. Concurrent/replayed callbacks cannot create a second notification. A successful submit records the SMS SID; a status callback records delivery information.
- If a send or receipt write has an uncertain result, the claim is retained. Reconcile the Sync document and Twilio message log before manually resending; never remove the claim and retry blindly.
- Playback authenticates to the fixed Twilio media endpoint, embeds the MP3 in a small HTML audio player, and uses `no-store`, `no-referrer`, `noindex` and a restrictive CSP. Keep the bearer link confidential. The original recordings stay Basic-auth protected.

## Incoming text forwarding

Both numbers' incoming messaging route is `https://anderhue-voice-3358.twil.io/sms`, POST. No Messaging Service overrides their number settings. Protected Function `/sms` (`ZH1c5bca01f1b9056c13e62806388b0da5`) loads Private asset `/sms.js` with `exports.handler = require(Runtime.getAssets()['/sms.js'].path).handler;`. The asset is an exact copy of `sms.cjs`.

The handler fetches the actual inbound message before forwarding its text, business name and original sender number to Don at **905-809-1659**. Long messages are split without dropping text or splitting surrogate pairs. Sync documents claim the original Message SID and retain per-part content hashes and outbound receipts. Duplicate callbacks and uncertain sends cannot automatically resend. Delivery callbacks verify the actual outbound message; logs retain errors for reconciliation.

This is one-way forwarding. Don's replies to the business alert and messages from either business number are ignored to prevent loops. No automatic customer reply is sent. MMS attachments are counted and explicitly flagged, but only text is forwarded; attachment media remains in Twilio.

Version 4 deployed at Console time **10:27:29** on December 2, 2026. Both number configurations were saved and checked; unsigned `/sms` and `/sms.js` return 403. The eight new forwarding tests plus existing tests passed in Studio sandbox **34741694b3ed442f**, exit **0**, **25 passed**. Log: `/Users/brettbilon/.local/share/studio-sandbox/runs/34741694b3ed442f/command-db85c14a3c0d.log`; artifact: `/Users/brettbilon/.local/share/studio-sandbox/runs/34741694b3ed442f/artifact-88ccab1d-test-results-inbound.txt`. A fresh incoming-text carrier delivery check is pending; the first two texts arrived before the routes were saved.

## Deployment and rollback

The website deployment does not publish these functions. Upload the four WAV files in `audio/` as **Protected** assets with their existing filenames; do not upload the manifest. Copy `notify.cjs` and `listen.cjs` to `.js` filenames for upload as **Private** assets, preserving their contents exactly. Keep the wrapper visibility described above. Update `/voice` from `voice.cjs`, keep it **Protected**, then save and deploy all together. Inspect the deployment result and each number's effective route. Do not expose source assets or native recording media for testing.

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
- Leave a short test message, then open the listening link delivered to Don by text.

The Canada Matilda test subsequently passed its live greeting-fetch and recording checks: call `CAf51350cde88caf5187de03989d82da6e` retrieved the Canada WAV with HTTP 200 and saved recording `REce3b6b326bcafa6ef2083be6e8a952d2`, duration nine seconds. Brett supplied the heard greeting and spoken test message in chat. The agent did not independently listen to the recording.

The SMS version adds nine focused tests for token validation, both brands, concurrent duplicates, ineligible recordings, uncertain sends, delivery callbacks and authenticated audio playback. Together with the existing eight, **17 tests passed**, Studio sandbox `a1286576eb734b68`, exit **0**. Log: `/Users/brettbilon/.local/share/studio-sandbox/runs/a1286576eb734b68/command-82cd1bf0d8f6.log`; artifact: `/Users/brettbilon/.local/share/studio-sandbox/runs/a1286576eb734b68/artifact-47c1e909-test-results-sms.txt`. Version 3 was deployed at Console time **10:13:48**. Live unsigned requests to `/notify`, both source assets and missing/invalid-token `/listen` returned 403.

Fresh tests then produced a six-second Paralegal voicemail and an eight-second Canada voicemail. Twilio recorded **Delivered** for both texts to Don, at 10:21:08 and 10:22:18 MDT. Both private links loaded the correct business audio player without Console login, with audio readyState 4 and no media error. Their trimmed MP3 durations were 5.30275 and 7.07925 seconds. The agent verified media loading but did not independently listen. Exact call, recording and message identifiers are in `voicemail-sms-live-checks.json`. The earlier nine-second recording predates notification callbacks and has not been texted.

References: [Twilio Number screening](https://www.twilio.com/docs/voice/twiml/number), [Dial callbacks](https://www.twilio.com/docs/voice/twiml/dial), [Record behaviour](https://www.twilio.com/docs/voice/twiml/record), [Play](https://www.twilio.com/docs/voice/twiml/play), [Protected assets](https://www.twilio.com/docs/serverless/functions-assets/assets).
