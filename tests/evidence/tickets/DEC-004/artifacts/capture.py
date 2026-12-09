"""Capture public source identifiers only; not a rights-clearance tool."""
import argparse, hashlib, json, pathlib, re, subprocess
BASE = '6c3604f3b660f96d1cb708fa9261b44c0e8a78d5'
PATHS = {
 'app/layout.tsx':'app-source-and-font-imports',
 'app/icon.svg':'lucide-derived-emblem',
 'lib/three/geometry.ts':'procedural-engine-code',
 'lib/three/materials.ts':'material-code',
 'lib/gpu/shaders/petal-tissue.wgsl':'shader-code',
 'lib/gpu/shaders/studio-lighting.wgsl':'shader-code',
 'components/flowers/rose/Rose.tsx':'species-definition',
 'components/flowers/rose/roseStructure.ts':'species-definition',
 'components/flowers/borage/Borage.tsx':'species-definition',
 'components/flowers/borage/borageGeometry.ts':'species-definition',
 'docs/botanical-references.md':'reference-citations-not-permissions',
 'docs/development.md':'documentation',
 'scripts/flower_inventory.py':'taxonomy-transform-code',
 'data/taxonomy/inventory.json':'taxonomy-derived-manifest',
 'docs/FLOWERS.md':'taxonomy-derived-document',
 'scripts/patch-fiber.mjs':'third-party-code-patch',
 'package.json':'dependency-declarations',
 'pnpm-lock.yaml':'locked-dependency-input'
}
PACKAGES={'three':'0.185.0','lucide-react':'1.43.0','@react-three/fiber':'9.7.0','@fontsource/manrope':'5.3.0','@fontsource/cormorant-garamond':'5.3.0'}
def digest(b): return hashlib.sha256(b).hexdigest()
def git(root,*args): return subprocess.check_output(['git','-C',str(root),*args])
def capture(root,modules):
 rows=[]
 for path,kind in PATHS.items():
  data=git(root,'show',BASE+':'+path)
  rows.append({'path':path,'class':kind,'git_blob':git(root,'rev-parse',BASE+':'+path).decode().strip(),'sha256':digest(data),'ownership':'unverified; tracked history is not an inbound grant','release':'unresolved'})
 deps=[]
 for name,version in PACKAGES.items():
  p=modules/name; manifest=(p/'package.json').read_bytes(); meta=json.loads(manifest)
  if (meta['name'],meta['version']) != (name,version): raise ValueError('package identity mismatch: '+name)
  notices=[{'path':str(f.relative_to(p)),'sha256':digest(f.read_bytes())} for f in sorted(p.rglob('*')) if f.is_file() and not f.is_symlink() and 'node_modules' not in f.relative_to(p).parts and re.fullmatch(r'(license|licence|copying|notice|ofl)(\..*)?',f.name,re.I)]
  deps.append({'name':name,'version':version,'manifest_sha256':digest(manifest),'declared_license':meta.get('license'),'notice_files':notices,'release':'unresolved: notice/inclusion check required per distributable'})
 fonts=[]
 for name,css in [('@fontsource/manrope','400.css'),('@fontsource/manrope','500.css'),('@fontsource/cormorant-garamond','300.css'),('@fontsource/cormorant-garamond','400-italic.css')]:
  p=modules/name; raw=(p/css).read_bytes(); urls=sorted(set(re.findall(r'url\((?:[\"\']?)(\./files/[^)\"\']+)',raw.decode())))
  if not urls: raise ValueError('font CSS has no file edges')
  fonts.append({'package':name,'css':css,'sha256':digest(raw),'files':[{'path':u[2:],'sha256':digest((p/u[2:]).read_bytes())} for u in urls],'meaning':'CSS references only, not a production bundle manifest'})
 return {'baseline':BASE,'scope':'18 selected source files, five exact installed packages and four imported CSS files; partial, not full inventory','files':rows,'packages':deps,'font_edges':fonts,'limits':['No permissions, authorship or output licensing inferred from tracking, metadata or citations.','No generated asset or capture included; no release bundle inspected.','Missing package notice remains unresolved; metadata is not a replacement.']}
if __name__=='__main__':
 p=argparse.ArgumentParser();p.add_argument('--repo',type=pathlib.Path,required=True);p.add_argument('--node-modules',type=pathlib.Path,required=True);a=p.parse_args()
 print(json.dumps(capture(a.repo,a.node_modules),indent=2,sort_keys=True))
