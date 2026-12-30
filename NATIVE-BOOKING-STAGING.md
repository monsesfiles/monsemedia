# Native booking staging for gallery cutover

This branch prototypes owner-only session confirmation, rescheduling, and cancellation on the same verified D1 ledger used by private gallery delivery. It exposes no public route and does not change the site or alter live records. It only records scheduling; it does not collect or refund money.

The staging checks use the existing owner session, same-origin request validation, the client reconciliation and payment-cutover markers, and explicit ledger/booking flags. Payment reads and the appointment insert or update run in the same D1 batch as the production-stage change. Net non-voided payments must meet the recorded deposit (zero must be explicit). The existing appointment's revision prevents a stale request from replacing it. UTC and selected wall time must agree in the specified time zone. The schema invariant is one appointment per stable project ID, matching the legacy workflow.

Run the synthetic verification:

```sh
node --test .github/tests/studio-bookings.test.mjs
```

Before routing calls here:
- Complete native inquiry cancellation, reminder storage and dispatcher reconciliation (session cancellation already cancels staged pending reminders atomically), native manual paid-service creation and its separate guest invitation path, calendar and client reads, and reminders/booking change notices. Do not silently drop notices or dispatch test messages to clients.
- Reconcile imported appointments (including project ID, stable owner mapping, statuses, and revisions), and resolve duplicate or invalid rows without automatically picking a winner. Apply the unique project index only after reconciliation. Treat booking and payment cutover as a coordinated maintenance task with rollback and exact reconciliation.
- Re-run booking and gallery authorization against disposable Cloudflare databases with sample accounts. Check the actual expiry worker using a private test object and prove the booking, payment, contract, and service history survive. New gallery sending stays off until storage and payment release are verified and live booking flows are ready.
