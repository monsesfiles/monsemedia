"""Synthetic owner digest checks. Does not open SMTP or Supabase."""
import unittest
from datetime import datetime, timezone
from unittest.mock import Mock, patch

import send_reminders as worker

UTC = timezone.utc
ENV = "MONSE_STUDIO_DIGEST_HOUR_CT"

class OwnerDigestTests(unittest.TestCase):
    def test_window_uses_central_time_and_first_midnight_on_dst_day(self):
        # Chicago switches from CST to CDT on March 8, 2026.
        current = datetime(2026, 3, 8, 13, 32, tzinfo=UTC)
        self.assertEqual(worker.owner_notice_window(current, "08"), datetime(2026, 3, 8, 6, tzinfo=UTC))
        self.assertIsNone(worker.owner_notice_window(current, "07"))

    def test_unset_keeps_existing_owner_notification_schedule(self):
        with patch.dict(worker.os.environ, {ENV: ""}), patch.object(worker, "one") as read:
            self.assertEqual(worker.owner_notice_due(datetime(2026, 7, 1, 12, tzinfo=UTC)), (True, False))
            read.assert_not_called()

    def test_daily_gate_skips_if_an_attempt_already_exists(self):
        current = datetime(2026, 7, 1, 13, 43, tzinfo=UTC)
        with patch.dict(worker.os.environ, {ENV: "08"}), patch.object(worker, "one", side_effect=[None, {"id": "synthetic"}]) as read:
            self.assertEqual(worker.owner_notice_due(current), (True, True))
            self.assertEqual(worker.owner_notice_due(current), (False, True))
            self.assertEqual(read.call_args.kwargs["audience"], "eq.studio")
            self.assertIn("unknown", read.call_args.kwargs["email_state"])
            self.assertIn("05:00:00+00:00", read.call_args.kwargs["claimed_at"])

    def test_invalid_hour_fails_closed_without_query(self):
        with patch.dict(worker.os.environ, {ENV: "25"}), patch.object(worker, "one") as read:
            self.assertEqual(worker.owner_notice_due(datetime(2026, 7, 1, 13, tzinfo=UTC)), (False, True))
            read.assert_not_called()

    def test_deferring_owner_digest_does_not_defer_client_notifications(self):
        get_rows = Mock(return_value=[])
        with patch.object(worker, "owner_notice_due", return_value=(False, True)), patch.object(worker, "request"), patch.object(worker, "rows", get_rows), patch.object(worker, "send") as send:
            self.assertEqual(worker.process_studio_notifications(), 0)
            self.assertEqual(get_rows.call_args.kwargs["audience"], "eq.client")
            self.assertEqual(get_rows.call_count, 1)
            send.assert_not_called()

if __name__ == "__main__":
    unittest.main()
