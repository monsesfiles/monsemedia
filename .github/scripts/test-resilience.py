import importlib.util
import pathlib
import tempfile
import unittest
from unittest.mock import patch
def load(name):
    spec=importlib.util.spec_from_file_location(name,pathlib.Path(__file__).with_name(name+'.py'))
    m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m);return m
backup=load('private-backup')
capacity=load('pages-capacity')
class ResilienceTest(unittest.TestCase):
    def test_thresholds(self):
        self.assertEqual([capacity.level(x,100) for x in (69,70,85,95,100,101)],['OK','WARNING','HIGH','CRITICAL','AT LIMIT','OVER LIMIT'])
    def test_reject_repo_path(self):
        with self.assertRaises(ValueError):backup.safe_destination(backup.ROOT)
    def test_failed_verification_leaves_no_backup_or_tmp(self):
        with tempfile.TemporaryDirectory() as d:
            p=pathlib.Path(d)
            def export(out):out.write_bytes(b'synthetic')
            def fake_run(args,**kw):pathlib.Path(args[3]).write_bytes(b'cipher')
            with patch.object(backup.subprocess,'run',fake_run),patch.object(backup,'verify',side_effect=RuntimeError('verification failed')):
                with self.assertRaises(RuntimeError):backup.backup(p,'monse-test',export)
            self.assertEqual(list(p.iterdir()),[])
    def test_success_retains_only_verified_cipher(self):
        with tempfile.TemporaryDirectory() as d:
            p=pathlib.Path(d)
            def export(out):out.write_bytes(b'synthetic')
            def fake_run(args,**kw):pathlib.Path(args[3]).write_bytes(b'cipher')
            with patch.object(backup.subprocess,'run',fake_run),patch.object(backup,'verify') as verified:
                target=backup.backup(p,'monse-test',export)
                verified.assert_called_once()
            self.assertEqual(list(p.iterdir()),[target]);self.assertEqual(target.read_bytes(),b'cipher')
if __name__=='__main__':unittest.main()
