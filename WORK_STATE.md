# AnderHue work state

Checked **December 2, 2026**. Project root: `/Users/brettbilon/.codex/worktrees/anderhue-launch/fabsy`. Source chat: `01a0f8a9-8777-7f12-917c-e3b8dffba0dc`.

## Completed voicemail configuration

- Deployed version 2 of the Protected Twilio `/voice` function in service `anderhue-voice`, with four Protected WAV assets. Console confirmed “Latest version is deployed” and deployment to `anderhue-voice-3358.twil.io` on December 2 at 09:42:39 in the displayed Console timezone.
- **365-389-4004** retains its saved incoming POST route to `https://anderhue-voice-3358.twil.io/voice` and now selects the **AnderHue Paralegal** greeting. A matching **AnderHue Canada** recording is ready for the separate corporate number. Both use ElevenLabs **Matilda**, the same script and only a different entity name. The acceptance and goodbye prompts also use Matilda.
- Calls forward to **905-809-1659**, with Don required to press **1** before bridging. Unaccepted calls receive company voicemail; completed conversations end without recording. No automatic email, SMS, transcription or hours-based routing was added.
- HTTP Basic authentication for recordings was already enabled and remains unchanged. All five unsigned version-2 function/asset requests returned HTTP 403; evidence is `unsigned-v2.json`.
- The saved editor exactly matched `ontario/anderhue-voice/voice.cjs`, SHA-256 `3ef077e9ee0145149c373de9668c44279b3f0fe183fb38296fa9a9434337a198`. Audio source names, scripts, conversion settings and hashes are in `ontario/anderhue-voice/audio/manifest.json`.
- Studio sandbox **d8796fd29e5b474d**, exit **0**, eight focused tests passed. Log: `/Users/brettbilon/.local/share/studio-sandbox/runs/d8796fd29e5b474d/command-32dd1309a107.log`. Artifact: `/Users/brettbilon/.local/share/studio-sandbox/runs/d8796fd29e5b474d/artifact-0b227dd9-test-results-v2.txt`. These are TwiML-construction branch tests, not a phone-network simulation.
- Local evidence: `/Users/brettbilon/fabsy/outputs/anderhue-voicemail-2026-12-02/receipt.json`, `completion.md`, `sandbox-tests-v2.json`, and `unsigned-v2.json`.

## Earlier real-call receipts and retained history

- Before the audio revision, the accepted-call receipt confirmed `Digits=1`, `DialBridged=true`, and final `Hangup` (incoming `CA65fd3bec0e72b14162efc46c4f36d504`). An unaccepted call confirmed `DialBridged=false`, company greeting plus `Record`, and a one-second recording (`CA3ff5c4c0ca994608d9d9ef859195342d`, recording `REc5a09a4064cec59cb648c8b127f102e1`). Brett heard the initial greeting and requested a human-sounding voice. Do not treat those receipts as verification of the later Matilda WAV playback.
- Version 1 sandbox **7f7f71a148774648**, exit 0, six passes, remains retained. Log: `/Users/brettbilon/.local/share/studio-sandbox/runs/7f7f71a148774648/command-719251bb0984.log`; artifact: `/Users/brettbilon/.local/share/studio-sandbox/runs/7f7f71a148774648/artifact-8305de1f-test-results.txt`.
- Reused December 1's purchased paralegal number, funding, public paralegal contacts and database migration. Prior receipt: `/Users/brettbilon/fabsy/outputs/anderhue-phone-2026-12-01/receipt.json`; related phone chat: `01a20aa8-c4f1-72c3-8893-745a80194040`; baseline commit: `c8937b1400519f3a4ec1c96fa304cf25cb62dd4e`.
- Workbench tasks `4a5ce132-41a2-4bff-9096-4e9e92a80fb1`, `a15a6a3e-561d-466d-b4c2-37af88ad5940`, and `1b78506e-4922-4352-bcb9-718f54322d0b` remain held in the shared ledger. The first and third outputs were truncated; the second candidate omitted screening and broke callbacks. None was deployed. Codex repaired the bounded handler and checked its branches in the sandbox. A successful independent model review of the final source is unavailable.

## Corporate number and website remain pending

Brett approved buying **365-389-5223** at US$1.15 immediately and US$1.15/month plus usage. Two purchase attempts failed. The actual Console error was `PROVISION_PHONE_NUMBER: +13653895223 is not available.` Each attempt was reconciled against fresh inventory containing only 4004; the balance remained US$18.78. Do not retry this unavailable number.

The Console currently offers **365-389-5425** at the same price. A question is pending for Brett to approve this replacement (optionally another available 365 number at the same price). It is selected on the review screen but has not been purchased. No corporate website number has been changed or deployed in this turn; the current parent page still contains the earlier personal contact number.

Next actions: after the replacement is authorized, purchase once and reconcile the result; assign the same Protected `/voice` POST handler; replace the corporate site's personal number with the owned Twilio number; build and check routes in the Studio sandbox, deploy to Vercel `anderhue-paralegal` under `execom`, and inspect the live numbers. Keep 4004 for Paralegal. Brett was also asked to test the new Matilda greeting and leave a substantive voicemail; inspect the corresponding call/recording receipt when it exists.
