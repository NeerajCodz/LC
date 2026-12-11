"""Selected frozen Next trace identities; never a deployed-artifact or rights claim."""
import argparse
import hashlib
import json
from pathlib import Path
import re
import subprocess

SOURCE='6c3604f3b660f96d1cb708fa9261b44c0e8a78d5'
SELECTED=('.next/next-server.js.nft.json','.next/server/app/page.js.nft.json','.next/server/app/flower/[type]/page.js.nft.json')
NOTICE=re.compile(r'^(license|licence|notice|copying|copyright)([._-].*)?$',re.I)

def safe(root,path,allow_directory=False):
    root=root.resolve()
    try:
        p=path.resolve(strict=True)
        p.relative_to(root)
    except (ValueError,FileNotFoundError,RuntimeError) as e:
        raise ValueError('missing or escaping input') from e
    if not p.is_file() and not (allow_directory and p.is_dir()): raise ValueError('input is not a file')
    return p

def identity(root,path):
    p=safe(root,path)
    data=p.read_bytes()
    return {'path':p.relative_to(root.resolve()).as_posix(),'sha256':hashlib.sha256(data).hexdigest(),'bytes':len(data)}

def package(root,path):
    # Nearest physical metadata is an observation, not inferred attribution from filenames.
    for folder in ([path] if path.is_dir() else [])+list(path.parents):
        if folder==root: break
        candidate=folder/'package.json'
        if candidate.is_file():
            meta=json.loads(safe(root,candidate).read_text())
            if not isinstance(meta,dict): raise ValueError('invalid package metadata')
            result=identity(root,candidate)
            for key in ('name','version','license'):
                value=meta.get(key)
                result[key]=value if isinstance(value,str) and value else None
            result['metadata_status']='identified' if result['name'] and result['version'] else 'incomplete'
            result['notices']=[identity(root,p) for p in sorted(folder.iterdir()) if p.is_file() and NOTICE.fullmatch(p.name)]
            return result
    return None

def inspect_trace(root,manifest):
    root=root.resolve()
    manifest=safe(root,manifest)
    data=json.loads(manifest.read_text())
    if not isinstance(data,dict) or data.get('version')!=1 or not isinstance(data.get('files'),list):
        raise ValueError('unsupported trace schema')
    names=data['files']
    if any(not isinstance(s,str) or not s or Path(s).is_absolute() or '\\' in s for s in names):
        raise ValueError('invalid trace path')
    if len(set(names))!=len(names): raise ValueError('duplicate trace reference')
    rows=[]
    for name in sorted(names):
        p=safe(root,manifest.parent/name,allow_directory=True)
        row=identity(root,p) if p.is_file() else {'path':p.relative_to(root).as_posix()}
        row['kind']='file' if p.is_file() else 'directory-reference'
        row['trace_reference']=name
        row['package']=package(root,p) if 'node_modules' in p.relative_to(root).parts else None
        rows.append(row)
    return {'manifest':identity(root,manifest),'claim':'build-traced runtime dependency','files':rows,
            'notice_named_trace_files':[r['path'] for r in rows if NOTICE.fullmatch(Path(r['path']).name)]}

def compare(expected,actual):
    if expected!=actual: raise ValueError('receipt mismatch')

def capture(root):
    root=root.resolve()
    git=lambda *args:subprocess.check_output(['git','-C',str(root),*args],text=True).strip()
    if git('rev-parse','HEAD')!=SOURCE or git('status','--porcelain','--untracked-files=no'):
        raise ValueError('wrong or modified frozen source')
    traces=[inspect_trace(root,root/s) for s in SELECTED]
    packages={}
    files={}
    for trace in traces:
        refs=[]
        for row in trace.pop('files'):
            lexical=row.pop('trace_reference')
            info=row.pop('package')
            if info:
                packages[info['path']]=info
                row['nearest_package_metadata']=info['path']
            else: row['nearest_package_metadata']=None
            if row['path'] in files: compare(files[row['path']],row)
            files[row['path']]=row
            refs.append({'trace_reference':lexical,'resolved_path':row['path']})
        trace['references']=refs
        trace['reference_count']=len(refs)
    return {'source':SOURCE,'claim':'build-traced runtime dependency',
            'scope':'three selected .nft.json manifests, not standalone/deployment output or complete dependency attribution',
            'inputs':[identity(root,root/p) for p in ('package.json','pnpm-lock.yaml')],
            'all_emitted_trace_manifests':[identity(root,p) for p in sorted((root/'.next').rglob('*.nft.json'))],
            'standalone_present':(root/'.next/standalone').exists(),
            'traces':traces,'files':dict(sorted(files.items())),'nearest_package_metadata':dict(sorted(packages.items()))}

if __name__=='__main__':
    ap=argparse.ArgumentParser()
    ap.add_argument('--repo',required=True,type=Path)
    ap.add_argument('--expected',type=Path)
    args=ap.parse_args()
    result=capture(args.repo)
    if args.expected: compare(json.loads(args.expected.read_text()),result)
    print(json.dumps(result,indent=2,sort_keys=True))
