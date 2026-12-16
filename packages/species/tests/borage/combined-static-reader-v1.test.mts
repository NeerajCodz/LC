import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { test } from "node:test";
import { buildBorageFifthYoungIncludedCorolla } from "../../../geometry/src/borage/fifth-young-included-corolla/index.mjs";
import { buildBorageFifthYoungAndroecium } from "../../../geometry/src/borage/fifth-young-androecium/index.mjs";
import { buildBorageSixthYoungPads } from "../../../geometry/src/borage/sixth-young-pads/index.mjs";
import { readBorageCombinedStaticV1 } from "../../src/borage/combined-static-reader-v1.mjs";
import { readBorageOriginalStatic } from "../../src/borage/original-static-reader.mjs";

const source = buildBorageFifthYoungAndroecium();
const prior = buildBorageFifthYoungIncludedCorolla();
const oldReader = readBorageOriginalStatic(prior);
type Input = Parameters<typeof readBorageCombinedStaticV1>[0];
// The caller builds and verifies the real historical producer independently.
function anchorJson(a: unknown): string {
  if (Array.isArray(a)) return "[" + a.map(anchorJson).join(",") + "]";
  if (a && typeof a === "object") {
    const r = a as Record<string, unknown>;
    return (
      "{" +
      Object.keys(r)
        .sort()
        .map((k) => JSON.stringify(k) + ":" + anchorJson(r[k]))
        .join(",") +
      "}"
    );
  }
  if (typeof a === "number") {
    assert.ok(Number.isFinite(a));
    return Object.is(a, -0) ? "-0" : String(a);
  }
  const value = JSON.stringify(a);
  assert.equal(typeof value, "string");
  return value;
}
const streams = new Set([
  "index",
  "position",
  "referencePosition",
  "vertexIds",
  "vertexOwners",
  "faceIds",
  "faceOwners",
]);
const anchor = anchorJson({
  manifest: oldReader.manifest,
  descriptors: Object.fromEntries(
    Object.entries(prior).filter(([k]) => !streams.has(k)),
  ),
  vertexIds: prior.vertexIds,
  vertexOwners: prior.vertexOwners,
  faceIds: prior.faceIds,
  faceOwners: prior.faceOwners,
});
const read = (x: unknown) => readBorageCombinedStaticV1(x as Input, anchor);
const sha = (x: Buffer | string) =>
  createHash("sha256").update(x).digest("hex");
const bytes = (v: Float64Array | Float32Array | Uint16Array) =>
  Buffer.from(v.buffer, v.byteOffset, v.byteLength);
const c5 = "borage-original/cluster/5";
const c6 = "borage-original/cluster/6";
const stalk = c5 + "/young-androecium/0/stalk";
const head = c5 + "/young-androecium/0/paired-head";
const pad = c6 + "/immature-staminal-pad/0";
const vIndex = new Map(source.vertexIds.map((id, i) => [id, i]));
const fIndex = new Map(source.faceIds.map((id, i) => [id, i]));

test("combined static V1 gives real all-role typed queries, current bounds, and the exact three packed streams", () => {
  const result = read(source);
  const { manifest, mesh } = result;
  assert.deepEqual(result.proof, {
    historicalAnchorSha256:
      "e33e641be5fda08662cd978350f938d489b771206f4b4a05a4409df7651a79d8",
    sourceSha256:
      "752d3317a2a96ff80d3c61a348e8174bc22b79559a57b221ef9bfc658e36a3fb",
    manifestSha256:
      "e3307501f53e6f93b99ee33730ab7cb5391741d8052340a96ae6b39f551e2577",
  });
  assert.equal(manifest.schema, "lc.borage.combined-static/v1");
  assert.deepEqual(manifest.counts, {
    vertices: 46992,
    edges: 140970,
    faces: 93980,
    clusters: 7,
    owners: 187,
    welds: 40,
    retiredFaces: 88,
  });
  assert.equal(manifest.datum.metersPerUnit, null);
  assert.equal(manifest.datum.physicalRoot, null);
  assert.equal(manifest.datum.coordinateSpace, "borage-head-local");
  assert.deepEqual(
    [
      sha(bytes(mesh.referencePosition)),
      sha(bytes(mesh.position)),
      sha(bytes(mesh.index)),
    ],
    [
      "548171abf8fcaebca650c192d3e952e81a0cfc3b22ad01f2bdc4b3d01ccaf92f",
      "f14a64b624831934719031e28196cfa9d45f9fd980e84ea5d4bb3f96554c85d8",
      "d1b498c592e1f047d25e097b49cfaf0ba9a5aef243a181bc6598a2c25d1a66d0",
    ],
  );
  for (const [id, role, clusterId, vertices, faces] of [
    [stalk, "young-staminal-stalk", c5, 18, 36],
    [head, "young-staminal-paired-head", c5, 85, 174],
    [pad, "immature-staminal-pad", c6, 49, 102],
  ] as const) {
    const node = result.node(id);
    assert.ok(node?.kind === "surface");
    assert.equal(node.role, role);
    assert.equal(node.clusterId, clusterId);
    assert.equal(node.ownedVertexCount, vertices);
    assert.equal(node.faceCount, faces);
    const indices = result.faceIds(id);
    assert.equal(indices?.length, faces);
    assert.ok(Object.isFrozen(indices));
    for (const face of indices!) {
      assert.equal(result.face(face)?.role, role);
      assert.equal(result.face(face)?.sourceOwnerId, id);
    }
    assert.ok(result.faceIds(clusterId)?.includes(indices![0]!));
    assert.ok(Object.isFrozen(node.bounds.min));
    const actual = vIndex.get(node.sample.vertexId)!;
    assert.deepEqual(
      node.sample.position,
      Array.from(source.referencePosition.subarray(3 * actual, 3 * actual + 3)),
    );
  }
  assert.ok(manifest.clusters[5]?.stage.includes("stalks"));
  assert.ok(manifest.clusters[6]?.stage.includes("pads"));
  assert.equal(
    manifest.surfaces.find((x) => x.id === c5 + "/young-corolla/return")
      ?.faceCount,
    676,
  );
  assert.equal(
    manifest.surfaces.find((x) => x.id === c6 + "/corolla")?.faceCount,
    3032,
  );
  const bySource = new Map(
    manifest.surfaces.map((row) => [row.sourceOwnerId, row]),
  );
  const assigned = new Set(
    manifest.surfaces.flatMap((row) => result.faceIds(row.id)!),
  );
  assert.equal(assigned.size, 93980);
  for (const [i, id] of source.faceIds.entries()) {
    const face = result.face(id);
    const owner = bySource.get(source.faceOwners[i]!);
    assert.ok(face && owner && assigned.has(id));
    assert.equal(face.ownerId, owner.id);
    assert.equal(face.clusterId, owner.clusterId);
    assert.equal(face.faceIndex, i);
    if (i % 997 === 0)
      assert.deepEqual(
        face.vertexIds,
        Array.from(
          source.index.subarray(3 * i, 3 * i + 3),
          (v) => source.vertexIds[v],
        ),
      );
  }
  assert.equal(result.node("borage-preview/stalk/1"), undefined);
  assert.equal(result.face("not-a-face"), undefined);
});

test("preserves live inherited welds and both floors/caps, with actual six-edge new rings and 88 retired identities", () => {
  const result = read(source);
  const { manifest } = result;
  assert.deepEqual(manifest.welds.slice(0, 25), oldReader.manifest.welds);
  assert.deepEqual(
    manifest.welds.map((x) => x.rimVertexIds.length),
    [...Array<number>(25).fill(24), ...Array<number>(15).fill(6)],
  );
  for (const weld of manifest.welds) {
    assert.equal(result.weld(weld.id), weld);
    assert.ok(Object.isFrozen(weld.rimVertexIds));
    for (const owner of weld.owners) assert.ok(result.node(owner));
  }
  assert.equal(result.weld("unregistered-weld"), undefined);
  assert.equal(
    manifest.youngStructures.fifth.sourceClusterId,
    "borage-preview/cluster/5",
  );
  assert.deepEqual(Object.keys(manifest.youngStructures.sixth), ["pads"]);
  const first = source.fifthYoungAndroecium.stamens[0]!;
  const newborn = manifest.youngStructures.fifth.stamens[0]!;
  assert.deepEqual(
    newborn.stalkRows.at(-1),
    first.stalk.at(-1)!.map((i) => source.vertexIds[i]),
  );
  assert.equal(newborn.stalkRows.at(-1)?.length, 6);
  assert.equal(
    manifest.youngStructures.sixth.pads[0]?.crestVertexId,
    source.vertexIds[source.sixthYoungPads.pads[0]!.crest],
  );
  assert.deepEqual(manifest.ports, oldReader.manifest.ports);
  for (const p of manifest.ports)
    for (const id of p.faceIds)
      assert.equal(result.face(id)?.kind, "construction-cap");
  assert.equal(manifest.floors.length, 2);
  for (const floor of manifest.floors) {
    assert.equal(floor.faceIds.length, 24);
    for (const id of floor.faceIds)
      assert.equal(result.face(id)?.kind, "chamber-floor");
  }
  const actualReplaced = prior.faceIds.flatMap((old, i) =>
    source.faceIds[i] === old
      ? []
      : [{ retiredFaceId: old, liveFaceId: source.faceIds[i]! }],
  );
  assert.equal(actualReplaced.length, 40);
  for (const row of [
    ...actualReplaced,
    ...oldReader.manifest.fifthLiningReplacements,
  ]) {
    const replacement = result.retiredFace(row.retiredFaceId);
    assert.equal(replacement?.liveFaceId, row.liveFaceId);
    assert.ok(result.face(row.liveFaceId));
    assert.equal(result.face(row.retiredFaceId), undefined);
  }
});

test("same value snapshots in ordinary, separate nonzero-offset ranges retain the exact proof and isolate copy edits", () => {
  const input = {
    ...structuredClone(source),
    referencePosition: new Float64Array(
      new ArrayBuffer(source.referencePosition.byteLength + 16),
      8,
      source.referencePosition.length,
    ),
    position: new Float32Array(
      new ArrayBuffer(source.position.byteLength + 16),
      4,
      source.position.length,
    ),
    index: new Uint16Array(
      new ArrayBuffer(source.index.byteLength + 16),
      2,
      source.index.length,
    ),
  };
  input.referencePosition.set(source.referencePosition);
  input.position.set(source.position);
  input.index.set(source.index);
  const direct = read(source),
    again = read(input);
  assert.deepEqual(again.proof, direct.proof);
  assert.deepEqual(again.manifest, direct.manifest);
  const id = input.faceIds[0]!,
    face = again.face(id);
  input.faceOwners[0] = pad;
  input.vertexIds[input.index[0]!] = "changed";
  input.index[0] = 42;
  input.referencePosition[0] = 1;
  input.position[0] = 1;
  assert.deepEqual(again.face(id), face);
  assert.deepEqual(again.mesh.index, direct.mesh.index);
  assert.deepEqual(again.mesh.position, direct.mesh.position);
  assert.deepEqual(again.mesh.referencePosition, direct.mesh.referencePosition);
  again.mesh.index[0] = 31;
  again.mesh.position[0] = 19;
  assert.deepEqual(again.face(id), face);
  assert.equal(source.index[0], direct.mesh.index[0]);
  assert.equal(source.position[0], direct.mesh.position[0]);
});

test("versions are explicit: historical alone still passes its own digest while old, pad-only, and extra future data do not enter V1", () => {
  const intermediate = buildBorageSixthYoungPads();
  assert.equal(
    sha(JSON.stringify(oldReader.manifest)),
    "72377a7a7f3f5222be368df6dd302e111c54072421c241932b184088b6aa05a4",
  );
  for (const x of [intermediate, source])
    assert.throws(
      () => readBorageOriginalStatic(x),
      /unknown vertex owner .*immature-staminal-pad/,
    );
  assert.throws(() => read(prior), /packed snapshot|count/);
  assert.throws(() => read(intermediate), /packed snapshot|count/);
  assert.throws(
    () => read({ ...source, futureCalyx: { version: 1 } }),
    /snapshot.*fields/,
  );
});

test("input ownership refuses alias and SharedArrayBuffer; it preserves finite cast and sign bits", () => {
  const buffer = new ArrayBuffer(
    source.referencePosition.byteLength + source.position.byteLength,
  );
  const referencePosition = new Float64Array(
    buffer,
    0,
    source.referencePosition.length,
  );
  const position = new Float32Array(
    buffer,
    referencePosition.byteLength,
    source.position.length,
  );
  referencePosition.set(source.referencePosition);
  position.set(source.position);
  assert.throws(
    () => read({ ...source, referencePosition, position }),
    /separate ordinary backing/,
  );
  const shared = new Uint16Array(
    new SharedArrayBuffer(source.index.byteLength),
  );
  shared.set(source.index);
  assert.throws(() => read({ ...source, index: shared }), /ordinary/);
  const bad = source.position.slice();
  bad[2] = NaN;
  assert.throws(() => read({ ...source, position: bad }), /Float32 cast/);
  // This real donor has no exact zero coordinates. Start with its smallest
  // magnitude coordinate when inserting explicit mismatched/matched zeros.
  const j = source.referencePosition.reduce(
    (best, x, i, values) => (Math.abs(x) < Math.abs(values[best]!) ? i : best),
    0,
  );
  const f64 = source.referencePosition.slice(),
    f32 = source.position.slice();
  f64[j] = -0;
  f32[j] = 0;
  assert.throws(
    () => read({ ...source, referencePosition: f64, position: f32 }),
    /Float32 cast/,
  );
  f32[j] = -0;
  assert.throws(
    () => read({ ...source, referencePosition: f64, position: f32 }),
    /snapshot (?:digest|bytes)/,
  );
  const ulp = source.referencePosition.slice(),
    view = new DataView(ulp.buffer);
  const p = source.referencePosition.findIndex((x) => x > 0.00001);
  view.setBigUint64(p * 8, view.getBigUint64(p * 8, true) + 1n, true);
  assert.notEqual(ulp[p], source.referencePosition[p]);
  assert.equal(Math.fround(ulp[p]!), source.position[p]);
  assert.throws(
    () => read({ ...source, referencePosition: ulp }),
    /snapshot (?:digest|bytes)/,
  );
});

test("rejects duplicate/dangling/orientation and reordered canonical data without changing ordinary custody", () => {
  const vertices = source.vertexIds.slice();
  vertices[1] = vertices[0]!;
  assert.throws(
    () => read({ ...source, vertexIds: vertices }),
    /duplicate vertex/,
  );
  const faces = source.faceIds.slice();
  faces[1] = faces[0]!;
  assert.throws(() => read({ ...source, faceIds: faces }), /duplicate face/);
  const index = source.index.slice();
  index[0] = 46992;
  assert.throws(() => read({ ...source, index }), /dangling|range/);
  index.set(source.index.subarray(0, 3));
  [index[1], index[2]] = [index[2]!, index[1]!];
  assert.throws(
    () => read({ ...source, index }),
    /opposite|direction|snapshot digest/,
  );
  index.set([source.index[1]!, source.index[2]!, source.index[0]!]);
  assert.throws(() => read({ ...source, index }), /snapshot digest/);
  const own = source.faceOwners.slice(),
    ids = source.faceIds.slice();
  const at = own.indexOf(stalk);
  own[at] = head;
  ids[at] = head + "/f/reclassified";
  assert.throws(
    () => read({ ...source, faceOwners: own, faceIds: ids }),
    /owner|snapshot digest|weld/,
  );
  const reordered = source.index.slice();
  const a = reordered.slice(0, 3);
  reordered.copyWithin(0, 3, 6);
  reordered.set(a, 3);
  const reorderedIds = source.faceIds.slice();
  const reorderedOwners = source.faceOwners.slice();
  [reorderedIds[0], reorderedIds[1]] = [source.faceIds[1]!, source.faceIds[0]!];
  [reorderedOwners[0], reorderedOwners[1]] = [
    source.faceOwners[1]!,
    source.faceOwners[0]!,
  ];
  assert.throws(
    () =>
      read({
        ...source,
        index: reordered,
        faceIds: reorderedIds,
        faceOwners: reorderedOwners,
      }),
    /canonical|owner|snapshot digest/,
  );
});

test("dense required descriptors, true floor ownership, and the actual prior slots cannot be spoofed", () => {
  const oldSlots = prior.faceIds.flatMap((id, i) =>
    source.faceIds[i] === id ? [] : [i],
  );
  assert.equal(oldSlots.length, 40);
  const stale = oldSlots[0]!;
  const ids = source.faceIds.slice(),
    owners = source.faceOwners.slice();
  ids[stale] = prior.faceIds[stale]!;
  owners[stale] = prior.faceOwners[stale]!;
  assert.throws(
    () => read({ ...source, faceIds: ids, faceOwners: owners }),
    /retired|weld|owner|snapshot digest/,
  );
  const f = source.fifthYoungAndroecium,
    p = source.sixthYoungPads;
  const pads = p.pads.slice();
  delete pads[1];
  const moved = p.pads.map((row, i) => (i === 0 ? { ...row, sector: 7 } : row));
  const wrong = f.stamens.map((row, i) =>
    i === 0 ? { ...row, rim: row.rim.slice().reverse() } : row,
  );
  for (const x of [
    {
      ...source,
      fifthYoungAndroecium: {
        ...f,
        sourceClusterId: "borage-preview/cluster/6",
      },
    },
    { ...source, fifthYoungAndroecium: { ...f, stamens: wrong } },
    { ...source, fifthYoungAndroecium: { stamens: f.stamens } },
    { ...source, sixthYoungPads: { pads } },
    { ...source, sixthYoungPads: { pads: moved } },
    {
      ...source,
      sixthYoungPads: { ...p, sourceClusterId: "borage-preview/cluster/6" },
    },
    {
      ...source,
      youngBudFifth: {
        ...source.youngBudFifth,
        floor: {
          ...source.youngBudFifth.floor,
          center: source.sixthYoungBud.proofFloor.center,
        },
      },
    },
    {
      ...source,
      sixthYoungPads: {
        pads: p.pads.map((row, i) =>
          i === 0 ? { ...row, crest: row.rim[0] } : row,
        ),
      },
    },
  ])
    assert.throws(() => read(x), /descriptor|weld|floor|snapshot digest/);
  let invoked = 0;
  const invalid = {
    ...source,
    sixthYoungPads: {
      get pads() {
        invoked++;
        return p.pads;
      },
    },
  };
  assert.throws(() => read(invalid), /own data|descriptor/);
  assert.equal(invoked, 0);
  assert.ok(fIndex.has(source.faceIds[stale]!));
});

test("an equal-count geometry copy cannot resurrect a retired cap or collapse a finite triangle", () => {
  const floor = oldReader.manifest.ports[0]!;
  const original = fIndex.get(floor.faceIds[0]!)!;
  const ids = source.faceIds.slice();
  ids[original] = floor.ownerId + "/f/cap/retired-check";
  assert.throws(
    () => read({ ...source, faceIds: ids }),
    /retired construction cap/,
  );
  const positions = source.referencePosition.slice();
  const render = source.position.slice();
  const a = source.index[3 * original]!;
  const b = source.index[3 * original + 1]!;
  for (let k = 0; k < 3; k++) {
    positions[3 * a + k] = positions[3 * b + k]!;
    render[3 * a + k] = render[3 * b + k]!;
  }
  assert.throws(
    () => read({ ...source, referencePosition: positions, position: render }),
    /degenerate triangle/,
  );
});

test("caller-supplied historical proof has exact length and content, not delegated executable authority", () => {
  const poisoned = anchor.replace('"cyme-axis"', '"cyme-ax1s"');
  assert.notEqual(poisoned, anchor);
  assert.equal(Buffer.byteLength(poisoned), Buffer.byteLength(anchor));
  assert.throws(
    () => readBorageCombinedStaticV1(source, poisoned),
    /historical anchor/,
  );
  assert.throws(
    () => readBorageCombinedStaticV1(source, anchor.slice(1)),
    /historical anchor/,
  );
  let invoked = 0;
  const wrong = (() => {
    invoked++;
    return anchor;
  }) as unknown as string;
  assert.throws(
    () => readBorageCombinedStaticV1(source, wrong),
    /historical anchor/,
  );
  assert.equal(invoked, 0);
});
