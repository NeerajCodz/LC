import assert from "node:assert/strict";
import { test } from "node:test";
import { buildBorageOriginalCymeBracts } from "../../src/borage/first-cyme-bract/index.mjs";
import { buildBorageReferenceBristles } from "../../src/borage/reference-bristles/index.mjs";
import { cross, sub, type Vec } from "../../src/borage/rooted-fork/path.mjs";

const mesh = buildBorageOriginalCymeBracts();
const streams = ["referencePosition", "position", "index"] as const;
const identities = [
  "vertexIds", "vertexOwners", "faceIds", "faceOwners",
] as const;
const bytes = (view: Float64Array | Float32Array | Uint32Array | Uint16Array) =>
  Buffer.from(view.buffer, view.byteOffset, view.byteLength);
const inheritedBytes = streams.map((key) => Buffer.from(bytes(mesh[key])));
const inheritedIdentities = identities.map((key) => mesh[key].slice());
const bristles = buildBorageReferenceBristles(mesh);

const at = (p: Float32Array | Float64Array, i: number): Vec => [
  p[3 * i], p[3 * i + 1], p[3 * i + 2],
];
const dot = (a: Vec, b: Vec) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const length = (p: Vec) => Math.hypot(...p);

// Allowed charts of the inherited shell, not labels supplied by the bristle
// producer. Same-owner inner skins, rolls, temporary caps and reproductive
// tissue are deliberately absent from the exterior charts.
const exteriorCharts: ReadonlyMap<string, readonly RegExp[]> = new Map([
  ["stem", [
    /^borage-preview\/stalk\/0\/f\/(wall|distal|middle|upper-original)\//,
    /^borage-original\/subtending-shoot\/stem\/f\/wall\//,
    /^borage-fork\/collar\/0-[1-6]\/f\/wall\//,
  ]],
  ["pedicel", [/^borage-preview\/stalk\/[1-6]\/f\/wall\//]],
  ["calyx", [
    /^borage-original\/cluster\/[1-4]\/(calyx|sepal\/[0-4])\/f\/outer\//,
    /^borage-original\/cluster\/[2-4]\/receptacle\/f\/neck\//,
  ]],
  ["bud", [
    /^borage-original\/cluster\/5\/(calyx\/f\/outer|receptacle\/f\/(neck|outer))\//,
    /^borage-original\/cluster\/6\/(calyx\/sepal\/[0-4]\/f\/outer|receptacle\/f\/(mount|neck))\//,
  ]],
  ["bract", [/^borage-original\/cyme\/bract\/[0-2]\/f\/blade\//]],
  ["leaf", [
    /^borage-original\/lower-leaf\/0\/(blade\/f\/lamina|petiole\/f\/shaft)\//,
    /^borage-original\/subtending-shoot\/leaf-node\/f\/collar\//,
  ]],
]);

test("each root reconstructs on its rendered triangle and follows the authored strand profile", () => {
  const { roots, bends, tips, radii, faceIndices, barycentric, regions } = bristles;
  const count = faceIndices.length;
  const pedicelLengths: number[] = [], bladeLengths: number[] = [], bractLengths: number[] = [];
  assert.ok(faceIndices instanceof Uint32Array);
  for (const [key, data] of Object.entries({ roots, bends, tips, barycentric })) {
    assert.ok(data instanceof Float32Array, key);
    assert.equal(data.length, 3 * count, key);
  }
  assert.ok(radii instanceof Float32Array);
  assert.equal(radii.length, count);
  assert.equal(regions.length, count);

  for (let i = 0; i < count; i++) {
    const face = faceIndices[i];
    assert.ok(
      face < mesh.faceIds.length,
      `bristle ${i}: face ${face} is not on the carrier`,
    );
    const id = `${mesh.faceIds[face]} (bristle ${i})`;
    const j = 3 * face;
    const ia = mesh.index[j], ib = mesh.index[j + 1], ic = mesh.index[j + 2];
    const a = at(mesh.position, ia), b = at(mesh.position, ib), c = at(mesh.position, ic);
    const [u, v, w] = at(barycentric, i);
    assert.ok(u > 0 && v > 0 && w > 0, `${id}: weights do not support an interior point`);
    assert.ok(Math.abs(u + v + w - 1) <= 2 ** -23, `${id}: weights do not sum to one`);
    const root = at(roots, i);
    for (let axis = 0; axis < 3; axis++) {
      assert.equal(
        root[axis],
        Math.fround(u * a[axis] + v * b[axis] + w * c[axis]),
        `${id}: rendered root axis ${axis}`,
      );
    }

    const normal = cross(sub(b, a), sub(c, a));
    const a64 = at(mesh.referencePosition, ia);
    const referenceNormal = cross(
      sub(at(mesh.referencePosition, ib), a64),
      sub(at(mesh.referencePosition, ic), a64),
    );
    assert.ok(dot(normal, referenceNormal) > 0, `${id}: degenerate or flipped carrier`);
    const bend = at(bends, i);
    const first = sub(bend, root), second = sub(at(tips, i), bend);
    assert.ok(dot(first, normal) > 0 && dot(second, normal) > 0, `${id}: non-outward strand`);
    const firstLength = length(first), secondLength = length(second);
    assert.ok(firstLength < secondLength, `${id}: bend is not on the proximal part of the strand`);
    assert.ok(
      length(cross(first, second)) > 1e-3 * firstLength * secondLength,
      `${id}: straight or collapsed bend`,
    );
    const arclength = firstLength + secondLength;
    // Only the base radius is in the neutral curve record; the rendered tip
    // taper belongs to the sweep, not to these three centerline samples.
    const slenderness = arclength / radii[i];
    assert.ok(
      slenderness >= 19.9 && slenderness <= 34.1,
      `${id}: implausible authored length/base radius ${slenderness}`,
    );

    if (regions[i] === "pedicel") pedicelLengths.push(arclength);
    if (regions[i] === "bract") bractLengths.push(arclength);
    if (regions[i] === "leaf" && mesh.faceOwners[face] === "borage-original/lower-leaf/0/blade") {
      bladeLengths.push(arclength);
    }
  }
  function median(samples: number[], site: string) {
    assert.ok(samples.length > 0, `no length samples on ${site}`);
    samples.sort((a, b) => a - b);
    const mid = samples.length >> 1;
    return (samples[mid] + samples[samples.length - 1 - mid]) / 2;
  }
  const pedicelMedian = median(pedicelLengths, "pedicels");
  assert.ok(pedicelMedian > median(bractLengths, "bracts"), "pedicel bristles should typically outlength bract bristles");
  assert.ok(pedicelMedian > median(bladeLengths, "lower leaf blade"), "pedicel bristles should typically outlength blade bristles");
});

test("roots cover the existing shoots, all six pedicels and all exterior calyces without entering other tissues", () => {
  const used = new Set<string>();
  for (const [i, face] of bristles.faceIndices.entries()) {
    const id = mesh.faceIds[face], owner = mesh.faceOwners[face], region = bristles.regions[i];
    assert.ok(id?.startsWith(`${owner}/f/`), `bristle ${i}: inconsistent carrier identity ${id}`);
    assert.ok(exteriorCharts.get(region)?.some((chart) => chart.test(id)), `${id}: forbidden face for ${region}`);
    used.add(id);
  }

  const expected = [
    "borage-original/subtending-shoot/stem/f/wall/",
    ...["wall", "distal", "middle", "upper-original"].map((chart) => `borage-preview/stalk/0/f/${chart}/`),
    ...Array.from({ length: 6 }, (_, i) => `borage-preview/stalk/${i + 1}/f/wall/`),
    ...Array.from({ length: 4 }, (_, i) => `borage-original/cluster/${i + 1}/sepal/`),
    "borage-original/cluster/5/calyx/f/outer/",
    "borage-original/cluster/6/calyx/sepal/",
  ];
  for (const chart of expected) {
    let hits = 0;
    for (const id of used) {
      if (id.startsWith(chart) && ++hits === 2) break;
    }
    assert.equal(hits, 2, `missing roots on distinct exterior triangles in ${chart}`);
  }
});

test("replaying the fixed bristle field preserves the ordered output and inherited carrier bytes", () => {
  const replay = buildBorageReferenceBristles({ ...mesh });
  for (const key of ["roots", "bends", "tips", "radii", "faceIndices", "barycentric"] as const) {
    assert.ok(bytes(replay[key]).equals(bytes(bristles[key])), `changed replay ${key} bytes`);
  }
  assert.deepEqual(replay.regions, bristles.regions);
  streams.forEach((key, i) => {
    assert.ok(bytes(mesh[key]).equals(inheritedBytes[i]), `changed inherited ${key} bytes`);
  });
  identities.forEach((key, i) => {
    assert.deepEqual(mesh[key], inheritedIdentities[i], `changed inherited ${key}`);
  });
});
