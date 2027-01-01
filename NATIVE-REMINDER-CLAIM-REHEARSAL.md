# Cloudflare appointment reminders: claim rehearsal, no sending

This branch adds only a private D1 claim helper and migration. No HTTP route, scheduler, provider client, production flag, or legacy workflow changes. Run the two test suites together:

    node --test .github/tests/booking-reminder-claims.test.mjs .github/tests/studio-bookings.test.mjs

The write atomically checks eligibility and claims one appointment revision and reminder kind. Only a fresh claim may proceed; the eventual caller must recheck current eligibility immediately before handoff, never resume an existing claim, and treat any uncertain provider result as terminal. A crash that leaves a claim open blocks automatic replay. The manual reconciliation path is not implemented here. Restrict future scheduling to one caller per fresh claim.

Before production:
1. Add a **separate appointment-only** legacy stop mechanism; do not rerun or change the live on-push workflow as a diagnostic. A failed Supabase call currently blocks the old job but is not a fence: it could resume.
2. Pause and drain the legacy appointment path. Reconcile appointment IDs/revisions, confirmed client ownership, literal consent, and sent/in-flight/uncertain history against the native ledger after the freeze. Prove targeted containment so gallery and other unrelated notification handling are not accidentally moved.
3. Keep the native flag off. Verify a real sender in isolation with a single, specifically approved owner test and no customer dispatch; build and rehearse cron, bounded candidate selection and claim lifecycle against disposable D1. Rehearse failure after provider acceptance and deliberate no-replay.
4. After authorization and verification, record the legacy-drained time and reconciliation digest and choose a future boundary. The helper deliberately rejects claims whose reminder window opened on or before the boundary; account for any omitted reminders before activation. Do not use the synthetic test gate in production.
