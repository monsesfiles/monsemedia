"""Synthetic only; all API and SMTP boundaries mocked."""
import hashlib
from datetime import datetime, timedelta, timezone
from unittest import TestCase
from unittest.mock import Mock, patch

import send_reminders as worker

P = "11111111-1111-4111-8111-111111111111"
OTHER = "22222222-2222-4222-8222-222222222222"
G = "33333333-3333-4333-8333-333333333333"
RELATED = "44444444-4444-4444-8444-444444444444"
UNRELATED = "55555555-5555-4555-8555-555555555555"
NOW = datetime(2030, 4, 15, tzinfo=timezone.utc)


class Suppression(TestCase):
    def setUp(self):
        patcher = patch.multiple(worker, SUPPRESSED_PROJECTS=frozenset([P]), SUPPRESSED_GALLERIES=frozenset([G]), now=lambda: NOW)
        patcher.start()
        self.addCleanup(patcher.stop)

    def test_unset_legacy_default_and_exact_ids(self):
        self.assertEqual(worker.dispatch_scope(""), (frozenset(), frozenset()))
        self.assertEqual(worker.dispatch_scope('{"project_ids":["'+P+'"],"gallery_ids":["'+G+'"]}'), (frozenset([P]), frozenset([G])))
        for malformed in [" ", "true", "[]", '{"project_ids":null,"gallery_ids":[]}',
                          '{"project_ids":[],"project_ids":[],"gallery_ids":[]}',
                          '{"project_ids":["'+P+'","'+P+'"],"gallery_ids":[]}',
                          '{"project_ids":["client@example.invalid"],"gallery_ids":[]}']:
            with self.assertRaisesRegex(RuntimeError, "Invalid exact"):
                worker.dispatch_scope(malformed)

    def test_appointments_excluded_before_claim_and_checked_after_claim(self):
        apt = {"id": "a", "project_id": OTHER, "revision": "r", "status": "confirmed", "starts_at": worker.iso(NOW+timedelta(days=1)), "timezone": "UTC", "location": "Fixture"}
        send = Mock()
        claim = Mock(return_value=[{"id": "claimed"}])
        rows = Mock(side_effect=[[{**apt, "project_id": P}, apt], []])
        with patch.multiple(worker, rows=rows, one=Mock(return_value={**apt,"project_id":P}), eligible=Mock(return_value="fixture@invalid.test"), windows=lambda *args: [("day", NOW, NOW+timedelta(minutes=20))], request=claim, status=Mock(), send=send):
            self.assertEqual(worker.process(), (0, 1, 0))
            worker.status.assert_called_once_with("claimed", "cancelled")
        self.assertEqual(rows.call_args_list[0].kwargs["project_id"], "not.in.("+P+")")
        claim.assert_called_once()
        send.assert_not_called()

    def test_gallery_queue_suppresses_explicit_old_and_project_linked_items_only(self):
        send = Mock()
        token = "synthetic-capability"
        queue = [{"id": v, "gallery_id": v, "token": token} for v in (G,RELATED,UNRELATED)]
        fields = {"published": True,"client_id": "client", "title":"Fixture",
                  "token_hash":hashlib.sha256(token.encode()).hexdigest(),"invite_expires_at":worker.iso(NOW+timedelta(hours=1))}
        def one(table, **params):
            if table == "delivery_clients":
                return {"first_name": "Fixture","email":"fixture@invalid.test"}
            self.assertNotEqual(params["id"], "eq."+G)
            self.assertIn("payment_project_id", params["select"])
            return dict(fields,payment_project_id=P if params["id"]=="eq."+RELATED else OTHER)
        request=Mock(return_value=[{"id":"claimed"}])
        with patch.multiple(worker, rows=Mock(return_value=queue), one=one, request=request, send=send):
            worker.process_gallery_invitations()
        send.assert_called_once()
        self.assertEqual(send.call_args.args[0], "fixture@invalid.test")
        finals=[(c.args[1]["id"],c.args[3]["status"],c.args[3]["token"]) for c in request.call_args_list if len(c.args)>4 and c.args[4]=="return=minimal" and "id" in c.args[1]]
        self.assertEqual(finals, [("eq."+G,"cancelled",None),("eq."+RELATED,"cancelled",None),("eq."+UNRELATED,"sent",None)])

    def test_client_and_owner_notice_filter_and_fresh_project_verification(self):
        send = Mock()
        def rows(table, **params):
            self.assertEqual(params["project_id"],"not.in.("+P+")")
            audience = params["audience"].split(".")[-1]
            return [{"id": audience+":one","project_id":P,"audience":audience,"title":"Skipped"},
                    {"id": audience+":two","project_id":OTHER,"audience":audience,"title":"Moved after claim"}]
        def request(path, params=None, method="GET", data=None, prefer=None):
            if path.endswith("studio_notice_email_context"):
                return {"audience":data["p_id"].split(":")[0]}
            return [{"id":"claimed"}]
        with patch.multiple(worker, rows=rows, request=request, one=Mock(return_value={"project_id":P}), owner_notice_due=lambda *args:(True,False), notice_mark=Mock(), send=send):
            self.assertEqual(worker.process_studio_notifications(),0)
            self.assertEqual([c.args for c in worker.notice_mark.call_args_list],[("studio:two","skipped"),("client:two","skipped")])
        send.assert_not_called()

    def test_scheduler_entry_rejects_bad_scope_before_any_network_or_mail(self):
        api, smtp = Mock(), Mock()
        with patch.dict(worker.os.environ, {"MONSE_LEGACY_DISPATCH_SUPPRESSION": '{"project_ids":["not-an-id"],"gallery_ids":[]}'}, clear=True), patch.multiple(worker, request=api, send=smtp, KEY="sb_secret_synthetic", PASSWORD="fixture"):
            with self.assertRaisesRegex(RuntimeError, "Invalid exact legacy dispatch suppression configuration"):
                worker.main()
        api.assert_not_called()
        smtp.assert_not_called()

    def test_scheduler_gallery_only_mode_applies_scope_and_never_dispatches_matched_jobs(self):
        import json
        smtp = Mock(side_effect=AssertionError("A suppressed job reached mail"))
        queue = [{"id":gallery,"gallery_id":gallery,"token":"synthetic"} for gallery in (G, RELATED)]
        def gallery(table, **params):
            self.assertEqual(table, "delivery_galleries")
            self.assertEqual(params["id"], "eq."+RELATED)
            return {"payment_project_id":P}
        request=Mock(return_value=[{"id":"claim"}])
        ordinary, notices = Mock(), Mock()
        env={"MONSE_LEGACY_DISPATCH_SUPPRESSION":json.dumps({"project_ids":[P],"gallery_ids":[G]}),"GALLERY_ONLY":"true"}
        with patch.dict(worker.os.environ,env,clear=True), patch.multiple(worker, request=request, send=smtp, rows=Mock(return_value=queue), one=gallery, process=ordinary, process_studio_notifications=notices, KEY="sb_secret_synthetic", PASSWORD="fixture"):
            worker.main()
        smtp.assert_not_called()
        ordinary.assert_not_called()
        notices.assert_not_called()
        finals=[(call.args[1]["id"],call.args[3]["status"],call.args[3]["token"]) for call in request.call_args_list if len(call.args)>4 and call.args[4]=="return=minimal" and "id" in call.args[1]]
        self.assertEqual(finals,[("eq."+G,"cancelled",None),("eq."+RELATED,"cancelled",None)])
