# Monse Media ACE — free-tier deployment

ACE is a private, authenticated website-editing workspace. The admin page already
uses Supabase. The Pages Function checks the verified Supabase user and the
existing studio_admins membership on **every** request. The AI sees only selected
public presentation source files, never client records, credentials or database
data.

## Cloudflare Pages (production)
1. In **Workers & Pages → monsemedia → Settings**, confirm the Workers **Free**
   plan and its usage limits. Do not enable a paid plan or paid AI credits.
2. Under Production **Bindings → Add → Workers AI**, name the binding **AI**.
3. Under Production **Variables and Secrets → Add**, create an encrypted secret
   named **ACE_GITHUB_TOKEN**. Never put its value in a source file, a public
   environment variable, the admin chat, or a message.
4. In GitHub, create a fine-grained personal access token, restricted to
   **monsesfiles/monsemedia**, with an expiration and only repository
   **Contents: Read and write**, **Pull requests: Read and write** (plus the
   automatically granted Metadata read permission). No account-wide, admin,
   Actions, secrets, organization, or other access is needed. This credential
   lets ACE create review branches and pull requests; the backend never writes
   directly to main. Paste it only into the Cloudflare encrypted secret field.
5. Redeploy after saving the binding and secret. The Pages build must include
   the repository-root functions/ directory and serve static site files from
   the existing output directory. Retain the current build settings.
6. Sign in to the studio at /admin, open ACE, and make a small test proposal
   (e.g. change homepage mobile type size). Inspect the exact edits, then use
   **Create review branch**. Open GitHub's pull request and review the diff and
   Cloudflare preview if configured before merging. Merging main triggers the
   usual Pages deployment. Do not merge a test PR if you do not want the change.

## Limits and rollback
- Uses the specified Workers AI model on the Cloudflare free plan. Cloudflare's
  daily free allocation and availability limit requests. If exhausted, retry
  after reset; do not enable billing. Cloudflare quotas may change.
- ACE handles small changes to the presented public HTML/CSS and selected visual
  JavaScript. It does not modify authentication, server logic, Supabase schema,
  admin HTML/JS, or client data. Larger or multi-page edits should be split up.
- Proposals expire after 20 minutes and require an exact, unique source match.
  If main changed, regenerate a proposal. The exact changes are shown before
  a branch is created. AI-generated changes may still be incorrect; review them.
- No production deployment is triggered by ACE itself. Close an unwanted PR;
  if a merged PR needs undoing, revert it in GitHub and deploy the revert.
- To disable ACE edits, remove/revoke ACE_GITHUB_TOKEN. Remove the AI binding
  to disable AI requests.
- Keep the token scoped to this repository only and rotate it on expiration.

## Voice conversation
- **Talk to ACE** asks questions using the Cloudflare AI binding; it cannot inspect
  private data or change files. **Edit website** creates a preview and still
  requires a separate GitHub review. Talk mode only needs the AI binding; editing
  additionally needs the repository credential.
- The microphone button uses the browser's Web Speech recognition where supported
  (some browsers process audio using their own speech servers). Only recognised
  text is submitted to ACE. If in-page recognition is unavailable, use the device
  keyboard dictation microphone and send the message manually.
- Speech synthesis selects only a recognisable feminine British English voice
  (prefer enhanced, premium or natural device variants). Voice settings allow previewing and choosing any
  available en-GB voice. The browser does not expose gender information, so ACE will not use an
  unknown or male fallback. Exact voice depends on the installed voices. Use Replay reply if automatic audio
  playback is restricted; speech stops when ACE is closed or the user signs out.
- No additional speech API key or subscription is used. This does not grant new
  AI allowance; Cloudflare's existing free-tier limitations still apply.

## Photo chat, writing and audible briefing
- Open ACE and choose **Chat with ACE**, **Write a response**, or **Edit website**.
  In writing mode choose a tone (professional, kind, friendly, firm, casual or
  concise), describe your situation, and copy the reply. ACE never sends the
  drafted message. English and Spanish are supported by request.
- Attach up to three photos or screenshots in any mode. Photos are decoded and
  resized to JPEG on the device (maximum 1,800 pixels on the longest side;
  unsupported image formats may need converting). They remain attached for
  follow-up turns until removed. Closing ACE/new chat clears local attachments
  and conversation memory. Images are sent to Cloudflare Workers AI when a request
  is submitted, not saved in a gallery or committed to GitHub. Avoid sharing
  confidential client information without permission. Models can misread images
  and drafts require owner review.
- Requests with photographs select the vision-capable Gemma 4 model using the
  same AI binding and free-plan allowance; text-only requests use the existing
  text model. No new API key is required. GitHub credentials remain required
  only for website editing.
- After login, the ACE studio briefing uses the existing authorized dashboard
  counts and planner data. It reports pending inquiries, upcoming sessions,
  active projects, delivered galleries and unfinished tasks. Numeric counts
  (not names, photo data, or task text) are saved locally to compare changes
  with the previous briefing on that browser. Missing records are identified as
  unconfirmed; the briefing is not an email inbox or a deployment audit log.
- Automatic audible briefings are enabled by default and use the same chosen
  British English device voice. Disable automatic playback at any time. Some
  browsers require a user tap: use **Hear briefing** in that case. The briefing
  runs locally without the Cloudflare AI binding and does not send dashboard
  records to the AI model.


## Natural ACE voice and collapsible briefing
- The studio hero retains “Welcome back, Monsé.” The briefing is collapsed
  initially, remembers its open/closed preference on this device, and can
  speak even while collapsed. The time-sensitive salutation remains in the
  briefing only.
- A calm, original feminine British voice is available through the existing
  Cloudflare Workers AI binding using the Athena speaker of Deepgram Aura 2.
  Enable **Natural female British voice** in the expanded briefing or ACE's
  Voice settings. Enabling is an explicit preference: spoken text is sent
  to Cloudflare for speech synthesis. The API requires verified admin access,
  uses a fixed speaker, caps each text request and returns uncached MP3 audio;
  replaying the last identical line uses the in-memory recording. Nothing is
  saved to the repository or gallery. No additional API key or paid plan is
  configured; voice generation consumes the existing daily AI free allowance.
- Without the AI binding, the device voice remains the fallback. ACE prefers
  enhanced/premium feminine en-GB voices and never automatically substitutes
  a male or unknown voice. On iPhone, Settings → Accessibility → Read & Speak
  (or Spoken Content) → Voices → English (UK), download an enhanced feminine
  voice such as Serena or Kate if available; then reload the studio. Actual
  voice availability depends on the device's browser. If playback is blocked,
  tap Hear briefing again to play the prepared audio.
- Unless you explicitly enable natural speech, the briefing remains local
  and does not send its text to Cloudflare's speech model.


### Local studio mode and daily allowance

ACE's briefing, read-only studio commands (briefing, reminders, pending inquiries,
next session and active projects), and compatible on-device feminine British
speech do not use Workers AI. Local command text and replies are not added to
cloud conversation history or sent to the natural speech endpoint. The existing
private finance review remains separate and does not send financial answers to
the cloud voice service.

Natural cloud voice, advanced chat, image analysis, response drafts and edit
previews share the free Workers AI allowance. When the provider explicitly
reports daily depletion, the browser records only the reset timestamp (not
private content), pauses further generation requests until midnight UTC, and
shows the reset in Amarillo time (6 PM CST / 7 PM CDT). Transient rate limits do
not trigger that daily pause. Existing cached audio can be replayed; otherwise
natural voice falls back to a compatible installed device voice. If no such
voice is installed, the written briefing and local commands still work.
Voice settings can be opened directly from the collapsed briefing.
This is a browser-side convenience guard, not a replacement for Cloudflare's
server-side quota enforcement. No paid service is enabled. Tasks and reminders
shown locally come from the signed-in dashboard; these commands do not create
tasks or schedule background notifications.


### Optional Groq text provider

1. Create a key at https://console.groq.com/keys. Check your Groq account plan
   and rate limits; this integration does not enable paid billing.
2. Cloudflare Pages: Workers & Pages → Monse Media → Settings → Variables and
   Secrets. Add the encrypted secret `GROQ_API_KEY` for the Preview environment
   and, after review, Production. Never put the key in a repository, HTML,
   browser storage, or a chat message. Redeploy after adding the secret.
3. Sign in as the owner on the preview. Open ACE, confirm the Groq text provider
   label and ask "Reply with ACE Groq connection check" (no client details).
   The reply should be labelled Groq text AI. A configured label only confirms
   that a key is present, not that the key or account is valid.
4. Text chat and response writing use Groq's openai/gpt-oss-20b model when
   configured. Groq has its own rate limits; no unlimited usage is implied.
   Image requests, website previews and natural voice continue to use
   Cloudflare. Local commands still work without either model. Changing
   providers clears the cloud conversation context. Do not attach sensitive
   client material to external AI.
5. Verify the Cloudflare quota pause does not block Groq text. Verify photos
   still route to Cloudflare, and a Groq rate-limit error does not pause local
   commands or Cloudflare. Remove the Groq secret and redeploy to revert.
