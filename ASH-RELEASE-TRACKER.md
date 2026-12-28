# Monse Media: Ash and Studio release tracker

This tracks the client assistant's 100 proposed topics and the [Studio master checklist](STUDIO-REMAINING.md). General answers, interactive tools, production data access, and live verification are different milestones.

## Client Ash

- The five main shortcuts guide the client to their existing booking, payment, gallery, photo-edit and contact screens. They never move a booking, pay, or unlock files.
- All 100 topics have browseable English and Spanish guidance and a local phrase matcher. These answers do not invent or read project-specific records.
- Interactive in this batch: check off and download a shoot-prep list, download a calendar file from manually entered confirmed Central Time session details, and choose device-specific ZIP help. The calendar file doesn't confirm or change a booking.
- An unanswered question is offered to the client for review and sending through the existing contact form. Ash does not send the question automatically.
- Legacy invited clients keep their original access link during in-page navigation.
- Still distinct work: automatically fill verified appointment and authorized project fields, improve download diagnostics, and build the remaining interactive helpers (shareable notes, countdown, private creative draft, feedback and new inquiry). Read current authorized records only when the user asks, and never copy private project data into public links.
- Live checks still needed with owner-controlled test accounts: signed-in dashboard, invited guest, actual delivery and contact inbox. Never send real payments or inquiries as part of a smoke test.

## Studio

- In this batch: savings timelines and 3/6/12-month scenarios, private net-worth history, local questions about those figures, and Creative Prep for editable shot lists, a tentative timeline, a check-off list, video notes and a draft call-sheet download.
- The finance additions use the existing private plan save. Creative Prep is local and temporary; private board attachments, persistent approval-ready project drafts, and live calendar/weather linkage remain independent.
- Next owner work: academic grades/deadlines; Studio action desk and capacity planning; stronger imports/credit tracking; guarded intake-to-booking conversion; and separately verified client lifecycle and creative delivery work. Existing draft PR chains are not completed features.
- Keep contracts and the cinematic homepage intro paused. Preserve current signing and gallery behavior.
- Apple Music and personal/school Gmail are owner-only integrations. No credentials are stored in site source. Each requires its own provider setup, owner consent and live verification; neither should ever be enabled in Client Space.

## Owner integrations and reminders

- The academic workspace now supports course-linked School deadlines, a local grade-recovery what-if, and calendar export with optional day-before reminders. It does not automatically send messages, add events to external calendars, or change class records. The Today strip surfaces nonzero, already-loaded Studio priorities.
- Gmail setup is documented in [STUDIO-GMAIL-SETUP.md](STUDIO-GMAIL-SETUP.md). Studio triages a limited unread sample using sender/subject and Gmail labels, and prepares copy-ready drafts. Optional archive removes only Inbox from messages individually reviewed and confirmed; no sends or permanent deletion. Google setup, Pages setup and separate account consent are required. The school may restrict third-party apps.
- Apple Music setup is documented in [STUDIO-APPLE-MUSIC.md](STUDIO-APPLE-MUSIC.md). It controls only the official Apple player in this Studio tab. It is off until developer configuration and owner authorization, and does not replace the native Music app.
- Customer questions still use the existing client-reviewed Formspree contact flow and Studio record mirroring. An Ash-specific live delivery has not been tested. The Studio reminder worker supports existing bookings/payments notices and an optional hourly setting for a once-per-Central-day digest to its configured owner inbox. A new digest setting has not been activated. Private student and inbox contents are not included.

## No-new-access batch

- Ash also appears after an invitation is verified on the service page and after gallery authorization succeeds. In-page guidance preserves the original link; changing to a different service invite clears old content before checking access again.
- Dashboard gallery rendering ignores work from a prior signed-in session. Synthetic browser checks exercised portfolio category slots, paging and favorite-download behavior; no live client records or submissions used.
- Client toolbox adds local print crop and resolution guidance, USB capacity estimates, a location comparison, a generic prep-note download, a draft relative event timeline and a blank creative brief.
- Studio adds private manual credit history and editable debt/credit actions, weekly capacity and work-shift estimates, and temporary moving and vehicle comparisons. No public availability, bookings, balances or externally held records are changed.
- The user's computer, inboxes and provider accounts are not needed for these changes. Live authenticated end-to-end checks and provider setup are still separate.

## Booking recovery and Creative Desk

- Booking Draft keeps entered text and attachment references on a recoverable discard failure; discard, save and submit no longer compete for the same draft. The page clears private fields and pauses pending draft work at sign-out. Tests used synthetic records, with no real inquiry creation.
- Creative Desk offers session-only ideas, editable weekly content drafts and explicit local backup/import, which is not an encrypted archive. Nothing is scheduled or published externally.
- Project profitability offers quote-minus-direct-cost and effective hourly estimates using only owner-entered information; it neither verifies revenue nor posts ledger records.

- Ash can look up already-loaded Studio project, inquiry, gallery and session summaries in English or Spanish. Explicit private lookups, including misses, stay in Studio and do not enter the cloud conversation history. Calendar, project, gallery and settings routes use existing Studio navigation.

## Project toolkit

- The selected Studio project now has a private mobile shot list with explicit save and check-off. It uses the existing owner-only workspace and saves just that project's list, not unrelated unsaved edits. Project deletion does not automatically discard its saved shot list.
- Location Archive saves searchable private scouting notes, permits/access as owner observations, and optional reference images encrypted through the existing Vault. The owner supplies the Vault passphrase; no public source or public photo link is created. Notes and the opaque photo references are included when the owner saves the workspace.
- Clients can select print sizes and quantities for specific images in an already-authorized gallery. They review and submit a single contact message themselves. It is not an order, payment, or quote, and carries no private invite or media URL. Studio Gallery history can match a guest-gallery reference, and the open gallery can locate an exact photo reference.
- Ash's calendar export can fill timing from a confirmed session the client explicitly selects in their existing Dashboard. No appointment is queried separately or changed, and missing durations stay blank. Manual entry remains.
- Studio inquiry and follow-up tools prepare editable drafts with owner-entered facts and quote line items. They never send messages or convert inquiries to bookings. An accepted booking's linked transactional project/calendar/invoice workflow remains separate.
- The ledger accepts local CSV or TSV with editable column mapping, slash-date format, and signed amounts or separate debit/credit fields. It still needs individual review and confirmation, and neither scans receipt images nor uploads the original file.
- The timed-caption editor validates and exports user-supplied plain-text cues as SRT or WebVTT. It does not transcribe recordings. Durable project editing/delivery milestones and audio transcription remain to do.
- Live signed-in persistence, Vault access, gallery contact delivery, and client lifecycle tests were not performed against production. Gmail, Apple Music and the owner email digest remain disabled; the homepage intro and contract expansion remain paused.

## Private editing and delivery milestones

- Each selected project can save internal deadlines and completion for backup, selection, edits, export review and delivery. Dates are studio calendar days, with overdue and due-today indicators.
- Saves reuse the existing private owner workspace and update only the selected project's milestones; unrelated workspace drafts are not saved. A stale write is rejected rather than overwriting another session.
- Completion does not change client-visible stages, publish a gallery, change a promised delivery date, or email anyone. No new sign-in, schema, or provider setup.
