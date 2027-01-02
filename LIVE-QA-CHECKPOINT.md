# Live QA checkpoint — Jan 1, 2027 (Central Time)

Production baseline: 31753ee5806f34728cabee72023c6cd4b4ac0f4e.

## Observed in the deployed site
- Client portal: account form becomes enabled, password field and optional passkey sign-in present; no activation-code control. Silent looping video is playing with readyState 4 and no visible controls.
- Contact: all three quote stages work. Wedding photography at 3 hours with two-week expedited delivery produces $500+ and the review preserves selections. No inquiry was submitted or external mail sent.
- Independent Studio email/password authentication: actual successful authentication; private overview and recovered projects accessible. Recovered history displays two projects; payment ledger is explicitly read-only. The old calendar, inquiry and photo-edit widgets indicate unavailable rather than zero.
- Native gallery workspace: signed-out access denied; authenticated owner sees delivery paused. Readiness checks returned 9/14. Remaining checks: native route enabled, verified payment cutover, authoritative ledger, gallery writes enabled, active scheduled retention worker.
- Supabase read-only management inventory: 2 projects, 1 project production row, 0 payment transactions, 0 appointments, 490 storage object metadata rows. This does not establish file-byte availability or source write fencing.

## Isolated regression
47 passing targeted tests across code-free password registration, real WebAuthn signatures, account/project isolation, contact pricing, video behavior, payment/refund/void ledger and release gating, gallery upload/download/link expiry, administrative sign-in gate/readiness diagnostic, provider-mocked retention and JPEG usage notices. Tests did not send emails, create real client records, move money, or delete files. Corrected stale asset version assertion and mocked the independently authenticated Studio state in the existing gallery integration fixture; added signed-out and paused-delivery UI coverage.

## Remaining live gates and order
1. Verify an authorized client login and physical-device passkey separately; use a dedicated synthetic account/fixture for real mutation tests. Do not claim contact receipt delivery until a deliberately authorized test reaches the inbox.
2. Complete isolated, non-production payment-fence rehearsal per PAYMENT-CUTOVER.md. Confirm all still-needed legacy production writes have Cloudflare equivalents and verify exact IDs/counts/fields and rollback before production fence/reconciliation. Do not set global-authoritative marker or route writes prematurely.
3. Verify native Backblaze upload/read/delete of a dedicated synthetic test object and scheduled retention heartbeat with matching database/bucket, then rehearse underpayment, full payment, refund, expiry and bytes. Keep real gallery publication closed until the prerequisites pass.
4. Recover media bytes separately; use the portfolio manifest and owner's verified backup if provider throttling prevents source access. Preserve legacy data and independent backups. Never publish private media or guessed portfolio images.
5. Finish Cloudflare-native booking/project, quote/invoice, dashboard, photo edit and owner workflows individually. Recheck live desktop/mobile and permission boundaries after each release. Gmail-dependent configuration and outbound email verification remain deferred at owner request.

No production flags, payment records, real inquiries, files or client records were changed in this checkpoint. Production checks are not synonymous with complete end-to-end verification.
