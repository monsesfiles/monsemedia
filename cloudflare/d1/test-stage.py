import importlib.util
import pathlib
import sqlite3
import tempfile
import unittest
P=pathlib.Path(__file__).with_name("stage-deliveries.py")
spec=importlib.util.spec_from_file_location("stage",P)
m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
C='00000000-0000-4000-8000-000000000001'
G='00000000-0000-4000-8000-000000000002'
F='00000000-0000-4000-8000-000000000003'
def sample():
    return {'delivery_clients':[{'id':C,'email':'fake@example.invalid'}],
            'delivery_galleries':[{'id':G,'client_id':C,'title':'synthetic'}],
            'delivery_files':[{'id':F,'gallery_id':G,'path':G+'/'+F,'bytes':3}]}
class StageTest(unittest.TestCase):
    def test_stage_and_parity(self):
        rows=m.validate(sample())
        with tempfile.TemporaryDirectory() as folder:
            p=pathlib.Path(folder)/'private.sqlite'
            batch=m.stage(rows,p)
            with sqlite3.connect(p) as db:
                self.assertEqual(db.execute('select state from migration_batch where batch_id=?',(batch,)).fetchone(),('verified',))
                self.assertEqual(db.execute('select count(*) from delivery_files_shadow').fetchone(),(1,))
                self.assertEqual(db.execute('pragma foreign_key_check').fetchall(),[])
            with self.assertRaises(ValueError):m.stage(rows,p)
    def test_missing_parent(self):
        bad=sample();bad['delivery_clients']=[]
        with self.assertRaises(ValueError):m.validate(bad)
    def test_duplicate_paths(self):
        bad=sample();bad['delivery_files'].append(dict(bad['delivery_files'][0],id=C))
        with self.assertRaises(ValueError):m.validate(bad)
if __name__=='__main__':unittest.main()
