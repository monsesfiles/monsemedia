"""No-send coverage for the appointment-only legacy pause."""
import unittest
from unittest.mock import patch
import send_reminders as worker


class AppointmentPauseTests(unittest.TestCase):
    def run_fixture(self, env, expected):
        with (patch.dict(worker.os.environ, env, clear=True),
              patch.object(worker, "KEY", "sb_secret_fixture"),
              patch.object(worker, "PASSWORD", "fixture"),
              patch.object(worker, "process_gallery_invitations") as gallery,
              patch.object(worker, "process_studio_notifications", return_value=0) as notices,
              patch.object(worker, "request") as request,
              patch.object(worker, "process", return_value=(0, 0, 0)) as appointments,
              patch.object(worker, "rows") as rows,
              patch.object(worker, "send") as send):
            worker.main()
            actual = tuple(x.call_count for x in (gallery, notices, request, appointments, rows, send))
            self.assertEqual(actual, expected)

    def test_pause_skips_appointment_read_and_write_paths_only(self):
        self.run_fixture({"MONSE_PAUSE_LEGACY_APPOINTMENT_REMINDERS":"true"}, (1, 1, 0, 0, 0, 0))

    def test_existing_modes_remain_separate(self):
        gate = {"MONSE_PAUSE_LEGACY_APPOINTMENT_REMINDERS":"true"}
        self.run_fixture({**gate, "GALLERY_ONLY":"true"}, (1, 0, 0, 0, 0, 0))
        self.run_fixture({**gate, "TEST_ONLY":"true"}, (0, 0, 0, 0, 1, 1))

    def test_unset_preserves_legacy_behavior_in_isolated_run(self):
        self.run_fixture({}, (1, 1, 1, 1, 0, 0))
