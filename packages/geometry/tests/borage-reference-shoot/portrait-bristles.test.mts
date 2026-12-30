import assert from "node:assert/strict";
import { test } from "node:test";
import { buildBorageReferencePortraitBristles } from "../../src/borage/reference-shoot/portrait-bristles.mjs";
import { buildBorageReferencePortrait } from "../../src/borage/reference-shoot/portrait.mjs";
import { cross, sub, type Vec } from "../../src/borage/rooted-fork/path.mjs";

const at = (points: Float32Array | Float64Array, i: number): Vec => [points[3 * i], points[3 * i + 1], points[3 * i + 2]];
const dot = (a: Vec, b: Vec) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

test("a dense fine fringe is indexed to each exposed head, trunk and branch carrier", () => {
  const portrait = buildBorageReferencePortrait({ precision: "float32" });
  const { carrier, heads, position, index, faceOwners, faceRoles, faceIds } = portrait;
  const hairs = buildBorageReferencePortraitBristles(portrait);
  const counters = [{ id: "trunk", region: "stem", minDensity: 45000, area: 0, roots: 0, sourceFaces: new Set<number>() }];
  const byOwner = new Map([["borage-reference-shoot/trunk", 1]]);
  const add = (id: string, region: string, minDensity: number) =>
    counters.push({ id, region, minDensity, area: 0, roots: 0, sourceFaces: new Set<number>() });
  for (const { id, childOwner, collarOwner } of carrier.attachments) {
    const group = add(`cyme:${id}`, "stem", 50000);
    byOwner.set(childOwner, group);
    if (collarOwner) byOwner.set(collarOwner, group);
  }
  for (const { id, owner, root } of carrier.pedicels) {
    const group = add(`pedicel:${id}`, "pedicel", 80000);
    byOwner.set(owner, group);
    byOwner.set(root.collarOwner, group);
  }
  const groups = new Uint16Array(faceIds.length);
  for (let f = 0; f < faceIds.length; f++) {
    const owner = faceOwners[f], group = byOwner.get(owner);
    if (!group) continue;
    const chart = faceIds[f].slice(owner.length + 3);
    if (chart.startsWith("wall/") || (faceRoles[f] === "cyme" && chart.startsWith("pedicel-seat/"))) groups[f] = group;
  }
  for (const { id, stage, faceStart, faceCount } of heads) {
    const mature = stage === "mature";
    const group = add(`head:${id}`, mature ? "calyx" : "bud", mature ? 200000 : 250000);
    for (let f = faceStart; f < faceStart + faceCount; f++) {
      const role = faceRoles[f];
      if ((mature ? role === "calyx" : role === "sepal-outer" || role === "sepal-rib")
          && faceIds[f].startsWith(`${faceOwners[f]}/f/outer/`)) groups[f] = group;
    }
  }

  const normal = (f: number) => {
    const a = at(position, index[3 * f]);
    return cross(sub(at(position, index[3 * f + 1]), a), sub(at(position, index[3 * f + 2]), a));
  };
  for (const [face, group] of groups.entries()) {
    if (group) counters[group - 1].area += 0.5 * Math.hypot(...normal(face));
  }
  const foliageOwners = new Set(carrier.foliage.map(({ owner }) => owner));
  for (const [i, face] of hairs.faceIndices.entries()) {
    if (foliageOwners.has(faceOwners[face])) continue; // Covered by the unchanged foliage gate.
    const group = groups[face];
    assert.ok(group, `${faceIds[face]} is not an exposed fringe carrier`);
    const counter = counters[group - 1];
    assert.equal(hairs.regions[i], counter.region);
    const weights = at(hairs.barycentric, i);
    const root = at(hairs.roots, i), bend = at(hairs.bends, i), tip = at(hairs.tips, i);
    assert.ok(weights.every((w) => w > 0) && weights[0] + weights[1] + weights[2] === 1,
      `${faceIds[face]} needs interior barycentrics`);
    const a = 3 * index[3 * face], b = 3 * index[3 * face + 1], c = 3 * index[3 * face + 2];
    for (let k = 0; k < 3; k++) {
      assert.equal(root[k], Math.fround(weights[0] * position[a + k] + weights[1] * position[b + k] + weights[2] * position[c + k]),
        `${faceIds[face]} root moved off its baked triangle`);
    }
    const enter = sub(bend, root), exit = sub(tip, bend), n = normal(face);
    assert.ok(dot(enter, n) > 0 && dot(exit, n) > 0, `${faceIds[face]} fringe must emerge from its own exterior`);
    const length = Math.hypot(...enter) + Math.hypot(...exit);
    assert.ok(hairs.radii[i] > 0 && hairs.radii[i] <= 0.055 * length, `${faceIds[face]} must carry a fine strand`);
    counter.roots++;
    counter.sourceFaces.add(face);
  }
  for (const { id, roots, area, minDensity, sourceFaces } of counters) {
    assert.ok(area > 0 && roots >= minDensity * area && sourceFaces.size >= 4,
      `${id} has insufficient rooted coverage: ${roots} roots per ${area} H² on ${sourceFaces.size} faces`);
  }
});
