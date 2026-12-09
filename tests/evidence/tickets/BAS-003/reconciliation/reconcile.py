"""Reconcile existing CPU receipts, never infer runtime/visual results from geometry."""
from pathlib import Path
import hashlib
import json
import subprocess
import sys

HERE = Path(__file__).resolve().parent
PIN = "2532dc019bcfc2a2c27f4167097fec793bdbdfe9"
FROZEN = "6c3604f3b660f96d1cb708fa9261b44c0e8a78d5"
BASE = "tests/evidence/tickets/BAS-003/"
INVENTORY = "tests/evidence/tickets/BAS-001/inventory.json"
ANCHOR = BASE + "cohorts/legacy-morning-glory/capture.cjs"
DIM = ("localGeometry", "perHeadMeshHashes", "organMorphology", "poseOrMorph", "timedSolver", "visual")
G,H,O,P,T,V = DIM

# Adapter modes bind slugs to records; fields below are relative JSON pointers.
ADAPTERS = {
    "legacy-iris-poppy-columbine": ({s:"whorls/"+s for s in ("iris","poppy","columbine")},{G:"0/prototype/attributes",P:"0/prototype/tip"}),
    "legacy-pendants": ({"bleeding-heart":"qualities/high/bleeding","fuchsia":"qualities/high/fuchsia"},{}),
    "legacy-spathes-and-boat": ({"anthurium":"surfaces/anthurium","bird-of-paradise":"surfaces/boat"},{G:"geometry",P:"foldedWeights"}),
    "next-specimen": ("map", {G:"geometry",P:"geometry",T:"motion"}),
    "legacy-bilateral-and-radial": ("map", {G:"0/attributes",P:"0/stages"}),
    "legacy-ray-and-double": ("map", {G:"0/attributes",P:"0/stages"}),
    "legacy-multi-head": ("records", {H:"heads/0/whorls/0/meshHash"}),
    "cymes-and-spikes": ("records", {G:"stageSamples",P:"stageSamples",T:"motion"}),
    "legacy-lotus-tulip": ({"lotus":"lotus","tulip":"tulip"}, {G:"0/attributes",P:"0/samples"}),
    "ten-specimen": ("map",{G:"hashes",P:"hashes"}),
    "floral-forms": ("array",{G:"geometry",T:"motion"}),
    "next-ten": ("map",{G:"hashes",P:"hashes",T:"dynamics"}),
    "rare-five": ("array",{G:"frames",P:"frames"}),
    "specimen-geometry": ("map",{G:"hashes",P:"hashes"}),
    "five-floral-forms": ("single",{G:"surfaces",P:"surfaces/0/stages",T:"motion"}),
    "legacy-morning-glory": ({"morning-glory":""},{G:"corolla/position",O:"reproductiveOrgans/position",P:"corolla/phases"}),
    "legacy-passionflower": ({"passionflower":""},{G:"corona/0/attrs",O:"organs",P:"corona/0/positionStages"}),
    "legacy-corona-spathe": ({"daffodil":"daffodil","calla-lily":"callaLily"},{}),
    "BAS-003": ({"rose":"rose","borage":"borage"},{}),
}

def require(condition, message):
    if not condition:
        raise ValueError(message)

def git(*args):
    return subprocess.check_output(["git", "-C", str(HERE.parents[4]), *args])

def identity(path):
    blob = git("rev-parse", PIN+":"+path).decode().strip()
    raw = git("cat-file","blob",blob)
    return raw, {"blob":blob,"sha256":hashlib.sha256(raw).hexdigest()}

def deref(obj, pointer):
    for part in pointer.strip("/").split("/") if pointer.strip("/") else ():
        obj = obj[int(part)] if isinstance(obj,list) else obj[part]
    return obj

def entries(name, data):
    require(name in ADAPTERS, "unsupported adapter: "+name)
    mode, fields = ADAPTERS[name]
    if mode == "single":
        items = [(data["slug"],"")]
    elif mode == "map":
        items = [(s,"/specimens/"+s) for s in data["specimens"]]
    elif mode in ("array","records"):
        key = "specimens" if mode == "array" else "records"
        items = [(v["slug"],"/"+key+"/"+str(i)) for i,v in enumerate(data[key])]
    else:
        items = [(s,"/"+k if k else "") for s,k in mode.items()]
    for slug, loc in items:
        f = dict(fields)
        if name == "five-floral-forms" and data["organs"]:
            f[O] = "organs"
        if name == "BAS-003":
            f = {G:"0/positions"} if slug=="rose" else {G:"surfaces",P:"surfaces",O:"organs",T:"motion"}
        if name == "legacy-corona-spathe":
            f = ({G:"whorls",O:"corona/attributes",P:"corona/morph"} if slug=="daffodil"
                 else {G:"spathe/attributes",P:"spathe/morph",O:"spadix/attributes"})
        witnesses = {d:loc+"/"+rel for d,rel in f.items()}
        if name=="legacy-iris-poppy-columbine" and slug!="iris":
            witnesses[O]="/organs/"+("poppyHeart" if slug=="poppy" else "columbineSpur")
        if name=="legacy-spathes-and-boat":
            witnesses[O]="/spadix/attributes" if slug=="anthurium" else "/blades"
        if name=="legacy-pendants":
            witnesses.update({G:loc,O:loc+("/whiteTip" if slug=="bleeding-heart" else "/stamens"),P:"/placements/"+("bleedingHeart" if slug=="bleeding-heart" else "fuchsia")})
        for pointer in witnesses.values():
            require(bool(deref(data,pointer)), "empty witness "+slug+pointer)
        yield slug,loc,witnesses

def source_paths():
    files=git("ls-tree","-r","--name-only",PIN,"--",BASE).decode().splitlines()
    return [INVENTORY,ANCHOR]+[p for p in files if p.endswith(".json")]

def build():
    files=source_paths()
    raw, meta=identity(INVENTORY)
    inv=json.loads(raw)
    slugs=[r["slug"] for r in inv["catalog"]]
    require(len(slugs)==len(set(slugs))==87 and set(slugs)==set(inv["declared"]), "catalog mismatch")
    sources={INVENTORY:meta}
    raw,sources[ANCHOR]=identity(ANCHOR)
    require(b'load("./components/flowers/morning-glory/morningGloryGeometry.ts")' in raw,"missing single-record anchor")
    rows={s:{"source":None,"record":None,"witnesses":{d:None for d in DIM}} for s in sorted(slugs)}
    for path in files[2:]:
        raw,meta=identity(path)
        name=path.split("/")[-2]
        data=json.loads(raw)
        require(FROZEN in (data.get("source"),data.get("frozen"),data.get("revision")), "unexpected V1 revision: "+path)
        sources[path]={**meta,"adapter":name}
        if name=="legacy-morning-glory":
            sources[path]["identityAnchor"]=ANCHOR
        for slug,loc,fields in entries(name,data):
            require(slug in rows,"extra slug "+slug)
            require(rows[slug]["source"] is None,"conflicting receipt "+slug)
            rows[slug].update(source=path,record=loc)
            rows[slug]["witnesses"].update(fields)
    require(all(r["source"] for r in rows.values()), "missing specimen receipt")
    return {"evidenceCommit":PIN,"v1Source":FROZEN,"sources":sources,"catalog":rows,
            "count":{d:sum(r["witnesses"][d] is not None for r in rows.values()) for d in DIM}}

def verify(saved,derived):
    require(saved["sources"]==derived["sources"],"source identity or adapter mismatch")
    require(set(saved["catalog"])==set(derived["catalog"]),"missing/extra catalog row")
    require(saved==derived,"catalog mismatch: changed witness, scope, count or revision")

if __name__=="__main__":
    result=build()
    if sys.argv[1:]==["--emit"]:
        print(json.dumps(result,indent=2,sort_keys=True))
    elif not sys.argv[1:]:
        verify(json.loads((HERE/"coverage.json").read_bytes()),result)
        print(result["count"])
    else:
        raise SystemExit("usage: reconcile.py [--emit]")

