"""Fresh original, isolated and cumulative lower partitions. One mode per run.

Never read prior ledgers as input. Both one-site reports must reserialize to
their independent pins before the joint census can be returned.
"""
from hashlib import sha256
from itertools import combinations
import sys

from . import serial_join as j
from ..rose_p1 import p1_contact as c
from ..rose_p1.lower_p1 import need, serialize

LOCAL = "151e2d4a19eadd08ad4022198757a264bee8fa01bad0a0d2a1146799265da077"
ISOLATED = {"P1":"7c73452490370cff2e2fdf4a89e3f336702dd5aa75d589cd1addc626fd2b81b9",
            "P5":"f10ea2a218c3d90afe31e06c7f50c68f1bb3dff07f6d98c0f5ab43cddc8cfb10"}
CUT = {"P1":("aba47f026e552b97a31bed01d460eeb0eaf18083c05b05d3a386055df3237c03", 36),
       "P5":(j.p5.CANDIDATES, 34)}
STEM = j.STEM


def child(name):
    return STEM + ":prickle" + name[1:]


def require_contacts(base, name, events):
    record = base[STEM, child(name)]
    digest, count = CUT[name]
    need(record["candidatesSHA256"] == digest and record["segment"] == count and
         record["cycle"][:2] == [count, 0], "cut candidates")
    physical = {(f, q):frozenset(map(c.point, ends))
                for f, q, kind, ends in record["contacts"] if kind == "segment"}
    event_pairs = {e.sectors[1].faces:frozenset((e.pt, events[(i+1)%count].pt))
                   for i, e in enumerate(events)}
    need(len(record["contacts"]) == len(physical) == len(events) == count and
         physical == event_pairs, "physical cut mismatch")


def assembled(original, m, pos, names):
    skip = {child(name) for name in names}
    first = c.shell(STEM, None, m.tri.items(), pos)
    need(original[0].name == STEM, "inventory order")
    out = [first, *(s for s in original[1:] if s.name not in skip)]
    need(len(out) == len(original)-len(names) and
         len({s.name for s in out}) == len(out) and
         all(s.parent in {part.name for part in out} for s in out[1:]), "owner inventory")
    return out


def unchanged(ab, previous, current):
    # Candidate SHA binds physical ordered face IDs and exact relation.
    for key in ("candidatesSHA256", "contacts", "relation", "cycle"):
        need(previous[key] == current[key], ("external witnesses", ab, key))
    need(current["alteredChecked"] == 0, "external fragment interaction")
    if STEM not in ab:
        need(previous == current, ("unrelated bin drift", ab))


def compare(before, after, removed):
    keep = {}
    for ab, record in before.items():
        if removed not in ab:
            keep[ab] = record
        elif ab != (STEM, removed) and ab[0] != ab[1]:
            need(record["relation"] == "box" and not record["candidates"],
                 ("nonlocal child", ab))
    need(keep.keys() == after.keys(), "partition keys")
    for ab, record in after.items():
        if ab != (STEM, STEM):
            unchanged(ab, keep[ab], record)
        else:
            need(record["relation"] == "indexed_only" and not record["contacts"],
                 "nonindexed self contact")


def pairs_hash(rows):
    ordered = sorted(rows, key=lambda r:(c.face_order(r[0]), c.face_order(r[1])))
    return sha256(serialize(ordered).encode()).hexdigest()


def self_map(body, mode, pin):
    """Expand the isolated self-bin into exact ordered classifications."""
    enum = c.sweep if mode == "sweep" else c.by_bvh
    result = {}
    for a, b in enum(body, body):
        key = a.f, b.f
        kind, points = c.classify(a, b, True)
        need(not points and key not in result, "self map")
        result[key] = kind
    need(pairs_hash((a, b, kind) for (a, b), kind in result.items()) == pin,
         "isolated self pin")
    return result


def project(maps, order, pin):
    """Union by original identities, not by ordinal triangle number.

    Each site's retired faces also disappear from the other map. An additional
    or missing cross-site candidate (including a separated one), or even a
    change of class for an old shared pair, must fail the cumulative hash.
    """
    result = {}
    for standalone in maps:
        for (a, b), kind in standalone.items():
            if a not in order or b not in order:
                continue
            key = (a, b) if order[a] < order[b] else (b, a)
            need(result.setdefault(key, kind) == kind, "shared classification")
    need(pairs_hash((a, b, kind) for (a, b), kind in result.items()) == pin,
         "cumulative self")
    return len(result)


def reject_corruptions(m, pos, controls, mode):
    for tag, (v, q, _, _) in controls.items():
        need(v in m.tri[tag], "unknown control id")
        damaged = c.shell(STEM, None, m.tri.items(), {**pos, v:q})
        try:
            c.ledger([damaged], mode)
        except ValueError as exc:
            error = exc.args[0]
            need(type(error) is tuple and error[0] in ("surprise contact", "excess vertex contact")
                 and any(v in m.tri[f] for f in error[1:] if type(f) is str and f in m.tri),
                 ("unrelated rejection", tag))
        else:
            raise ValueError(("accepted physical intrusion", tag))


def body_checks(parts):
    # The pinned classifier's legacy rank is only a tie-breaker for point
    # sampling. Also check cumulative containment with injective semantic keys.
    def stable(v):
        return (0,v) if type(v) is int else tuple(map(int, v[1:].split(":")))

    for s in parts:
        need(sum(j.g1.vol6(s.points, f.ids) for f in s.faces) > 0, ("inward", s.name))
    checks = []
    for a, b in combinations(parts, 2):
        if a.name == b.parent or b.name == a.parent or not c.intersects(a.box, b.box):
            continue
        for x, y in ((a,b), (b,a)):
            order = sorted(x.points, key=stable)
            probes = [order[0], order[len(order)//2], order[-1]]
            view = c.view(y)
            need(all(j.g1.side(view, view.tri, x.points[v]) == 0 for v in probes),
                 ("containment", x.name, y.name))
            checks.append((x.name, y.name, probes))
    return checks


def report(records, totals):
    return dict(totals=totals, bins=[[a, b, data] for (a, b), data in records.items()])


def main(mode):
    need(mode in ("sweep", "bvh"), "mode")
    d, sites = j.prepare()
    m = j.restage(d, sites)
    local = j.receipt(d, sites, m)
    need(j.digest(local) == LOCAL, "unverified local candidate")
    casts = (("exact", m.exact), ("binary32", m.rounded))
    for i, (_, pos) in enumerate(casts):
        reject_corruptions(m, pos, local["controls"][i], mode)
    original = c.inventory(d)
    base, bt = c.ledger(original, mode)
    need(bt["segment"] == 2078 and bt["point"] == 354 and bt["candidates"] == 736612 and
         len(base) == 820, "original census")
    evidence = report(base, bt)
    projections = {k:[] for k, _ in casts}
    solo = {}
    for s in sites:
        require_contacts(base, s.name, s.events)
        reports = {}
        for (cast, _), pos in zip(casts, (s.mesh.exact, s.mesh.rounded), strict=True):
            print(mode, s.name, cast, file=sys.stderr, flush=True)
            parts = assembled(original, s.mesh, pos, (s.name,))
            now, totals = c.ledger(parts, mode)
            compare(base, now, child(s.name))
            if s.name == "P1":
                require_contacts(now, "P5", sites[1].events)
            reports[cast] = report(now, totals)
            solo[s.name, cast] = now
            projections[cast].append(self_map(parts[0], mode, now[STEM, STEM]["candidatesSHA256"]))
        claim = dict(geometry=j.p1.GEOMETRY, original=evidence, output=reports)
        if s.name == "P1":
            claim.update(lowerP1Cut=36)
        else:
            claim.update(lowerP5Cut=34, protected=j.p1.PROTECTED)
        need(j.digest(claim) == ISOLATED[s.name], ("isolated whole pin", s.name))
    joint = {}
    for cast, pos in casts:
        print(mode, "joint", cast, file=sys.stderr, flush=True)
        parts = assembled(original, m, pos, ("P1", "P5"))
        need(len(parts) == 38 and sum(len(s.faces) for s in parts) == 75038, "joint inventory")
        probes = body_checks(parts)
        records, totals = c.ledger(parts, mode)
        compare(solo["P1", cast], records, child("P5"))
        compare(solo["P5", cast], records, child("P1"))
        own = records[STEM, STEM]
        n = project(projections[cast], {f:i for i, f in enumerate(m.tri)}, own["candidatesSHA256"])
        need(n == own["candidates"], "self count")
        need(len(records) == 741 and sum(x["cycle"] is not None for x in records.values()) == 37
             and sum(x["relation"] in ("box", "outside") for x in records.values()) == 666
             and totals["segment"] == 2008 and totals["point"] == 354
             and totals["alteredChecked"] == 907+831, "joint partition")
        joint[cast] = dict(**report(records, totals), containment=probes)
        print(mode, cast, totals, file=sys.stderr, flush=True)
    return dict(geometry=j.p1.GEOMETRY, protected=j.p1.PROTECTED, local=LOCAL,
                isolated=ISOLATED, original=evidence, joint=joint, visual="HOLD")


if __name__ == "__main__":
    need(len(sys.argv) == 2, "choose sweep or bvh")
    print(serialize(main(sys.argv[1])))
