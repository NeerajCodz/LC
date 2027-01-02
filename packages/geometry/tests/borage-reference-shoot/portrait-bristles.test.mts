import assert from "node:assert/strict";
import { test } from "node:test";
import { sampleBorageBristles, type BristleCarrier } from "../../src/borage/reference-bristles/index.mjs";
import { buildBorageReferencePortraitBristles } from "../../src/borage/reference-shoot/portrait-bristles.mjs";
import { buildBorageReferencePortrait } from "../../src/borage/reference-shoot/portrait.mjs";
import { cross, sub, type Vec } from "../../src/borage/rooted-fork/path.mjs";

const at = (points: Float32Array | Float64Array, i: number): Vec => [points[3 * i], points[3 * i + 1], points[3 * i + 2]];
const dot = (a: Vec, b: Vec) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

const portrait = buildBorageReferencePortrait({ precision: "float32" });
const { carrier, heads, position, index, faceOwners, faceRoles, faceIds } = portrait;
const hairs = buildBorageReferencePortraitBristles(portrait);

test("a dense fine fringe is indexed to each exposed head, trunk and branch carrier", () => {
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

test("adding the crown does not reseed any retained non-trunk organ", () => {
  const crown = carrier.attachments.find(({ id }) => id === "crown-left")!;
  // The trunk itself changes area at the new aperture and is resampled.
  const localOwners = new Set([carrier.trunk.owner, crown.childOwner, crown.collarOwner]);
  for (const { cymeId, owner, root } of carrier.pedicels) if (cymeId === crown.id) {
    localOwners.add(owner);
    localOwners.add(root.collarOwner);
  }
  for (const { cymeId, faceStart, faceCount } of heads) if (cymeId === crown.id) {
    for (let f = faceStart; f < faceStart + faceCount; f++) localOwners.add(faceOwners[f]);
  }
  const retained = faceOwners.flatMap((owner, f) => localOwners.has(owner) ? [] : [f]);
  const retainedIndex = new Uint32Array(3 * retained.length);
  for (const [i, f] of retained.entries()) {
    for (let k = 0; k < 3; k++) retainedIndex[3 * i + k] = index[3 * f + k];
  }
  const isolated = buildBorageReferencePortraitBristles({
    referencePosition: portrait.referencePosition, position, index: retainedIndex,
    faceIds: retained.map((f) => faceIds[f]), faceOwners: retained.map((f) => faceOwners[f]),
  });
  let i = 0;
  for (const [j, f] of hairs.faceIndices.entries()) {
    if (localOwners.has(faceOwners[f])) continue;
    assert.equal(f, retained[isolated.faceIndices[i]], "retained strand keeps its actual source face");
    assert.equal(hairs.regions[j], isolated.regions[i]);
    assert.equal(hairs.radii[j], isolated.radii[i]);
    for (const stream of ["roots", "bends", "tips", "barycentric"] as const) {
      for (let k = 0; k < 3; k++) assert.equal(hairs[stream][3 * j + k], isolated[stream][3 * i + k], `${faceIds[f]} ${stream}`);
    }
    i++;
  }
  assert.equal(i, isolated.faceIndices.length, "each pre-existing organ retains its seeded fringe");
});

test("lengthened buds reseat the calibrated fringe on the original exterior charts without thickening it", () => {
  // Keep the original physical calibration, but sample against the final
  // area. More area can gain roots; it does not change the strand style.
  type Profile = BristleCarrier & { guard: number };
  const shoulder: Profile = {
    charts: ["outer"], style: { region: "bud", density: 315000, minLength: 0.13, maxLength: 0.27, radiusScale: 0.56 },
    guard: 1.78,
  };
  const sepal: Profile = {
    charts: ["outer"], style: { region: "bud", density: 370000, minLength: 0.31, maxLength: 0.63, radiusScale: 0.56 },
    guard: 1.70,
  };
  const shaft: Profile = {
    charts: ["wall"], style: { region: "pedicel", density: 102000, minLength: 0.31, maxLength: 0.64, radiusScale: 0.73 },
    guard: 1.75,
  };
  const profiles = new Map<string, Profile>();
  for (const id of ["middle-right-under-arc", "lower-left-rear-drop", "upper-left-splayed-tip"]) {
    const head = heads.find((head) => head.id === id)!;
    const pedicel = carrier.pedicels.find((pedicel) => pedicel.id === id)!;
    profiles.set(pedicel.owner, shaft);
    profiles.set(pedicel.root.collarOwner, shaft);
    const calyx = `${head.owner}/borage-reference-head/young/calyx`;
    profiles.set(calyx, shoulder);
    for (let k = 0; k < 5; k++) profiles.set(`${calyx}/sepal/${k}`, sepal);
  }

  // Isolate the two edited organs and the unchanged upper and shaft controls
  // by owner, while retaining their original vertex indices and chart IDs.
  const faces: number[] = [];
  for (let f = 0; f < faceOwners.length; f++) if (profiles.has(faceOwners[f])) faces.push(f);
  const isolatedIndex = new Uint32Array(3 * faces.length);
  for (const [i, f] of faces.entries()) {
    for (let k = 0; k < 3; k++) isolatedIndex[3 * i + k] = index[3 * f + k];
  }
  const expected = sampleBorageBristles({
    referencePosition: portrait.referencePosition, position, index: isolatedIndex,
    faceOwners: faces.map((f) => faceOwners[f]), faceIds: faces.map((f) => faceIds[f]),
  }, (owner) => profiles.get(owner));

  let sample = 0;
  for (const [i, face] of hairs.faceIndices.entries()) {
    const profile = profiles.get(faceOwners[face]);
    if (!profile) continue;
    const label = faceIds[face];
    assert.equal(face, faces[expected.faceIndices[sample]], `${label} retains its seeded exterior ownership`);
    assert.equal(hairs.radii[i], expected.radii[sample], `${label} retains its calibrated physical radius`);
    assert.equal(hairs.regions[i], expected.regions[sample]);
    const weights = at(expected.barycentric, sample);
    assert.deepEqual(at(hairs.barycentric, i), weights, `${label} retains its interior sample weights`);
    const root = at(expected.roots, sample);
    assert.deepEqual(at(hairs.roots, i), root, `${label} is seated at its baked triangle point`);

    // Sparse guards stretch both original path legs equally without changing
    // the tangent direction; do not stretch the paths along the bud axis.
    const bits = Math.imul(weights[0] * 0x100000, 0x9e3779b1) ^ Math.imul(weights[1] * 0x100000, 0x85ebca77);
    const draw = (bits >>> 0) / 0x100000000;
    const stretch = draw < 0.075 ? profile.guard - 0.15 * draw / 0.075 : 1;
    for (let k = 0; k < 3; k++) {
      const bend = root[k] + (expected.bends[3 * sample + k] - root[k]) * stretch;
      const tip = root[k] + (expected.tips[3 * sample + k] - root[k]) * stretch;
      assert.equal(hairs.bends[3 * i + k], Math.fround(bend), `${label} retains its calibrated bend`);
      assert.equal(hairs.tips[3 * i + k], Math.fround(tip), `${label} retains its calibrated tip`);
    }
    sample++;
  }
  assert.equal(sample, expected.faceIndices.length, "every density-calibrated root must remain present");
});
