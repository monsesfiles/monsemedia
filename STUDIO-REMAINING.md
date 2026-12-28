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


## Owner-approved Studio roadmap — December 28, 2026 (CST)

Keep The Desk: existing branding, typography, subtle animations, full-month calendar, privacy and authentication. ACE retains her red identity. The following are requested future work, not a claim that they are live. Each implementation belongs in a separate draft/stacked review; resolve overlapping changes and verify authenticated desktop and phone previews before merging.

### Priority: Studio organization
- [ ] **Group the top bar.** Keep ACE, + New service and New gallery accessible. Move Refresh, Clients and Sign out into a compact account/utility menu. Never hide sign-out behind an inaccessible control; preserve all existing actions and keyboard/touch behavior. A unified + New was requested earlier; consider it only with a clear owner-approved service/gallery workflow.
- [ ] **Compact soundtrack controls.** Move the duplicate full-width music row into a small fixed player with persistent playback, accessible volume and pause, and safe-area spacing; turn the Soundtrack widget into a shortcut. Check phone overlap with the footer, ACE, dialogs and scrolling.
- [ ] **Consolidate navigation.** Sidebar is the canonical section order and labels. Keep usable mobile navigation when the sidebar collapses. The earlier action-desk draft replaces mandatory Folders with Needs you today; if quick folders remain, make them optional and consistent with the sidebar rather than duplicating the main nav. Confirm this reconciliation in preview.
- [ ] **Today strip on Overview.** Show nonzero open inquiries, booking changes, projects with recorded payments due, unread notifications and overdue tasks, using existing loaded ACE/Studio priority data. Link to the relevant review, without new fetches or automatic client messages. Distinguish missing data from zero and avoid a duplicate of Needs you today (summary counts above, record-level actions below).
- [ ] **Preferences panel.** Bring briefing period, greeting name, voice, auto-speak, appearance, volume and widget customization into one accessible Preferences entry. Existing settings, storage and consent remain authoritative; no forced resets. ACE's red branding stays separate.
- [ ] **Modularize admin.html last.** Review the large file after the functional/visual work. Split by section or lazy-load only after dependency and performance measurements, with separate regression review of initialization order, navigation/deep links, sign-in/out, data loading, dialogs and drag/drop. Not a styling-only edit; do not assume it improves speed without measuring.

### ACE: next workflow capabilities
- [ ] **Messages → jobs.** Owner attaches a client-message screenshot or pastes text. ACE extracts only explicitly stated date, time, location, service, project type and contact details; unknown/ambiguous values remain blank. Show a reviewable pending-inquiry draft using the existing import/booking flow and a separate reply draft. Never auto-send, confirm/reserve a date, create a duplicate client, invent a price, or bypass deposit/contract gates. Protect private details; clearly disclose external image/text provider before submission.
- [ ] **Plan your week.** Build editable suggested editing blocks around real confirmed shoots, saved private work shifts and class meeting times; request missing times/durations and owner editing estimates rather than assuming free time. Include travel/buffer time and flag unrealistic delivery dates if estimated hours exceed verified capacity. Keep full-month calendar. Draft blocks only until explicitly approved; public availability remains separate.
- [ ] **Shot lists and timelines.** Generate service-specific shot list and timeline using owner notes and session duration (clarify missing details); preview and add selected checklist items to the existing private planner with an explicit approval. Phone-friendly check-off, save/status feedback, no automatic appointments.
- [ ] **After-shoot production checklist.** Draft backup, culling, editing, export/QA, gallery preparation and delivery checklist tied to the project and recorded delivery deadline; show countdown, overdue and completed status. Reuse production stages and private tasks. Dedupe, require approval and never auto-release a gallery or alter its payment gate.
- [ ] **Catch loose ends.** Review open/unanswered inquiries, unsigned agreements, due payments, and galleries awaiting favorites where selection is actually requested. Distinguish unknown/unloaded data, open vs truly unanswered, and optional favorite selection. Provide copyable tailored follow-up drafts and direct review links; no email without the owner-approved existing workflow or bypass of opt-in.
- [ ] **Repurpose delivered work.** Only explicit promotional consent on the source gallery/project (including linked-project restrictions); fail closed on missing, pending, private, legacy, cancelled or revoked consent. Recheck permission before generating or exporting; draft captions and portfolio descriptions from approved gallery content only, avoid client-identifying details unless specifically permitted. Never publish automatically, expose private links, or use personal client photos as AI input without explicit review.
- [ ] **End-of-day debrief.** Show what was marked complete, what slipped, remaining overdue work and one actionable first step tomorrow. Use actual checklist/project/booking records. Until completion timestamps/history are tracked, label this as the current state of tasks dated today, not a historical record of when work happened.

### Related outstanding functionality and verification
- [ ] Transactionally link accepted booking to existing/new client, calendar appointment and draft invoice without duplicates; preserve confirmed-deposit and signing rules. Implement separately with tests and rollback.
- [ ] Unified + New and keyboard search (Cmd/Ctrl+K) for allowed client/gallery/class/page navigation; owner-only results, accessible mobile equivalent. Local ACE quick commands continue to work if an AI quota is exhausted.
- [ ] Owner preview: authenticated desktop and phone booking/payment/gallery paths, full-month work shift markers, existing drag/drop and dialog behavior, safe sign-out, provider switching, no private data leakage. Synthetic encrypted-vault upload/download/decrypt before using a real tax document. CSV column mapping, guest upload privacy review and real payment/email delivery remain separate follow-ups. The existing manual copy-payment-reminder feature should be reused rather than recreated.

### Current draft dependencies (not merged)
- PR #15 — ACE executive controls: local navigation, priority review, preliminary daily debrief, opt-in memory and sent-gallery owner preview; not a historic immutable gallery snapshot.
- PR #16 — Project Autopilot: read-only next session and seven-day planning, preparation/gear recommendations, deadlines and safe confirmation drafts. Does not yet schedule editing blocks or produce persisted shot lists.
- PR #17 — Studio Action Desk: Needs you today and full-month private work shifts. Pending migration review and authenticated preview; Today count strip above remains separate.
- PR #18 — optional Groq text provider. Code and synthetic API routing/auth/quota tests completed; actual connection needs an encrypted GROQ_API_KEY in Cloudflare Pages Preview (then Production after review), redeploy and test without real client data. Images, natural cloud voice and edit previews retain Cloudflare; local commands independent. No new paid billing or live merge.
- Other styling/creative drafts may edit shared admin.html or scripts. Preserve those changes, don't overwrite them; rebase or integrate reviewed commits and regression-test before production.

