"""Capture normal BAS-002 attempts. Run from the frozen checkout; write externally."""
import argparse, datetime, hashlib, json, os, pathlib, platform, subprocess, sys, time

SCRIPTS = ('typecheck','lint','test','docs:check','flowers:check','test:taxonomy','build')
BASE = '6c3604f3b660f96d1cb708fa9261b44c0e8a78d5'
ROOT = pathlib.Path.cwd()
def utc():
    return datetime.datetime.now(datetime.timezone.utc).isoformat(timespec='seconds')
def read(*cmd):
    return subprocess.check_output(cmd,text=True).strip()
def digest(path):
    return hashlib.file_digest(open(path,'rb'),'sha256').hexdigest()
def status():
    return read('git','status','--porcelain=v1','--untracked-files=all')
def record(path,obj):
    path.write_text(json.dumps(obj,indent=2)+'\n')

def main():
    parser=argparse.ArgumentParser()
    parser.add_argument('out',type=pathlib.Path)
    parser.add_argument('--only',nargs='+',choices=SCRIPTS,default=SCRIPTS)
    args=parser.parse_args()
    out=args.out.resolve(); logs=out/'logs'; logs.mkdir(parents=True,exist_ok=True)
    if ROOT in out.parents or out==ROOT: sys.exit('Archive outside the source checkout.')
    if (out/'matrix.json').exists(): sys.exit('Refusing to overwrite previous attempts.')
    sha=read('git','rev-parse','HEAD')
    if sha!=BASE or status(): sys.exit('Frozen clean checkout required.')
    pkg=json.loads(pathlib.Path('package.json').read_text())
    env={'revision':sha,'node':read('node','--version'),'pnpm':read('pnpm','--version'),'python':read('python','--version'),'typescriptWrapper':read('node','-p','require("typescript/package.json").version'),'typescriptParser':read('node','-p','require("typescript").version'),'platform':platform.platform(),'architecture':platform.machine(),'lockSHA256':digest('pnpm-lock.yaml'),'manifestSHA256':digest('package.json'),'sourceManifestSHA256':digest('data/taxonomy/source.json'),'before':status(),'NEXT_TELEMETRY_DISABLED':os.environ.get('NEXT_TELEMETRY_DISABLED'),'sourceDirectory':'<checkout>'}
    expected={'node':'v24.22.3','pnpm':'10.28.2','typescriptWrapper':'6.0.2','typescriptParser':'6.0.3'}
    if any(env[k]!=v for k,v in expected.items()): sys.exit('Toolchain differs from BAS-001.')
    record(out/'environment.json',env)
    matrix=[]
    for s in args.only:
        before=status(); cmd=['pnpm',s]; row={'command':cmd,'script':pkg['scripts'].get(s),'revision':sha,'environment':'environment.json','before':before,'startedUTC':utc()}
        if before or not row['script']:
            row.update(status='blocked',exit=None,note='source drift or script missing; not executed')
        else:
            start=time.monotonic(); logfile=logs/(s.replace(':','-')+'.txt')
            with logfile.open('wb') as fp:
                p=subprocess.Popen(cmd,stdout=subprocess.PIPE,stderr=subprocess.STDOUT)
                for line in p.stdout:
                    fp.write(line.replace(os.fsencode(ROOT),b'<checkout>'))
                p.stdout.close(); code=p.wait()
            disposition='pass' if code==0 else 'fail'
            if code and ('listen EPERM' in logfile.read_text(errors='replace') or 'Archive unavailable;' in logfile.read_text(errors='replace')): disposition='blocked'
            row.update(status=disposition,exit=code,log=str(logfile.relative_to(out)),logSHA256=digest(logfile),durationSeconds=round(time.monotonic()-start,3))
        row.update(endedUTC=utc(),after=status())
        if row['after']: row.update(status='blocked',note='Source drift after command; retained and ruled out following checks.')
        matrix.append(row);record(out/'matrix.json',matrix)
        print(s,row['status'],row.get('exit'),flush=True)
if __name__=='__main__': main()
