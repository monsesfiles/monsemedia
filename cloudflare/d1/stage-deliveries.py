#!/usr/bin/env python3
"""Validate an offline, private Supabase metadata export. No network, no live writes.
Default dry run: counts only. --sqlite writes a new private local staging file.
Never commit source exports, staging databases, SQL dumps or verification logs.
"""
import argparse
import hashlib
import json
import os
import pathlib
import sqlite3
import uuid
from datetime import datetime, timezone

TABLES = ('delivery_clients', 'delivery_galleries', 'delivery_files')

def canonical(row):
    return json.dumps(row, sort_keys=True, ensure_ascii=False, separators=(',', ':'),
                      allow_nan=False)

def sha(value):
    return hashlib.sha256(value.encode('utf8')).hexdigest()

def validate(source):
    if not isinstance(source, dict) or set(source) != set(TABLES):
        raise ValueError('Expected exactly three direct-delivery table arrays.')
    rows = {}
    for table in TABLES:
        if not isinstance(source[table], list):
            raise ValueError('Invalid table array: ' + table)
        result = {}
        for row in source[table]:
            if not isinstance(row, dict):
                raise ValueError('Invalid row: ' + table)
            try:
                ident = str(uuid.UUID(row['id']))
                if row['id'] != ident or ident in result:
                    raise ValueError()
            except (ValueError, TypeError, KeyError, AttributeError):
                raise ValueError('Invalid or duplicate ID: ' + table) from None
            result[ident] = row
        rows[table] = result
    for row in rows['delivery_galleries'].values():
        if row.get('client_id') not in rows['delivery_clients']:
            raise ValueError('Gallery client reference missing.')
    paths = set()
    for row in rows['delivery_files'].values():
        parent = row.get('gallery_id')
        path = row.get('path')
        if parent not in rows['delivery_galleries']:
            raise ValueError('File gallery reference missing.')
        if not isinstance(path, str) or not path.startswith(parent + '/') or path in paths:
            raise ValueError('Invalid or duplicate file path.')
        paths.add(path)
    return rows

def table_digest(rows):
    return sha(canonical([[ident, sha(canonical(row))] for ident, row in sorted(rows.items())]))

def stage(rows, target):
    # Exclusive create avoids replacing or accidentally mixing a previous snapshot.
    if target.exists() or target.is_symlink():
        raise ValueError('Staging destination already exists.')
    fd = os.open(target, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
    os.close(fd)
    batch = str(uuid.uuid4())
    try:
        with sqlite3.connect(target) as db:
            db.executescript(pathlib.Path(__file__).with_name('001-shadow-schema.sql').read_text())
            manifest = {t: {'count': len(rows[t]), 'sha256': table_digest(rows[t])} for t in TABLES}
            db.execute('INSERT INTO migration_batch VALUES (?,?,?,?,?)',
                       (batch, datetime.now(timezone.utc).isoformat(), 'supabase', 'staged', sha(canonical(manifest))))
            for table in TABLES:
                db.execute('INSERT INTO migration_manifest VALUES (?,?,?,?)',
                           (batch,table,manifest[table]['count'],manifest[table]['sha256']))
                relation = {'delivery_galleries':'client_id','delivery_files':'gallery_id'}.get(table)
                for ident, row in rows[table].items():
                    serialized = canonical(row)
                    values = (batch,ident) + ((row[relation],) if relation else ()) + (serialized,sha(serialized))
                    db.execute('INSERT INTO '+table+'_shadow VALUES ('+','.join('?' for _ in values)+')',values)
                stored = db.execute('SELECT id,record_json,sha256 FROM '+table+'_shadow WHERE batch_id=? ORDER BY id',(batch,)).fetchall()
                if any(sha(r[1]) != r[2] for r in stored) or len(stored) != manifest[table]['count'] or sha(canonical([[r[0],r[2]] for r in stored])) != manifest[table]['sha256']:
                    raise ValueError('Staging parity check failed: '+table)
            if db.execute('PRAGMA foreign_key_check').fetchone():
                raise ValueError('Staging relationship check failed.')
            db.execute("UPDATE migration_batch SET state='verified' WHERE batch_id=?",(batch,))
        return batch
    except BaseException:
        target.unlink(missing_ok=True)
        raise

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('export',type=pathlib.Path,help='Private local JSON export')
    parser.add_argument('--sqlite',type=pathlib.Path,help='Write new private local SQLite file; default validates only')
    args=parser.parse_args()
    try:
        rows=validate(json.loads(args.export.read_text()))
        for name in TABLES:
            print(name+': '+str(len(rows[name]))+' records validated')
        if args.sqlite:
            stage(rows,args.sqlite)
            print('Local staging import, relationship and hash verification passed.')
        else:
            print('Dry run complete. Nothing written.')
    except (ValueError, OSError, sqlite3.Error) as error:
        # Do not print row data, SQL values, or personal information.
        print('Validation/staging failed: '+type(error).__name__)
        return 1
    return 0

if __name__=='__main__':
    raise SystemExit(main())
