# Studio Ash: Personal and School Gmail

This is a **Studio-only** integration that starts with read-only metadata. Install the infrastructure below before using **Ash → Gmail inboxes**. It currently shows up to 12 recent unread headers per mailbox, Google's unread count, and suggestions based on Gmail labels and disclosed keyword rules. “Possible cleanup” is never an automatic action. By default, open the correct Gmail account to archive items there; manual archive can be activated separately with the setup below. Compose an editable reply locally and copy it to Gmail; this version cannot create Gmail drafts or send mail. Gmail metadata and draft text never enter Groq.

## Configure Google once

1. Create or select a dedicated Google Cloud project for this integration, enable the **Gmail API**, and configure the Google Auth platform consent screen. A personal Gmail account generally requires an **External** audience. For Testing, add the precise Personal and School addresses as test users. School Google Workspace policy can require the school's administrator to approve this OAuth app; do not try to bypass that policy.
2. Under Data Access configure only `https://www.googleapis.com/auth/gmail.metadata`. It gives access to labels and requested headers, not message bodies. This is a restricted scope. Review Google's requirements for [Gmail scopes and verification](https://developers.google.com/workspace/gmail/api/auth/scopes) and [user data](https://developers.google.com/workspace/workspace-api-user-data-developer-policy). For external Testing, grants for this scope generally require fresh consent after seven days. For durable production eligibility, follow the relevant Google verification rules; private/testing use does not prove verification is complete.
3. Create a **Web application** OAuth client with exactly `https://monsemedia.pages.dev/api/studio-gmail` as an authorized redirect URI. If using a different verified production hostname, configure that exact hostname in both Google and the Cloudflare origin variable. Do not reuse a general OAuth client or register arbitrary preview origins.

## Optional: selected-message archive

Only enable this after reviewing [Google's Gmail scope requirements](https://developers.google.com/workspace/gmail/api/auth/scopes). Google requires the broader restricted `https://www.googleapis.com/auth/gmail.modify` scope to remove Gmail labels. The application never uses this grant to fetch bodies, send, delete, mark read, or bulk-modify unselected mail. First apply `cloudflare/studio-gmail-archive.sql` **once** to add the archive capability columns; the column migration is needed for the newer application even if the archive feature stays off. Add the modify scope to Google Data Access and set the Pages variable `STUDIO_GMAIL_ARCHIVE_ENABLED=true` only when you are ready for the optional feature. Leaving it off disables archive execution even for previously upgraded accounts. A connected read-only mailbox must explicitly select **Allow manual archive**, accept the separate Google consent, then individually select and confirm the less-urgent unread items. Ash only removes the `INBOX` label. To return a mailbox to metadata-only consent, disconnect to revoke Google access and connect read-only again with the archive option unused.

## Configure Cloudflare Pages

1. Create a dedicated D1 database, then apply [`cloudflare/studio-gmail.sql`](cloudflare/studio-gmail.sql) to that database (Cloudflare D1 console or Wrangler). Bind it to the Pages project as **`STUDIO_GMAIL_DB`**. Use a distinct test database and Google client for any authorized preview.
2. In the production Pages project's variables and secrets, add:
   - `STUDIO_GOOGLE_CLIENT_ID`: Google Web application client ID.
   - `STUDIO_GOOGLE_CLIENT_SECRET`: Google Web application client secret; encrypted secret.
   - `STUDIO_GMAIL_TOKEN_KEY`: a dedicated random 32-byte key encoded as 43 unpadded base64url characters; encrypted secret. Generate locally (e.g. `node -e 'console.log(require("node:crypto").randomBytes(32).toString("base64url"))'`). Never paste it in chat, browser fields, or source control. Protect backups; changing it without a migration makes previous grants unreadable.
   - `STUDIO_GMAIL_ORIGIN`: exact production HTTPS origin, e.g. `https://monsemedia.pages.dev` (also the default). No trailing slash.
3. Redeploy Pages with the bindings and variables. Confirm credentials never appear in logs, browser responses, or build output. Test with each authorized account independently.
4. In the verified owner Studio session open **Ash → Gmail inboxes**. Choose **Connect personal Gmail**, review consent and select your personal account; repeat using **Connect school Gmail** and the school account. Keep the same tab throughout. The app won't connect the same address twice or silently replace a slot.

To quit using the feature, choose **Disconnect** for each mailbox, or revoke access in the applicable Google Account. Studio access is checked on every action; Gmail access tokens are held only for the current server request. Refresh tokens and short-lived PKCE credentials are encrypted at rest. Normal display only requests the sender and subject of unread inbox samples and does not cache headers.

Official references: [Google web-server OAuth](https://developers.google.com/identity/protocols/oauth2/web-server), [testing refresh token expiry](https://developers.google.com/identity/protocols/oauth2), [Cloudflare Pages bindings](https://developers.cloudflare.com/pages/functions/bindings/).
