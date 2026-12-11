"""Inspect a completed frozen build's static-font boundary, not a deployment."""
import argparse, hashlib, json, pathlib, re, subprocess
BASE='6c3604f3b660f96d1cb708fa9261b44c0e8a78d5'
def sha(data): return hashlib.sha256(data).hexdigest()
def git(root,*args): return subprocess.check_output(['git','-C',str(root),*args]).decode().strip()
def inventory(root,edges,notices):
 root=root.resolve(); files={}
 for f in sorted(root.rglob('*')):
  if f.is_symlink(): raise ValueError('symlink in build boundary')
  if f.is_file(): files[f.relative_to(root).as_posix()]={'sha256':sha(f.read_bytes()),'bytes':f.stat().st_size}
 if not files: raise ValueError('empty static boundary')
 fonts=[]
 for p,info in files.items():
  if pathlib.Path(p).suffix not in ('.woff','.woff2','.ttf','.otf'): continue
  matches=[{'package':e['package'],'css':e['css'],'file':i['path']} for e in edges for i in e['files'] if i['sha256']==info['sha256']]
  fonts.append({'path':p,**info,'input_matches':matches})
 refs=[]
 for p in files:
  if not p.endswith('.css'): continue
  for url in re.findall(r'url\(\s*[\"\']?([^\s\"\')]+)',(root/p).read_text()):
   if not re.search(r'\.(woff2?|ttf|otf)(?:[?#].*)?$',url): continue
   clean=url.split('?')[0].split('#')[0]
   if clean.startswith('/_next/static/'): dest=root/clean[len('/_next/static/'):]
   elif ':' in clean or clean.startswith('/'): raise ValueError('unsupported font URL')
   else: dest=(root/p).parent/clean
   dest=dest.resolve()
   if not dest.is_relative_to(root) or not dest.is_file(): raise ValueError('missing or escaping font URL')
   refs.append({'css':p,'url':url,'resolved':dest.relative_to(root).as_posix(),'sha256':sha(dest.read_bytes())})
 return {'boundary':'.next/static (not server/public/deployment)', 'files':files,'fonts':fonts,'unique_font_hashes':len({f['sha256'] for f in fonts}),'css_font_references':refs,'notices':[dict(n,exact_file_matches=[p for p,v in files.items() if v['sha256']==n['sha256']]) for n in notices], 'notice_named_candidates':[p for p in files if re.fullmatch(r'(license|licence|notice|copying|ofl)(\..*)?',pathlib.Path(p).name,re.I)]}
def capture(root,identifiers,exit_file,log):
 raw=identifiers.read_bytes(); d=json.loads(raw)
 if d['baseline']!=BASE or git(root,'rev-parse','HEAD')!=BASE: raise ValueError('wrong frozen source')
 if git(root,'status','--porcelain','--untracked-files=no'): raise ValueError('tracked source modified')
 if exit_file.read_text().strip()!='0': raise ValueError('build failed')
 text=log.read_text()
 if 'Generating static pages' not in text or 'Finalizing page optimization' not in text: raise ValueError('incomplete build log')
 for f in d['files']:
  if sha((root/f['path']).read_bytes())!=f['sha256']: raise ValueError('source digest mismatch')
 for e in d['font_edges']:
  p=root/'node_modules'/e['package']
  if sha((p/e['css']).read_bytes())!=e['sha256']: raise ValueError('CSS input mismatch')
  for f in e['files']:
   if sha((p/f['path']).read_bytes())!=f['sha256']: raise ValueError('font input mismatch')
 notices=[]
 for p in d['packages']:
  if not p['name'].startswith('@fontsource/'): continue
  package=root/'node_modules'/p['name']
  if sha((package/'package.json').read_bytes())!=p['manifest_sha256']: raise ValueError('package manifest mismatch')
  for n in p['notice_files']:
   if sha((package/n['path']).read_bytes())!=n['sha256']: raise ValueError('notice input mismatch')
   notices.append({'package':p['name'],**n})
 return {'source':BASE,'input_receipt_sha256':sha(raw),'build_exit':0,'lock_sha256':sha((root/'pnpm-lock.yaml').read_bytes()),'toolchain':{'node':subprocess.check_output(['node','--version']).decode().strip(),'package_manager_manifest':json.loads((root/'package.json').read_text())['packageManager']},'output':inventory(root/'.next/static',d['font_edges'],notices),'limits':['Static build boundary only, not deployed or whole distributable.','Exact-file notice matches are not a legal sufficiency test; embedded or external terms not excluded.','No code, font or asset redistribution clearance; no binaries copied into this receipt.']}
if __name__=='__main__':
 p=argparse.ArgumentParser()
 for n in ('repo','identifiers','build-exit','build-log'):p.add_argument('--'+n,type=pathlib.Path,required=True)
 a=p.parse_args();print(json.dumps(capture(a.repo,a.identifiers,a.build_exit,a.build_log),indent=2,sort_keys=True))
