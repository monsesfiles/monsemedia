# Direct delivery storage migration — Phase 1 pilot / Phase 2 shadow staging

This is an additive release. Cloudflare R2 is not activated on the account; activation requires the owner to approve possible metered storage and operation charges. Supabase remains the production identity, metadata,
payment ledger, booking, contracts, project media and existing direct-gallery
storage. No production record or original is copied, removed or migrated by
deployment. No new GitHub Actions schedule or paid resource is created.

## Phase 1: configure a private R2 pilot

Use a dedicated **Standard** R2 bucket, for example `monse-private-deliveries`.
Do not enable public access, r2.dev, a public custom domain, or a bucket-wide
three-day lifecycle rule (drafts may be uploaded days before publication).
R2 is metered; check the account's free allowance and billing preferences first.

In Cloudflare **Workers & Pages → monsemedia → Settings → Bindings → Add → R2 bucket**,
bind the actual private bucket as `DELIVERY_R2`. Configure these **production**
settings under Variables and Secrets (never commit values or paste them in chats):

| Name | Type | Purpose |
| --- | --- | --- |
| DELIVERY_R2 | R2 binding | private delivery objects |
| SUPABASE_SERVICE_ROLE_KEY | encrypted secret | existing project's service-role JWT, used only server-side for existing gallery records and release checks |
| DELIVERY_SIGNING_SECRET | encrypted secret | new independent cryptographically random secret, at least 32 characters |
| DELIVERY_R2_ROUTING | variable | initially `false`; set `true` only to test/activate the private bridge |
| DELIVERY_R2_WRITES | variable | initially `false`; set `true` only for the owner-approved upload pilot |

Redeploy after changing bindings/settings. All secret and bucket requirements
must be satisfied for the bridge to report ready. With routing off or absent,
the website uses the existing Supabase delivery endpoints. Check
`/api/delivery-storage?status=1` (reports booleans only). Do not set writes true
until existing guest/account legacy galleries and payment gates work with
routing true and writes false.

When writes are enabled, the authenticated owner will see a Cloudflare R2 pilot
checkbox on an **empty direct gallery draft**. It is unchecked by default.
The queue saves a per-job storage choice and uses bounded 8 MiB R2 parts and
SHA-256 object checksums. Existing galleries keep their original provider. Do
not use this for an important client until a synthetic owner/account/guest
round-trip passes on the actual deployed Pages project.

Pilot manual testing:
1. Create a synthetic client and new direct-gallery draft only in a dedicated
   test environment/account; do not send an email to a real customer.
2. Leave the option unchecked and verify legacy upload, preview, share and download.
3. Create a separate synthetic empty draft. Select R2 and upload a small image
   and a multi-part sample; verify preview, full original byte equality,
   favorites, cover, ZIP, and the owner portfolio selector.
4. Check separate portfolio publication permission and a payment-gated
   draft. A gated pilot may not publish before verified full payment.
5. Confirm a verified owner can read/delete a draft; unauthenticated and
   unrelated client access fails; guest token revocation, unpublishing,
   payment refund, and expiry block signed media.
6. Publish manually only after an independent real backup exists. The owner
   sees a backup confirmation. The pilot client access window is 72 hours
   from manual publication/invitation issuance. Legacy galleries do not
   change. Automatic invitation dispatch stays disabled for pilot galleries;
   copy the link or open the manual email draft.
7. Verify byte sizes, usage, error rates and actual storage costs before more
   uploads. Do not change the signing secret or disable routing while any
   active R2 gallery depends on the bridge. Writes can be disabled independently.
   Do not use the old Supabase-only endpoint for R2 content.

The Pages Function uses Supabase's existing private-gallery edge service for
legacy operations, verified-account claiming, favorites and view statistics.
R2 media is signed on the server; each read also rechecks gallery publication,
identity/guest-link expiration, matching client ownership and verified payment.
No R2 public URL or service-role key reaches the browser.

## Expiration vs deletion

For R2 pilot galleries, the bridge stops serving gallery media at the existing
invitation expiry (72 hours at publication), including account access.
A new manually issued invitation can extend the window. The legacy Supabase
edge service is unchanged, so an older client or direct call may still return
gallery metadata, but cannot retrieve R2 objects through Supabase.
**Automatic physical deletion is not active.** Never apply a lifecycle rule to
the entire bucket: owner drafts and unverified backups would be lost. A
future scheduled cleanup must have a durable backup-verification record,
separate publication/expiration fields, retryable per-object deletion and
retained project/client/contract records. Existing legacy media is not removed
by this pilot. Metered storage remains in R2 until deliberately removed.
The owner can still remove a specific unpublished gallery using the existing
confirmed deletion flow. That flow deletes the gallery metadata; do not use it
as the future expiry/retention workflow.

## Phase 2: D1 shadow metadata staging (no production cutover)

`cloudflare/d1/001-shadow-schema.sql` is a portable, private staging schema
for the three direct-delivery tables. It retains each complete source row in
JSON, validates parent references, and records a per-table count/hash manifest.
It is **not** the final production schema, Supabase Auth, RLS, payments or
contracts replacement.

Use an authorized, private, consistent snapshot from the source database with
exactly three arrays: `delivery_clients`, `delivery_galleries`, `delivery_files`.
Do not export media binaries, secrets or auth password data. Do not place the
snapshot, staging database, SQL dump, or logs in the repo, Pages assets, or a
public folder. Run outside the website tree:

```sh
python /path/to/repo/cloudflare/d1/stage-deliveries.py /private/export.json
python /path/to/repo/cloudflare/d1/stage-deliveries.py /private/export.json --sqlite /private/staged.sqlite
```

Dry run prints only counts; the optional shadow import creates a new local
SQLite file with restrictive permissions, verifies referential integrity and
per-row/per-table hashes, and never connects to Supabase or Cloudflare.
A dedicated free-tier D1 database named `monse-delivery-shadow` was created and the five empty shadow tables were verified in Cloudflare on Dec 28, 2026. The staging database is not a production backend or bound to the site; no records were imported. Before
remote D1 import, design the final tables and permissions, validate a complete
snapshot and incremental changes, test authentication, reset/email flows,
payment and client boundaries, and backup/rollback. Keep Supabase authoritative
until these checks are complete. Contracts, financial data, personal Studio
records, other project galleries, and user identities must be migrated
separately with their own authorization and parity checks.

## Local tests

```sh
node --test .github/tests/delivery-storage.test.mjs .github/tests/pages-function-syntax.test.mjs
python cloudflare/d1/test-stage.py
```

These use synthetic records and mock Cloudflare/Supabase. Real Pages routing,
bucket permissions, Worker limits, and browser behavior still require the
isolated deployment round-trip above.
