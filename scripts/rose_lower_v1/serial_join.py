"""Static Rose P1 → P5 serial body. No remeshing or compact-input IDs.

All lengths are ticks of 2^-85 m over the represented Float32 donor. The two
isolated implementations are byte-identical to the reviewed ones (the second
graft.py is called graft_p5.py here). Local PASS is not a clearance claim.
"""
from fractions import Fraction as Q
from hashlib import sha256
import struct
from typing import NamedTuple

from ..rose_p1 import graft as g1
from . import graft_p5 as g5
from ..rose_p1 import lower_p1 as p1
from . import lower_p5 as p5
from ..rose_p1 import p1_contact as c
from ..rose_p1.lower_p1 import B, need, norm, rotations, serialize
from ._source_lock import check_sources

PINS = {
    "P1": ("40b105a48a3c87eb1767d2db13c823b34cddca93",
           "d6600fe5b03cc96c887599d84ba8c05fe55687bba3b832b245ecd54601102b12",
           "8c5ef8f0f06e1b387e64ed065be27419ddc63acc788d1afc97f275314d7c2ffd"),
    "P5": ("1fb2847978e6c25892befc9b400dabf0903da7fc",
           "288a78d920516648ddeea5f6a5bfba60fb89171960338d01916b2898be35a5f2",
           "6c557cad02d241cf5ec90d734b7b2dfd62f124af7e314d1fd0d9c2fae2abe6a5"),
}
# Inclusive guard rows, first child vertex and face, closed Y slab in 10 µm.
GUARD = {"P1": (36, 41, 4984, 9960, 3909, 5254),
         "P5": (160, 164, 5616, 11208, 18665, 19891)}
STEM = "vcavqwu"


class Site(NamedTuple):
    name: str
    p: object
    g: object
    events: tuple
    mesh: g1.Mesh
    checks: dict
    throats: list


def digest(obj):
    return sha256((serialize(obj) + "\n").encode()).hexdigest()


def pin(d, site):
    """Reproduce sealed cut and graft receipts from this very donor."""
    name, p, g, s, m, checks, throats = site
    protected = p.lock(d)
    p.verify_cut(d, s)
    key = dict(blob=p.BLOB, scale=B, keys=[0, .5, 1])
    cut = dict(**key, input=p.GEOMETRY, protected=protected, rims=p.RIMS, events=s)
    claim = dict(**key, geometry=p.GEOMETRY, cut=s, signedRims=p.RIMS,
                 retained=g.RETAINED, retiredFaces=sorted(p.BURIED),
                 retiredPoints=sorted(p.RETIRED),
                 emitted=[[v, m.rounded[v]] for v in m.dense if type(v) is str],
                 slots=m.dense, inverse=[[v, i] for i, v in enumerate(m.dense)],
                 fragment=[[f, m.fragment[f], m.tri[f]] for f in m.fragment],
                 internal=sorted(m.interior.items()), checks=checks, throat2=throats)
    if name == "P5":
        cut.update(candidates=p.CANDIDATES)
        claim.update(candidates=p.CANDIDATES, protected=protected, delta=g.DELTA)
    need((digest(cut), digest(claim)) == PINS[name][1:], ("isolated evidence", name))


def prepare():
    check_sources("p5")
    d = p1.donor()
    out = []
    for name, p, g in (("P1", p1, g1), ("P5", p5, g5)):
        events = p.cut(d)
        m = g.graft(d, events)
        checks = g.audit(d, events, m)
        throats = [g.throat(d, pos, m.tri) for pos in (m.exact, m.rounded)]
        site = Site(name, p, g, events, m, checks, throats)
        pin(d, site)
        out.append(site)
    return d, tuple(out)


def reservation(d, site):
    name, p, g, events, m, _, _ = site
    low, high, child, first, ymin, ymax = GUARD[name]
    inside = set(range(24*(low+1), 24*high))
    child_v = set(range(child, child+158))
    window = set(range(24*low, 24*(high+1))) | child_v
    patch = p.SPINE | p.CHILD
    need(p.SPINE <= set(range(48*(low+1), 48*(high-1))) and
         p.CHILD <= set(range(first, first+312)), "reservation faces")
    need({v for f in p.SPINE for v in d.tri[f]} <= inside and
         {v for f in p.CHILD for v in d.tri[f]} <= child_v, "reservation vertices")
    need({f for f, t in enumerate(d.tri) if set(t) & p.RETIRED} == patch,
         "retired point support")
    need({v for f in patch for v in d.tri[f]} ==
         p.RETIRED | set(p.RIMS[0]) | set(p.RIMS[1]), "reservation rim")
    need({v for f in m.fragment for v in m.tri[f] if type(v) is int} ==
         set(p.RIMS[0]) | set(p.RIMS[1]), "extra support")
    for q in ([d.pos[v] for v in window] +
              [pos[e.pid] for pos in (m.exact, m.rounded) for e in events]):
        need(ymin*B <= q[1]*100000 <= ymax*B, "closed slab")
    return window, patch


def slots(first, five):
    # Preserve every previous live spine/child/seam slot. Only the two
    # newly retired original spine positions accept the first two P5 events.
    lead = list(first.mesh.dense)
    for v, e in zip((3893, 3894), five.events[:2], strict=True):
        need(lead[v] == v, "slot conflict")
        lead[v] = e.pid
    lead.extend(v for v in range(5616, 5774) if v not in p5.RETIRED)
    lead.extend(e.pid for e in five.events[2:])
    return tuple(lead)


def restage(d, sites):
    need(tuple(s.name for s in sites) == ("P1", "P5"), "stage order")
    a, b = sites
    for site in sites:
        pin(d, site)
    (va, fa), (vb, fb) = [reservation(d, site) for site in sites]
    need(va.isdisjoint(vb) and fa.isdisjoint(fb), "shared reservation")
    # P5's affected spine donors must still be precisely the original physical
    # faces and vertices on P1. No read of the P5 compact mesh for composition.
    old = a.mesh
    need(all(old.tri[f] == d.tri[f] for f in p5.SPINE) and
         all(old.exact[v] == old.rounded[v] == d.pos[v] for v in range(3840, 3960)),
         "stale P5 donor")
    tri = {f: t for f, t in old.tri.items() if f not in p5.SPINE}
    tri.update((f, d.tri[f]) for f in range(11208, 11520) if f not in p5.CHILD)
    tri.update((f, b.mesh.tri[f]) for f in b.mesh.fragment)
    exact = {v: q for v, q in old.exact.items() if v not in p5.RETIRED}
    exact.update((v, d.pos[v]) for v in range(5616, 5774) if v not in p5.RETIRED)
    rounded = {v: old.rounded[v] if v in old.rounded else q for v, q in exact.items()}
    for e in b.events:
        need(e.pid not in exact, "seam collision")
        exact[e.pid] = e.pt
        rounded[e.pid] = tuple(map(g5.round32, e.pt))
    return g1.Mesh(exact, rounded, tri, slots(a, b), old.fragment | b.mesh.fragment,
                   old.interior | b.mesh.interior)


def provenance(d, sites, m):
    a, b = sites
    need(a.name == "P1" and b.name == "P5", "stage order")
    keep = (set(g1.KEEP) | set(g5.KEEP)) - p1.RETIRED - p5.RETIRED
    live = keep | {e.pid for s in sites for e in s.events}
    inv = {v: i for i, v in enumerate(m.dense)}
    need(m.dense == slots(a, b) and len(inv) == len(m.dense) and
         set(inv) == set(m.exact) == set(m.rounded) == live and
         all(inv[v] == v for v in keep if v < 4826), "slot bijection")
    need(all(m.exact[v] == m.rounded[v] == d.pos[v] for v in keep), "original point")
    retained = (set(g1.RETAINED) | set(g5.RETAINED)) - p1.SPINE - p5.SPINE
    need(set(m.tri) == retained | set(a.mesh.fragment) | set(b.mesh.fragment), "active faces")
    need(all(m.tri[f] == d.tri[f] for f in retained), "original face")
    need(m.fragment == a.mesh.fragment | b.mesh.fragment and
         m.interior == a.mesh.interior | b.mesh.interior and
         all(m.tri[f] == s.mesh.tri[f] for s in sites for f in s.mesh.fragment),
         "fragment lineage")
    for s in sites:
        need(all(m.exact[e.pid] == e.pt and m.rounded[e.pid] == tuple(map(s.g.round32, e.pt))
                 for e in s.events), "seam realization")
        s.g.rims(s.events, m)
    # Actual surviving protected ordered corners through the active slot map,
    # not just the hash of the unedited input handed to the constructor.
    tb = b"".join(struct.pack("<III", *(inv[v] for v in m.tri[f])) for f in p1.PROTECTED_F)
    for pos in (m.exact, m.rounded):
        pb = b"".join(struct.pack("<fff", *(x/B for x in pos[m.dense[v]]))
                      for v in p1.PROTECTED_V)
        need(sha256(tb+pb).hexdigest() == p1.PROTECTED, "upper suffix")


def oriented(m, sites):
    # Also checks closure, opposite halfedges, one cycle per star and connectivity.
    body = c.shell(STEM, None, m.tri.items(), m.exact)
    c.connected([body])
    darts = {(i, j): f for f, tri in m.tri.items() for i, j, _ in rotations(tri)}
    for s in sites:
        for i, e in enumerate(s.events):
            edge = s.events[i-1].pid, e.pid
            need((m.fragment[darts[edge]], m.fragment[darts[edge[::-1]]]) == e.sectors[0].faces,
                 "ordered seam sectors")
    shape = [len(m.exact), len(darts)//2, len(m.tri)]
    need(shape == [5121, 15357, 10238] and set(body.points) == set(m.exact), "sphere")
    return shape


def volume(d, sites, m):
    # Both excised intersections are disjoint; the shared spine contributes once.
    (stem, one, ov1, x1, r1, bound1), (other, five, ov5, x5, r5, bound5) = (
        s.checks["volume6"] for s in sites)
    need(stem == other and 0 < ov1 < one and 0 < ov5 < five, "separate overlaps")
    exact, rounded = (sum(g1.vol6(pos, t) for t in m.tri.values())
                      for pos in (m.exact, m.rounded))
    need(exact == x1+x5-stem == stem+one+five-ov1-ov5, "joint inclusion")
    need(rounded == r1+r5-stem and max(stem, r1, r5) < rounded < stem+one+five and
         abs(rounded-exact) <= bound1+bound5, "joint rounded body")
    return [stem, one, five, ov1, ov5, exact, rounded, bound1+bound5]


def validate(d, sites, m):
    provenance(d, sites, m)
    sphere = oriented(m, sites)
    radii = {}
    for k, (cast, pos) in enumerate((("exact", m.exact), ("rounded", m.rounded))):
        radii[cast] = []
        for s in sites:
            for f, src in s.mesh.fragment.items():
                need(s.g.quality(pos, m.tri[f], norm(p1.xyz(d, src))), "quality or orientation")
            throat = s.g.throat(d, pos, m.tri)
            need(throat == s.throats[k], "changed throat")
            radii[cast].append(throat)
    return dict(sphere=sphere, volume6=volume(d, sites, m), throat2=radii,
                protected=p1.PROTECTED, P5Visual="HOLD")


def intrusions(m, pos):
    """Deliberately drive a seam vertex through a disjoint old guard triangle.

    Perturb all incidences of a real ID; do not counterfeit a forbidden label.
    Both enumerators have to include that physical pair on the complete body.
    """
    result = {}
    for tag, target in (("P1:1782:0", 1776), ("P5:7736:0", 7680)):
        ids = m.tri[tag]
        fixed = m.tri[target]
        center = tuple(Q(sum(z), 3) for z in zip(*g1.coordinates(pos, fixed)))
        move = tuple(g5.round32(2*x-y) for x, y in zip(center, pos[ids[-1]]))
        a = c.face(target, fixed, g1.coordinates(pos, fixed))
        b = c.face(tag, ids, g1.coordinates(pos, ids))
        need(not set(ids) & set(fixed) and c.classify(a, b, True) == ("apart", ()), "control base")
        bad = c.shell(STEM, None, m.tri.items(), {**pos, ids[0]: move})
        for enum in (c.sweep, c.by_bvh):
            pair = next((f, q) for f, q in enum(bad, bad) if {f.f, q.f} == {target, tag})
            status, points = c.classify(*pair, True)
            need(status == "segment" and len(set(points)) == 2, "undetected penetration")
        result[tag] = [ids[0], move, target, points]
    return result


def receipt(d, sites, m):
    checks = validate(d, sites, m)
    controls = [intrusions(m, pos) for pos in (m.exact, m.rounded)]
    return dict(geometry=p1.GEOMETRY, source=p1.BLOB, pins=PINS, keys=[0, .5, 1],
                scale=B, retained=[f for f in m.tri if type(f) is int],
                events={s.name:s.events for s in sites}, slots=m.dense,
                inverse=[[v, i] for i, v in enumerate(m.dense)],
                active=[[v, m.rounded[v]] for v in m.dense if type(v) is str],
                fragment=[[f, src, m.tri[f]] for f, src in m.fragment.items()],
                internal=sorted(m.interior.items()), checks=checks, controls=controls)


def local_report():
    d, sites = prepare()
    return receipt(d, sites, restage(d, sites))


if __name__ == "__main__":
    print(serialize(local_report()))
