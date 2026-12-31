import assert from "node:assert/strict";
import {
  tri,
  xyz,
  edge,
  sub,
  size,
  type V,
  type P,
  type Raw,
} from "../tulip-original-rooted/audit.mjs";
import { mix } from "../tulip-original-inner-whorl/section.mjs";
export type Segment = [V, V];
export type Ring = { points: V[]; lines: Segment[] };
export function loops(
  m: Raw,
  p: P,
  h: number,
  owner: string,
  local: (x: V) => V,
): Ring[] {
  const graph = new Map<number, Set<number>>(),
    coords = new Map<number, V>();
  function attach(a: number, b: number) {
    const linked = graph.get(a) ?? new Set<number>();
    assert.ok(!linked.has(b), "coincident section segments");
    linked.add(b);
    graph.set(a, linked);
  }
  for (const [f, role] of m.faceOwners.entries()) {
    if (role !== owner) continue;
    const ids = tri(m.index, f),
      ps = ids.map((k) => local(xyz(p, k))),
      sect: number[] = [];
    for (const [i, a0] of ids.entries()) {
      const j = (i + 1) % 3,
        b0 = ids[j],
        a = ps[i],
        b = ps[j];
      assert.notEqual(a[2], h, "section at geometric knot");
      if (a[2] < h === b[2] < h) continue;
      const k = edge(a0, b0);
      if (!coords.has(k)) {
        const [s, t] = a0 < b0 ? [a, b] : [b, a];
        coords.set(k, mix(s, t, (h - s[2]) / (t[2] - s[2])));
      }
      sect.push(k);
    }
    if (!sect.length) continue;
    assert.equal(sect.length, 2);
    assert.ok(size(sub(coords.get(sect[0])!, coords.get(sect[1])!)) > 0);
    attach(sect[0], sect[1]);
    attach(sect[1], sect[0]);
  }
  const rings: Ring[] = [],
    seen = new Set<number>();
  for (const start of graph.keys()) {
    if (seen.has(start)) continue;
    let current = start,
      prior = -1;
    const chain: V[] = [];
    do {
      assert.ok(!seen.has(current), "section branches across loops");
      seen.add(current);
      chain.push(coords.get(current)!);
      const partners = graph.get(current);
      assert.equal(partners?.size, 2, "section must be periodic");
      const next = [...partners!].find((x) => x !== prior)!;
      assert.ok(next !== undefined);
      prior = current;
      current = next;
    } while (current !== start);
    assert.ok(chain.length > 2);
    rings.push({
      points: chain,
      lines: chain.map((a, i) => [a, chain[(i + 1) % chain.length]]),
    });
  }
  return rings;
}
export function minimumRadius([a, b]: Segment) {
  const dx = b[0] - a[0],
    dy = b[1] - a[1],
    r = -(a[0] * dx + a[1] * dy) / (dx * dx + dy * dy),
    t = Math.max(0, Math.min(1, r));
  return Number.isFinite(r)
    ? Math.hypot(a[0] + dx * t, a[1] + dy * t)
    : Math.hypot(a[0], a[1]);
}
export function center(points: V[]): V {
  return [0, 1, 2].map(
    (i) => points.reduce((n, x) => n + x[i], 0) / points.length,
  ) as V;
}
