#!/usr/bin/env python3
"""Export explicitly selected DBs locally, encrypt and verify before retaining.
Requires authenticated Wrangler and/or libpq PGSERVICE, plus age in PATH.
Never run on CI or in an unencrypted working volume; never commit exports."""
import argparse, datetime as dt, hashlib, os, pathlib, re, secrets, shutil, subprocess, tempfile

ROOT=pathlib.Path(__file__).resolve().parents[2]
def sha(path):
    with open(path,'rb') as f:return hashlib.file_digest(f,'sha256').hexdigest()
def verify(cipher, expected):
    # Stream decrypted bytes through a hash. No additional plaintext file.
    with subprocess.Popen(['age','-d',str(cipher)],stdout=subprocess.PIPE) as p:
        actual=hashlib.file_digest(p.stdout,'sha256').hexdigest()
        if p.wait() or actual!=expected:raise RuntimeError('Backup decryption/hash verification failed')
def safe_destination(dest):
    dest=dest.expanduser().resolve()
    if dest==ROOT or ROOT in dest.parents:raise ValueError('Choose a destination outside the Git checkout.')
    if not dest.is_dir():raise ValueError('Destination must be an existing directory on your encrypted backup drive.')
    return dest
def backup(dest, name, export):
    stamp=dt.datetime.now(dt.timezone.utc).strftime('%Y%m%dT%H%M%SZ')
    target=dest/f'{name}-{stamp}-{secrets.token_hex(6)}.backup.age'
    if target.exists():raise FileExistsError(target)
    with tempfile.TemporaryDirectory(prefix='.monse-backup-',dir=dest) as tmp:
        plain=pathlib.Path(tmp)/'database.export'
        encrypted=pathlib.Path(tmp)/'database.age'
        print(f'Exporting {name}. Use a quiet maintenance window; D1 export can temporarily block queries.',flush=True)
        export(plain)
        if not plain.is_file() or not plain.stat().st_size:raise RuntimeError('Export returned no file.')
        digest=sha(plain)
        subprocess.run(['age','-p','-o',str(encrypted),str(plain)],check=True)
        verify(encrypted,digest)
        # Same filesystem atomic rename; collision-resistant unique name and
        # no pre-existing target. Compatible with external archive drives.
        if target.exists():raise FileExistsError(target)
        encrypted.rename(target)
        print(f'Encrypted and decrypted/hash-verified: {target.name}',flush=True)
    return target
def main():
    os.umask(0o077)
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('destination',type=pathlib.Path)
    p.add_argument('--d1',action='append',default=[],help='Explicit D1 database name; repeat for multiple.')
    p.add_argument('--legacy-public',action='store_true',help='Export legacy public application schema using PGSERVICE.')
    args=p.parse_args()
    if not args.d1 and not args.legacy_public:p.error('Select at least one database.')
    if not shutil.which('age'):p.error('Install age from its official release or trusted package manager first.')
    dest=safe_destination(args.destination)
    for name in dict.fromkeys(args.d1):
        if not re.fullmatch(r'monse-[a-z0-9-]{1,80}',name) or name in {'monse-studio-auth','monse-studio-gmail'}:
            p.error('Select a Monse data DB, not authentication sessions or Gmail credentials.')
    if args.d1 and not shutil.which('wrangler'):p.error('Install and authenticate the official Wrangler CLI first.')
    if args.legacy_public and (not shutil.which('pg_dump') or not os.environ.get('PGSERVICE')):
        p.error('Configure an authorized PGSERVICE connection and install pg_dump; never put passwords in command arguments.')
    for name in dict.fromkeys(args.d1):
        backup(dest,name,lambda out:subprocess.run(['wrangler','d1','export',name,'--remote','--output',str(out)],check=True,cwd=ROOT))
    if args.legacy_public:
        backup(dest,'monse-legacy-public',lambda out:subprocess.run(['pg_dump','--schema=public','--format=custom','--no-owner','--no-privileges','--file',str(out)],check=True))
if __name__=='__main__':main()
