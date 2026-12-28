# Monse Media ACE — Groq-only deployment

ACE runs in the private, authenticated Monse Media Studio. Cloudflare Pages still hosts the site and its server function; **Workers AI is no longer an ACE provider**. All cloud inference requests in that function go only to Groq. Local protocols and compatible installed device voices do not call a cloud AI provider.

## Cloudflare Pages (production)

1. Retain the existing Pages project, build settings, domain, Supabase auth and the encrypted **GROQ_API_KEY** secret. Never put an API key in the browser, a public variable, GitHub source or ACE chat. Rotate a key if it has been shared in a chat or other public location, then update only the Cloudflare encrypted secret and redeploy.
2. The text model defaults to `openai/gpt-oss-120b` (an optional existing `GROQ_MODEL` override is supported); photos use the documented Groq vision model `qwen/qwen3.8-27b`. Verify model access on the actual Groq account before depending on it. Missing secret, unavailable model, authorization errors and rate limits fail clearly. No hidden provider substitution, no Workers AI calls, no automatic paid-plan upgrade.
3. The old **AI** Workers AI binding may remain configured for unrelated site uses; ACE never invokes it. Do not remove hosting, Pages Functions, Supabase or other bindings. No billing or account plan changes are included in this release.
4. Optional website editing needs the existing encrypted **ACE_GITHUB_TOKEN**, a fine-grained token restricted to `monsesfiles/monsemedia` with Contents and Pull requests read/write and metadata read permission. ACE generates precise, signed previews only for allowlisted public presentation files, creates review branches and never writes directly to main. Inspect the actual diff and preview before approving a merge. The token is never sent to the model or exposed to the browser.
5. Sign in to /admin, open ACE and use **Test Groq** and **Test photo AI**. They send a short non-client text prompt and a fixed synthetic red square respectively; a configured key alone is not live verification. Compose ordinary questions or choose Write a response / Edit website. Local routines work even if Groq is unavailable.

## Speech and privacy

- **British device voice (default):** ACE prefers a recognised feminine en-GB voice with localService available (e.g. enhanced Serena or Kate). No network-backed synthesis or automatic male/unknown fallback. Exact availability depends on device. On Mac, check System Settings → Accessibility → Spoken Content / Read & Speak; on iPhone use Settings → Accessibility → Read & Speak (or Spoken Content) → Voices → English (UK) and download an enhanced feminine voice if available. Reopen the Studio after installing.
- **Optional Groq voice:** Open Voice settings, explicitly enable Groq speech, choose Hannah, Diana or Autumn, and press Hear ACE's voice. English Orpheus (`canopylabs/orpheus-v1-english`) provides female voice personas; the docs do not promise a British accent. The previous Cloudflare/Athena consent does not transfer to Groq. When enabled, short spoken chat replies or explicitly enabled short briefing text are sent to Groq for synthesis; sensitive data should remain on-device. The provider has a 200-character limit per request. ACE caps a line at 600 characters for cloud speech, splits it at text boundaries into up to four WAV requests and validates/combines the audio. Longer replies use the installed British voice in full (no hidden text truncation beyond the existing reply size limit). Local protocol replies, local commands and private financial reviews never use Groq TTS. Replay uses in-memory cached audio; sign-out/voice selection change clears it. No persistent audio files.
- If Groq denies or rejects its voice model, or requires paid speech access, ACE switches Groq speech off in the current browser, persists that state across reloads and falls back to a compatible installed British voice. Explicitly re-enable only once speech-model access changes. Voice rejection does not affect chat or photo AI. Temporary rate limits and audio failures fall back locally without revoking speech consent. If no voice is installed, text stays available and the settings identify the device setup steps. The retired Cloudflare daily reset no longer controls ACE.
- The existing microphone uses the browser/device's Web Speech recognition when supported. The browser may process recognition using its own speech service; only recognised text is submitted to ACE. This is separate from the application's Groq-only AI routing. Device keyboard dictation remains the fallback. A future optional Groq transcription path requires separate recording consent and testing.
- The audible briefing retains its existing collapse, period, auto-read and greeting preferences. The studio soundtrack's pause and ducking are unchanged.

## Images and local commands

- Attach up to three user-provided photos/screenshots. ACE resizes JPEGs on-device and sends only when the user submits to Groq (never Workers AI). Avoid sharing confidential client photos without permission. Vision output may be mistaken. Attachments are not stored in galleries or repository.
- The browser keeps chat context only during the current ACE conversation. Local commands/protocols are excluded from cloud history and cloud voice. The local routines read already-loaded owner-authorized Studio data, distinguishing unknown records from zero. They do not change records or send messages.
- Website previews expire after 20 minutes, require exact unique source matches and must be reviewed. Closing an unwanted PR or reverting a merged one is the safe rollback. Provider access and billing limits are account-specific. Check the Groq console; no plan upgrade is required or performed by ACE.

## References

- Groq vision: https://console.groq.com/docs/vision
- Groq speech: https://console.groq.com/docs/text-to-speech/orpheus
- Groq limits: https://console.groq.com/docs/rate-limits
