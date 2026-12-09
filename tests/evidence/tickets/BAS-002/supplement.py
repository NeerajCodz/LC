"""Supplementary isolated offline checks, not pnpm script passes."""
from pathlib import Path
import hashlib,json,os,subprocess,time
from datetime import datetime,timezone
out=Path(__file__).resolve().parent
def utc():return datetime.now(timezone.utc).isoformat(timespec='seconds')
def status():return subprocess.check_output(['git','status','--porcelain','--untracked-files=all'],text=True).strip()
sha=subprocess.check_output(['git','rev-parse','HEAD'],text=True).strip()
if sha!='6c3604f3b660f96d1cb708fa9261b44c0e8a78d5' or status(): raise SystemExit('wrong source revision or source drift')
rows=[]
for name,cmd in [('unit','node --import tsx --test tests/*.test.ts'),('taxonomy','node --import tsx scripts/export-flower-catalog.ts && python scripts/flower_inventory.py --check')]:
    path=out/'logs'/('supplement-'+name+'.txt')
    if path.exists(): raise SystemExit('refusing to overwrite log')
    row={'command':cmd,'startedUTC':utc(),'revision':sha,'environment':'environment.json','before':status(),'log':str(path.relative_to(out))}
    start=time.monotonic()
    with path.open('wb') as f:
        p=subprocess.Popen(['bash','-c',cmd],stdout=subprocess.PIPE,stderr=subprocess.STDOUT)
        for line in p.stdout:f.write(line.replace(os.fsencode(Path.cwd()),b'<checkout>'))
        code=p.wait()
    row.update(exit=code,status='pass' if not code else 'fail',endedUTC=utc(),after=status(),durationSeconds=round(time.monotonic()-start,3),logSHA256=hashlib.file_digest(path.open('rb'),'sha256').hexdigest())
    rows.append(row);(out/'supplement.json').write_text(json.dumps(rows,indent=2)+'\n')
    print(name,code,flush=True)
