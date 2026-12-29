#!/usr/bin/env python3
"""Read-only preflight for the tracked site. Conservative count includes source files."""
import pathlib, subprocess, sys
FILE_LIMIT=25*1024*1024
COUNT_LIMIT=20_000

def level(value,limit):
    if value>limit:return 'OVER LIMIT'
    if value==limit:return 'AT LIMIT'
    if value*100>=95*limit:return 'CRITICAL'
    if value*100>=85*limit:return 'HIGH'
    if value*100>=70*limit:return 'WARNING'
    return 'OK'

def main():
    root=pathlib.Path(subprocess.check_output(['git','rev-parse','--show-toplevel'],text=True).strip())
    paths=subprocess.check_output(['git','-C',str(root),'ls-files','-z']).split(b'\0')
    files=[root / p.decode('utf-8','surrogateescape') for p in paths if p]
    state=level(len(files),COUNT_LIMIT)
    print(f'Pages tracked-file count: {len(files):,}/{COUNT_LIMIT:,} — {state}')
    failed=len(files)>COUNT_LIMIT
    for path in files:
        if not path.is_file():continue
        size=path.stat().st_size
        severity=level(size,FILE_LIMIT)
        if severity!='OK':print(f'{severity}: {path.relative_to(root)} — {size/1024**2:.2f}/25 MiB')
        if size>FILE_LIMIT:failed=True
        if path.name.endswith(('.sql.age','.dump.age','.backup.age','.sql.partial','.dump.partial')):
            print('ERROR: database backup artifacts must never be committed.');failed=True
    print('Only repository files were measured; provider operations and account usage are not measured.')
    return int(failed)
if __name__=='__main__':sys.exit(main())
