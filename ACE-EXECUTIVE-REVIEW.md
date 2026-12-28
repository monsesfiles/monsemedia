# ACE executive controls and sent-gallery review
Draft feature branch; no live merge. Existing ACE cloud chat, local commands, voice, briefing, CSS, client edge-function authorization, and payment-release rules are unchanged.
## Changes
- Owner-only private memory, explicitly save or forget notes, never inserted into cloud AI history. Do not enter credentials or sensitive client details. Typed memory commands are preferred to browser speech recognition, which can use the device's online service.
- Local navigation, title-based gallery lookup, priority queue with direct links and no zero counts, current-state daily checklist review. English and Spanish command phrases are supported for common actions; new responses/labels are English.
- Studio Gallery history filter includes confirmed email sent, currently published, or previously accessed; these signals do not prove every manually copied invitation was sent. View as client opens the same existing client gallery UI using authenticated admin read policies (no guest token), with disabled client-changing/download controls and no activity tracking. The current saved state is shown, not a preserved historic snapshot; deleted galleries cannot be recovered.
- Supabase owner-memory migration is new and must be applied after review, before memory save/recall works in preview/production. No new client permissions. Existing storage policies and guest endpoint untouched.
## Verification
- Node syntax and synthetic integration tests: command parsing, confirmed memory save, owner verification, priority count, gallery lookup and preview response, rejected unauthorized or write requests, sign-out. HTML IDs checked for duplicates.
- Supabase migration DDL was exercised in a rollback-only transaction. Synthetic role tests used a shadow schema and identical policies (except the real auth-user FK): owner read/write/delete, second admin isolation, non-admin rejection, anonymous rejection, forged owner assignment denied; all rolled back.
## Gate before merge
- Resolve any overlap with other open draft PRs (notably shared admin.html, delivery.js, private-gallery.html); preserve changes from both. Apply migration in approved environment.
- Desktop and phone: sign in owner, test quick actions, English/Spanish typed and dictated requests, cloud quota exhausted, memory save/recall/forget with two sessions, closing or signing out during request, ordinary ACE chat still works.
- Confirm priority panel expands and updates existing task/finance/booking records without misleading missing totals.
- Archive all/sent and search by client/date/title, currently published, revoked, expired and unpublished (previously sent) gallery; preview cover/date/favorites, 25-photo window, slideshow, carousel, signed URL refresh. Confirm zero change in views/downloads, no favorite/edit writes or link creation. Confirm regular guest/client gallery remains unchanged and payment-locked guests still blocked. Verify signed-out/non-owner preview denied. Test storage permission and session expiry in an authenticated preview.
- No live authenticated/browser device test has been completed in this draft.
