"""Run from anywhere inside a checkout containing BASE. Outputs private evidence on stdout."""
import argparse, collections, hashlib, json, os, pathlib, re, subprocess, sys
import yaml

BASE = "6c3604f3b660f96d1cb708fa9261b44c0e8a78d5"
notice = re.compile(r"(^|[./_-])(licen[cs]es?|copying|notices?|patents?|copyrights?|ofl|spdx|third.party)([./_-]|$)", re.I)
marker = re.compile(rb"copyright|spdx-|all rights reserved|permission is hereby|licen[cs](?:ed|e|ing)|creative commons|\\bCC(?:0|[- ]BY)\\b", re.I)
def sha(b):
    return hashlib.sha256(b).hexdigest()
def git(*args):
    return subprocess.check_output(["git", *args])
def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--virtual-store", required=True, type=pathlib.Path)
    store = parser.parse_args().virtual_store.resolve(strict=True)
    rows, refs = {}, []
    files = git("ls-tree", "-rz", BASE).rstrip(b"\0").split(b"\0")
    batch = subprocess.Popen(["git", "cat-file", "--batch"], stdin=subprocess.PIPE, stdout=subprocess.PIPE)
    for item in files:
        head, path = item.split(b"\t", 1)
        mode, typ, oid = head.decode().split()
        path = path.decode()
        if typ != "blob":
            raise ValueError("non-blob requires review: "+path)
        batch.stdin.write(oid.encode()+b"\n"); batch.stdin.flush()
        size = int(batch.stdout.readline().split()[-1])
        data = batch.stdout.read(size)
        assert len(data)==size and batch.stdout.read(1)==b"\n"
        row = {"oid":oid,"mode":mode,"sha256":sha(data), "notice_name":bool(notice.search(path))}
        if b"\0" not in data:
            row["rights_marker_lines"] = [i for i,line in enumerate(data.splitlines(),1) if marker.search(line)]
            if path.endswith((".md",".json",".py",".ts",".tsx",".mjs")):
                for n,line in enumerate(data.splitlines(),1):
                    for url in re.findall(rb'https?://[^\s<>)"\]]+',line):
                        refs.append({"path":path,"line":n,"reference_sha256":sha(url),"permission":"unresolved","affected":"reference reproduction, derivatives and credits"})
        rows[path]=row
    batch.stdin.close()
    if batch.wait(): raise RuntimeError("cat-file failed")
    lock = yaml.safe_load(git("show", BASE+":pnpm-lock.yaml"))
    snapshots = lock["snapshots"]
    def key(name,version):
        return version if version in snapshots else f"{name}@{version}"
    edges = {k:{group:{n:key(n,str(v)) for n,v in (s.get(group) or {}).items()}
              for group in ("dependencies","optionalDependencies")} for k,s in snapshots.items()}
    queue=collections.deque()
    for imp,desc in lock["importers"].items():
        for group in ("dependencies","devDependencies","optionalDependencies"):
            for n,meta in desc.get(group,{}).items():
                queue.append((key(n,str(meta["version"])),group,False))
    roles=collections.defaultdict(set)
    while queue:
        node,group,opt=queue.popleft()
        tag=group+(":optional-path" if opt else "")
        if tag in roles[node]: continue
        roles[node].add(tag)
        if node not in edges: raise ValueError("Unresolved lock edge "+node)
        for kind, deps in edges[node].items():
            queue.extend((v,group,opt or kind=="optionalDependencies") for v in deps.values())
    package_rows={}
    for record in sorted(lock["packages"]):
        package_rows[record]={"lock":lock["packages"][record],"installed":[]}
    for top in sorted(store.iterdir()):
        for candidate in sorted((top/"node_modules").glob("*")):
            if candidate.is_symlink(): continue
            for pkg in (sorted(candidate.glob("*")) if candidate.name.startswith("@") else [candidate]):
                manifest=pkg/"package.json"
                if pkg.is_symlink() or not manifest.is_file(): continue
                data=manifest.read_bytes()
                meta=json.loads(data)
                keyid=meta.get("name","")+"@"+str(meta.get("version",""))
                if keyid not in package_rows: continue
                notices={}
                for parent, dirs, names in os.walk(pkg,followlinks=False):
                    dirs[:]=[d for d in dirs if d!="node_modules" and not (pathlib.Path(parent)/d).is_symlink()]
                    for n in names:
                        f=pathlib.Path(parent)/n
                        if f.is_symlink(): continue
                        if notice.search(f.relative_to(pkg).as_posix()):
                            notices[str(f.relative_to(pkg))]=sha(f.read_bytes())
                obj={"manifest_sha256":sha(data),"declared_license":meta.get("license",meta.get("licenses","unknown")),"notices":notices,"author_name":(meta["author"].get("name") if isinstance(meta.get("author"),dict) else str(meta.get("author","unknown")).split("<")[0].strip())}
                if obj not in package_rows[keyid]["installed"]: package_rows[keyid]["installed"].append(obj)
    for name,detail in package_rows.items():
        detail["evidence_status"]="manifest observed; verify scope/attribution before shipping" if detail["installed"] else "unresolved: no matching installed name/version; obtain supplier artifact"
    output={"baseline":BASE,"tracked":rows,"reference_occurrences":refs,"importers":lock["importers"],"packages":package_rows,"snapshot_edges":edges,"snapshot_roles":{k:sorted(roles[k]) for k in edges},"limits":["No author identity, permissions or completeness inferred from filename, registry field, citation, or absent file. Untracked, remote and inaccessible material excluded.","Roles describe lock graph reachability, not shipped bundle contents. No browser or GPU used."]}
    json.dump(output,sys.stdout,sort_keys=True,separators=(",",":"));print()
if __name__=="__main__": main()
