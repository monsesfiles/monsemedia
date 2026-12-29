# Cloudflare database staging and storage transition

R2 was not activated and is no longer the proposed storage provider. See [Backblaze B2 delivery storage](BACKBLAZE-STORAGE-MIGRATION.md) for the replacement pilot. No legacy galleries or production database have been migrated.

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

## Local staging test

```sh
python cloudflare/d1/test-stage.py
```
