# Monse Media: follow-up checklist (contracts paused)

## This update
- Invitation and verified-account requests: date windows, add-ons, notes, Pinterest, owner review; verified-account inspiration uploads. Requests cannot edit quotes, book dates, or alter signed materials.
- Payment deadline fields, verified net deposit enforcement for new confirmed appointments; existing confirmed appointments preserved. Deposit zero is explicit waiver.
- Owner booking/payment inbox with tentative and confirmed dates, outstanding balances, manually copied payment reminders, invoice/balance statement and owner-recorded receipt PDF exports.
- Owner encrypted document vault for uploads, browser-side AES-GCM encryption; unique safe passphrase required, no recovery or AI access. Before real W-2 uploads, verify a synthetic file can be uploaded, downloaded and decrypted from the actual deployed site.
- Business ledger net cash view; goal savings tracking, recurring care task metadata, calendar export; ACE reads private inbox counts.

## Follow-up
- Finish individual contract catalog only after the owner resumes contract discussion; no agreement templates/signing behavior changed in this update.
- Real account and invitation mobile end-to-end tests; image upload and private vault storage tests, gallery regression test, payments and cancellation.
- Owner must provide verified eligible payment recipient details through Studio (do not guess or store secrets here). Actual processor integrations or automated receipt checks require separate configured credentials/webhooks.
- Guest image uploads currently require verified linked account; private invitation supports text, date, add-on and Pinterest updates. Quote changes remain owner-approved manual changes.
- Automatic booking updates and configured deposit/balance deadline notices now use a private inbox and the existing SMTP worker. Client email is opt-in, rechecked before send, and only goes to verified linked accounts; guests can view updates on their invitation. Live SMTP delivery and authenticated mobile walkthrough still need verification. No actual clients were used in the rollback tests.
- Actual invoice issuance/numbering/tax requirements should be reviewed before use as official tax invoices. Payment receipts reflect only owner-verified ledger entries.
- ACE cloud voice and free quota depend on Cloudflare configuration/provider. No billing changes. Further language coverage and actual mobile tests are pending.
- Structured statement import still supports CSV; other statement formats and automated receipt extraction remain future work.
- Custom domain/DNS and full deployed site verification require live configuration access. Do not alter domain settings without verifying current records and ownership.

## Booking notification verification
- Live signed-out booking and invalid invitation reviewed; signed-out technical error replaced with a sign-in prompt.
- Rolled-back synthetic database tests passed: draft ownership isolation, inquiry and quote notices, cross-account denial, verified deposit gate, payment, date changes, cancellations and consent recheck. No real client records changed.
- New reminders run through the existing scheduled worker, with opt-in and paid-deadline suppression. Delivery can be unconfirmed after an ambiguous SMTP failure and is not automatically retried. No direct test email sent.

## Booking and payment regression verification — December 27, 2026 (CST)
- Confirmed the latest booking, deposit and notification migrations are applied to the live Supabase project.
- Tested actual RLS/RPC behavior using synthetic accounts and fixtures in rolled-back database subtransactions: customer and studio inquiry origins, tentative date requests, duplicate request protection, unpaid-deposit rejection, blocked manual booked-stage bypass, refunds reducing deposit credit, successful verified-deposit confirmation, owner-only payment recording, client-scoped ledger access, cross-account read/write rejection, and separate session/inquiry cancellation.
- Verified guest invitation read/write with valid token, invalid-token denial, expired-token denial, and default client notice email opt-out.
- Verified payment-gated gallery release at full verified payment, refund re-locking, voided refund exclusion, wrong-client project rejection, preservation of ungated galleries, and denial of direct client access to the privileged release check.
- Exercised 14 frontend payment-core assertions for exact cents, refunds/voids, remaining balance, paid/cancelled payment actions, validated official payment links and duplicate methods. No actual payment, email or client record was created or changed; all test fixtures were rolled back.
- Still pending: authenticated mobile/desktop browser walkthrough, real email delivery, configured recipient/QR verification without transferring money, and live gallery download/asset delivery. Database security advisor reports leaked-password protection disabled; review account configuration separately. Existing restricted contact-receipt table has RLS enabled without client policies (informational).
- No contract or styling changes made during this verification.

## Public quote usability audit
- Live contact and signed-out booking UI reviewed without submitting a request. Verified date request, location and inspiration link fields; the booking page now displays a friendly sign-in prompt.
- Fixed public wedding photography delivery discrepancy: 3–4 weeks included, two weeks +$200, general non-wedding choices preserved. Clarified optional private project preference and expedited editing/delivery in English and Spanish. No contract or payment record changed. Seven quote logic checks passed; live updated deployment and signed-in walkthrough still need verification.

## Payment experience update
- Client Space and private invitation now display a prioritized next amount due, full verified balance, deposit requirement/status, final deadline, credit, paid progress, and actual appointment status. A date request or deposit payment alone is not a reservation.
- Existing official payment links/QR codes and owner-recorded cash/check and external transactions are preserved. A display-only amount chooser lets clients copy a deposit, custom partial payment or full balance; it does not transmit money or mark payment verified. Paid and cancelled projects hide payment links; cancelled appointments prompt the client to contact Monse before further payment.
- Added explicit, default-off per-project permission for showing configured payment instructions on valid guest service invitations, also requiring client sharing. Existing invitation quotes and histories remain unchanged. Receipts and balance statements stay in verified linked Client Space. No real recipient configured, payment sent, or client records changed during verification.
- Passed synthetic frontend schedule/render checks and rolled-back live database tests covering default guest concealment, explicitly shared methods, actual appointment, client update denial, unsharing, invalid and expired tokens. Existing security advisory about leaked-password protection remains; authenticated live mobile/desktop, actual recipient/QR and receipt/download checks remain pending.
