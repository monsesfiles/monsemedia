# Backblaze B2 private direct-gallery pilot

This replaces the **disabled** Cloudflare R2 pilot. Do not activate R2 or any paid plan. Supabase remains the source of truth for authentication, existing delivery objects, metadata, access, payment checks, and other Studio data. No existing gallery is moved or deleted. This is not a full Supabase replacement.

## No-card setup and safeguards

Backblaze advertises 10 GB of free B2 cloud storage. Use a new private dedicated empty bucket, no Object Lock, and no direct/manual uploads or other apps writing to the bucket. Keep originals independently backed up. Create a standard application key restricted to that one bucket, with list bucket, list/read/write/delete file permissions, and without bucket/key management or filename restrictions. Never paste credentials into source, chat, or a client page. Verify current provider charges, quotas, caps and alerts in the account, and do not add a card or authorize paid billing. Cloudflare transfer partner terms can reduce B2 transfer charges; this is not a guarantee that every provider operation or account charge is free.

The application uses a hard decimal **8,000,000,000-byte (8 GB)** cap for this dedicated bucket via SQLite triggers and durable reservations. Previews, unfinished uploads, and pending deletion count toward it. Unknown upload outcomes retain reservations; retries only recover a verified matching file version, and do not issue another upload. For unresolved operations, audit the ledger and actual bucket before any manual correction. Do not clear reservations just to reclaim a budget. The guard is not an account-wide cap, and cannot account for manual uploads or out-of-band modifications.

## Cloudflare setup

Provision a separate free D1 database (suggested name: monse-b2-quota), run cloudflare/d1/002-b2-quota.sql, and verify two tables and four triggers. Do not use the existing shadow metadata database. No initial scope row is needed; the owner budget endpoint validates the empty private bucket and binds its identity.

Pages project production bindings and variables:

| Name | Type |
|---|---|
| B2_QUOTA | D1 binding for the dedicated quota database |
| B2_APPLICATION_KEY_ID or B2_KEY_ID | encrypted secret (existing canonical value takes precedence) |
| B2_APPLICATION_KEY | encrypted secret |
| B2_BUCKET_ID | optional variable; if absent, resolved from the single restricted key's authorized bucket |
| B2_BUCKET_NAME | variable |
| B2_ENDPOINT | optional S3 endpoint; if supplied, validated against the Native API authorization response |
| SUPABASE_SERVICE_ROLE_KEY | encrypted secret; existing project server-side key |
| DELIVERY_SIGNING_SECRET | encrypted secret; independent strong random secret of at least 32 characters |
| DELIVERY_B2_ROUTING | variable; initially false |
| DELIVERY_B2_WRITES | variable; initially false |

In Studio Settings → Backblaze storage → Test connection, an authenticated same-origin POST verifies the bucket settings. With a dedicated initialized quota database and all four safety triggers, it uploads a tiny synthetic file, downloads and checks exact bytes, and deletes its version with quota reconciliation. It never changes routing or production write flags, moves client media, or removes records. If the provider rejects `listBuckets`, verify that the restricted key has that capability; never switch to an account-wide master key.

Never expose these secrets to the client. Redeploy after binding. The status endpoint /api/delivery-storage?status=1 returns readiness booleans only. With configuration absent or routing disabled, legacy Supabase delivery remains active. Test with routing true and writes false first; verify legacy gallery access, payment and guest authorization. Then enable writes only for a synthetic owner test draft. The owner must explicitly select the B2 option on a new empty direct gallery; this is not automatic migration.

## Verification before real use

Test in an isolated account or synthetic test draft without sending real customer email. Test small and multipart files, verify original bytes, preview, favorites, cover, ZIP download, and owner portfolio selection. Test unrelated accounts, revoked invitations, unpublishing, payment refunds, and expiration. Confirm the budget counts previews and every part, the database rejects over-budget writes, and the provider stays within the expected free allowance. Monitor the provider dashboard. Do not change routing or the signing secret while active B2 galleries depend on it; writes can be disabled independently.

New B2 pilot galleries use a 72-hour client access window from manual publication/invitation issuance and require owner confirmation of an independent backup before publication. Existing legacy galleries are unchanged. Invitation extension is manual. The pilot does not automatically email real clients. The server rechecks access and payment on every private media read.

**Physical automatic deletion is not active.** Expiration blocks new client access; it does not remove actual media. A future retention-safe cleanup must retain service dates, locations, contracts, payments and client history, record independent backup verification and delete each provider file/version with confirmed results. Do not use bucket-wide lifecycle deletion or the legacy gallery-record deletion flow for expiry cleanup. Do not delete backups or existing galleries to release quota.

## Local tests

```sh
node --test .github/tests/{b2-storage,delivery-storage,pages-function-syntax,client-gallery-session,gallery-release,gallery-print-request}.test.mjs
```

Tests use synthetic records, SQLite and mock provider calls; they do not verify live Backblaze credentials or a real Pages deployment.
