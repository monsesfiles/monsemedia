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

## Isolated D1-native delivery staging

A separate, disabled-by-default route `/api/delivery-records` does not use any Supabase credentials, gallery rows, sessions or functions. The old pilot and its galleries are isolated, unchanged, and are never redirected to this route. This is for **new private direct deliveries only**. Do not manually mark a legacy gallery as native. Keep existing verified service history and never upload old gallery photos to recreate a delivery.

Prerequisites before enabling a production pilot:

1. Apply `cloudflare/d1/006-b2-delivery.sql` in the private verified `CLIENT_RECORDS_DB`. Preserve `005`; no client rows are copied or activated by the new schema. This route requires the existing D1 `clientSession` export.
2. Verify D1 is now authoritative for the particular projects and payment ledger, including refunds, voids, cancellations, switching assigned accounts, and amounts. Do not set `DELIVERY_B2_D1_LEDGER_AUTHORITATIVE=true` for stale or read-only migrations. The release gate fails closed otherwise.
3. Keep `DELIVERY_B2_D1` and `DELIVERY_B2_D1_WRITES` false until the owner Studio upload UI, independent account gallery listings, cleanup job and rollback have been verified in an isolated rehearsal. The staged owner UI is `/studio-delivery-b2.html`; it only displays records to a verified Studio session. It lets the owner select the explicitly linked project, resume an upload with the same original, publish manually, or revoke access without deleting data. The endpoint permits only explicit owner operations, verifies every stored part before manual publish, and returns a private guest link with a 72-hour deadline. Clients are never automatically emailed via this route.
4. Test with synthetic, authorized records and a distinct test bucket/quota database. Confirm valid access and checkout-independent test ledger flows, unrelated accounts, revoke/unpublish behavior (native revocation ends all access), paid→refund denial at both view and ticket redemption, 72-hour expiry, favorites, mobile viewing and download. A large file is split into bounded parts and currently has no generated image preview. The standard small image preview will use its original.
5. Native D1 code reserves the first new gallery number as `MM-0002` (the first gallery stays archived as `MM-0001`) and allocates subsequent numbers transactionally; if a different verified live counter exists at rollout, reconcile before opening writes. Numbering does not publish a gallery or bypass project linkage. New routes currently require the client and a tracked, owner-linked project.
6. The legacy pilot has no automatic deletion. The scheduled retention below applies solely to newly published native D1 deliveries. Never use bucket-wide lifecycle deletion or publish an imported legacy gallery through the native route. Keep the user's Seagate backups untouched.

Local direct route tests use Node 22+ SQLite, synthetic D1 account/payment records and mocked Backblaze objects: `node --test .github/tests/delivery-records-d1.test.mjs`. They do not touch production.

### Scheduled physical cleanup for newly published native deliveries

Apply `cloudflare/d1/007-b2-retention.sql` **after 006**, on the same private verified `CLIENT_RECORDS_DB`. When a native gallery enters published state, a D1 trigger atomically queues original Backblaze parts at the original 72-hour deadline. Replacing a guest link cannot extend it; earlier revocation blocks access but does not shorten the retention period. The job does not delete any draft, pre-existing legacy galleries, backup, gallery/file metadata, client identifiers, project/service/locations, payment records, or contracts. Older deliveries with no proven native publication have no automatic backfill.

Copy `cloudflare/wrangler.b2-retention.example.toml` for an isolated scheduled Cloudflare Worker. Use verified bindings for the exact `CLIENT_RECORDS_DB` and `B2_QUOTA` pairing, the approved dedicated private bucket, and its existing bucket-restricted key as encrypted Worker secrets. No HTTP route is exposed. Keep `DELIVERY_B2_D1_RETENTION=false` until a separate synthetic rehearsal passes, including validating the trigger, published audit deadline, refusal before the deadline, retries, one genuine provider-version removal after expiry, and preservation of non-media records. Do not change flags, database records or secrets in a repository checkout.

Verified publication needs a recent worker heartbeat as well as the SQL trigger; it fails closed after twenty minutes without check-in. The five-minute schedule claims work atomically and processes at most four physical part keys per run. Access ends exactly at 72 hours, but Backblaze cleanup may take additional runs for larger galleries or after a provider interruption. The queue retains the completion time and reports sanitized retry states; no quota is released before Backblaze confirms absence of the tracked version. An unknown or extra version is an audit case, not an instruction to clear the reservation manually. The scheduler continues processing already promised cleanups if native gallery routing/writes are paused; do not remove it in an app rollback.

Local tests: `node --test .github/tests/b2-retention-worker.test.mjs .github/tests/delivery-records-d1.test.mjs .github/tests/b2-storage.test.mjs`. No production account, publishing, or B2 objects are needed for those tests.

#### Prepare a deployable source package without touching production

From the repository root, run:

```sh
node --test .github/tests/b2-retention-package.test.mjs .github/tests/b2-retention-worker.test.mjs .github/tests/b2-storage.test.mjs
node cloudflare/prepare-b2-retention.mjs --out /tmp/monse-retention-staging
```

Use a **new** outside-repository directory; the script refuses overwrite. It copies only the two Worker modules, the disabled and route-free example configuration, and the four schema files, with a SHA-256 manifest. It reads no credentials, calls no services, and does not touch Pages, D1, or Backblaze. The integration test passes the same synthetic publication through the real retention Worker and B2 adapter with in-memory SQLite and mocked provider calls. It checks that the expected object survives one millisecond before the deadline, is physically removed after the deadline while another stays intact, frees only the right quota reservation, and keeps the project, payment, contract, file and completion records. This is not proof of an actual Cloudflare scheduled tick or remote B2 deletion.

For a deployment rehearsal, use a private, disposable test bucket and separate disposable D1 databases, never a real project or client email. Initialize the test client database with schemas 005, 006 and 007 and the test quota database with 002. Run the Worker with the known synthetic fixture only; before testing deletion inspect the database/bucket match and scoped key. To test true expiry without waiting three days in this disposable environment, seed a synthetic publication and its linked test object using the past 72-hour window while the test Worker is off, then observe one real tick. Don't shorten or rewrite real deadlines or seed fake data in a production binding.

After authentication and before deployment, copy the example to a separate operator-local configuration. Verify intended D1 IDs and names, bucket name, encrypted scoped Worker secrets and absence of public routes; never use example placeholders as account settings. A Wrangler build-only check can use `wrangler deploy --config <operator-config> --dry-run --outdir <new-local-build-dir>`. Keep both public URL switches and retention routing off during preparation. No actual deploy command is run by the repository helper. Existing encrypted Pages credentials are not a copy source; use an owner-held key or create a separate restricted key for the Worker without rotating the Pages key. A recent D1 heartbeat only proves cron wiring; a verified disposable provider deletion is still required before enabling real delivery.
