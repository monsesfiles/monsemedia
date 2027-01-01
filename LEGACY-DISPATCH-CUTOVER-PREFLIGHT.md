# Exact legacy dispatch suppression (staging only)

Do not merge or dispatch the workflow against live records merely to test this code. Synthetic tests replace every API/SMTP boundary.

At a separately authorized handoff, build a private exact-ID list from reconciled stable source IDs. Never use a name, phone number, email address or approximate project match. The workflow can consume an encrypted `MONSE_LEGACY_DISPATCH_SUPPRESSION` JSON object with exactly `project_ids` and `gallery_ids` arrays of unique lowercase UUIDs. Each list is limited to 75 identifiers. This setting is **unset** by default, and unset preserves existing legacy behavior; malformed supplied values abort without sending. No application process writes this setting.

- Project scope excludes only the named legacy projects' appointment reminders and Studio/client notice emails. The worker rechecks the project before using a claimed reminder or building a digest. Existing records and existing delivery history stay in place.
- For legacy gallery invitations, include each exact reconciled gallery ID even when it already has a payment project. The worker also checks a gallery's stable `payment_project_id` when a project scope is configured. Old galleries without that field filled cannot be inferred; identify/reset mapping in separate controlled preflight, never by email. Matched queued invitations are cancelled and their queued plaintext tokens cleared through the existing no-send finalization path, not sent or returned.
- Quiesce and account for older in-flight worker runs and fast-dispatch workflow starts before relying on a new scope. Preserve any uncertain prior delivery disposition as uncertain; never replay it natively by assumption. Confirm the exact scopes at the actual scheduler before enabling native sends. This patch does not itself stop legacy writes or active old runs, deploy scheduler configuration, turn on a native mail transport, or authorize a real dispatch.

The current default-branch workflow no longer sends on code pushes and has its appointment path paused. This integration preserves both guards. The scheduled and manual gallery paths and Studio notices are still separate; keep this preflight on the isolated branch until a separate deployment review and maintenance window are approved.

## Evidence needed before enabling production

- [ ] Reconcile the stable source and destination IDs offline for the exact cutover scope. Keep all payment history and signed project data. Prepare a separate list of galleries with unknown associations. No guessed mappings.
- [ ] In isolated fixtures, match project and gallery IDs through the actual scheduler entry. Confirm matched invitations do not reach SMTP, unrelated jobs retain their usual routing, malformed scopes stop before API/SMTP access, and staged reminders are still no-send.
- [ ] In a restricted nonproduction Backblaze bucket, verify the upload, exact authorized download, unauthorized/underpaid denial, access expiry and scheduled deletion with confirmed byte/accounting proof. Do not send email or use client originals.
- [ ] Approve the exact production release sequence and rollback. Drain already-started legacy invocations and reconcile uncertain sends; preserve their state. Verify suppression at the actual scheduler before setting delivery authority. Do not make parallel writes authoritative or transfer a queued invitation into the new mail path blindly.
- [ ] After the payment cutoff and reconciliation, independently confirm verified client/project link and full payment for the intended delivery. Do not send a genuine gallery merely to verify cutover.
