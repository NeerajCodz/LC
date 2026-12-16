import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import test from "node:test";
import { buildBorageFifthYoungIncludedCorolla } from "../../../geometry/src/borage/fifth-young-included-corolla/index.mjs";
import { buildBorageSixthYoungBud } from "../../../geometry/src/borage/sixth-young-bud/index.mjs";
import {
  readBorageOriginalStatic,
  type BorageOriginalStaticInput,
} from "../../src/borage/original-static-reader.mjs";

const source = buildBorageFifthYoungIncludedCorolla();
const original = "borage-original";
const cluster = (n: number) => original + "/cluster/" + n;
const stalk = (n: number) => "borage-preview/stalk/" + n;
const fifth = cluster(5);
const lining = fifth + "/receptacle/lining";
const floor = fifth + "/receptacle/chamber-floor";
const corolla = fifth + "/young-corolla";
const retired = lining + "/f/inner/21/";

function digest() {
  const { referencePosition, position, index, ...metadata } = source;
  const hash = createHash("sha256");
  for (const a of [referencePosition, position, index])
    hash.update(new Uint8Array(a.buffer, a.byteOffset, a.byteLength));
  return hash.update(JSON.stringify(metadata)).digest("hex");
}

test("reads the actual four mature and two young outer clusters without relabeling the source", () => {
  const reader = readBorageOriginalStatic(source);
  const { datum, clusters, surfaces } = reader.manifest;
  assert.equal(
    createHash("sha256").update(JSON.stringify(reader.manifest)).digest("hex"),
    "72377a7a7f3f5222be368df6dd302e111c54072421c241932b184088b6aa05a4",
  );
  assert.deepEqual(datum, {
    coordinateSpace: "borage-head-local",
    units: "legacy-authored-units-unresolved",
    metersPerUnit: null,
    physicalRoot: null,
  });
  assert.deepEqual(
    clusters.map(({ id, stage }) => [id, stage]),
    [
      [cluster(0), "cyme"],
      [cluster(1), "mature-static"],
      [cluster(2), "mature-static"],
      [cluster(3), "mature-static"],
      [cluster(4), "mature-static"],
      [cluster(5), "young-outer-static"],
      [cluster(6), "young-outer-static"],
    ],
  );
  assert.equal(reader.mesh.position.length / 3, 46_232);
  assert.equal(reader.mesh.index.length / 3, 92_460);
  assert.equal(surfaces.length, 172);
  assert.equal(surfaces.length, new Set(source.faceOwners).size);
  assert.equal(
    surfaces.reduce((n, row) => n + row.faceCount, 0),
    source.faceIds.length,
  );
  assert.equal(new Set(surfaces.map((row) => row.id)).size, surfaces.length);
  for (const row of [...clusters, ...surfaces]) {
    assert.equal(reader.node(row.id), row);
    assert.ok(Object.isFrozen(row));
    assert.ok(Object.isFrozen(row.bounds.min));
    assert.ok(Object.isFrozen(row.sample.position));
    assert.equal(reader.faceIds(row.id)?.length, row.faceCount);
    assert.ok(row.faceCount > 0);
    const v = source.vertexIds.indexOf(row.sample.vertexId);
    assert.ok(v >= 0);
    assert.deepEqual(
      row.sample.position,
      Array.from(source.referencePosition.subarray(v * 3, v * 3 + 3)),
    );
    for (let axis = 0; axis < 3; axis++) {
      assert.ok(row.bounds.min[axis] <= row.sample.position[axis]);
      assert.ok(row.sample.position[axis] <= row.bounds.max[axis]);
    }
  }
  const offsets = new Map(source.faceIds.map((id, i) => [id, i]));
  for (let i = 1; i <= 6; i++) {
    const c = clusters[i];
    const actualFaces = reader.faceIds(c.id);
    assert.ok(actualFaces);
    const min = [Infinity, Infinity, Infinity];
    const max = [-Infinity, -Infinity, -Infinity];
    for (const id of actualFaces) {
      assert.ok(
        id.startsWith(c.id + "/") ||
          id.startsWith(stalk(i) + "/f/") ||
          id.startsWith("borage-fork/collar/0-" + i + "/f/"),
      );
      const f = 3 * offsets.get(id)!;
      for (const v of source.index.subarray(f, f + 3))
        for (let axis = 0; axis < 3; axis++) {
          const x = source.referencePosition[3 * v + axis];
          min[axis] = Math.min(min[axis], x);
          max[axis] = Math.max(max[axis], x);
        }
    }
    assert.deepEqual(c.bounds, { min, max });
    assert.equal(c.sourceClusterId, "borage-preview/cluster/" + i);
    assert.equal(c.carrierId, c.id + "/pedicel");
    assert.ok(c.root && c.root.axisT > 0 && c.root.axisT < 1);
    const carrier = surfaces.find(({ id }) => id === c.carrierId);
    assert.equal(carrier?.sourceOwnerId, stalk(i));
    assert.equal(carrier?.role, "pedicel");
    assert.ok(c.surfaceIds.some((id) => id.endsWith("/calyx")));
    assert.ok(reader.faceIds(c.id)?.some((id) => id.startsWith(c.id + "/")));
    if (i < 5) {
      for (const role of [
        "petal",
        "faucal-scale",
        "filament",
        "anther",
        "ovary-lobe",
        "style",
        "stigma",
      ])
        assert.ok(
          c.roles.some((entry) => entry.role === role),
          c.id + ":" + role,
        );
    }
  }
  const fifthRoles = clusters[5].roles.filter(({ role }) =>
    role.startsWith("young-corolla"),
  );
  assert.deepEqual(fifthRoles, [
    { role: "young-corolla-lip", faceCount: 672 },
    { role: "young-corolla-outer", faceCount: 600 },
    { role: "young-corolla-return", faceCount: 696 },
  ]);
  for (const bud of clusters.slice(5))
    assert.ok(
      !bud.roles.some(({ role }) =>
        [
          "stigma",
          "style",
          "ovary-lobe",
          "anther",
          "filament",
          "faucal-scale",
        ].includes(role),
      ),
    );
  assert.ok(clusters[6].roles.some(({ role }) => role === "young-corolla"));
  assert.equal(clusters[1].frame, null);
  assert.equal(
    clusters[6].frame?.sourceNod,
    source.sixthYoungBud.frame.sourceNod,
  );
  assert.equal(reader.node(stalk(1)), undefined);
  assert.equal(reader.faceIds(original + "/absent"), undefined);
  assert.ok(surfaces.every((row) => row.tissue === undefined));
  assert.ok(!("instanceGroups" in reader.manifest));
});

test("retains exact isolated typed values and one role and cluster per real face, including non-flower caps", () => {
  const reader = readBorageOriginalStatic(source);
  for (const key of ["referencePosition", "position", "index"] as const) {
    assert.notStrictEqual(reader.mesh[key], source[key]);
    assert.deepEqual(reader.mesh[key], source[key]);
  }
  const bySource = new Map(
    reader.manifest.surfaces.map((row) => [row.sourceOwnerId, row]),
  );
  const caps = new Set<string>();
  for (const [i, faceId] of source.faceIds.entries()) {
    const expected = bySource.get(source.faceOwners[i]);
    assert.ok(expected, faceId);
    const face = reader.face(faceId);
    assert.ok(face, faceId);
    assert.equal(face.faceIndex, i);
    assert.equal(face.ownerId, expected.id);
    assert.equal(face.clusterId, expected.clusterId);
    assert.equal(face.role, expected.role);
    if (face.kind === "construction-cap") caps.add(faceId);
    if (i % 997 === 0)
      assert.deepEqual(
        face.vertexIds,
        Array.from(
          source.index.subarray(3 * i, 3 * i + 3),
          (v) => source.vertexIds[v],
        ),
      );
  }
  assert.equal(reader.face(stalk(6) + "/f/cap/young/0"), undefined);
  assert.equal(caps.size, 48);
  assert.deepEqual(
    reader.manifest.ports.map(({ id, status }) => [id, status]),
    [
      [original + "/port/base", "retained-construction-cap"],
      [original + "/port/terminal", "retained-construction-cap"],
    ],
  );
  for (const port of reader.manifest.ports) {
    assert.equal(port.rimVertexIds.length, 24);
    assert.ok(port.faceIds.every((id) => caps.has(id)));
    assert.equal(reader.face(port.faceIds[0])?.clusterId, cluster(0));
  }
});

test("resolves actual welded carriers, lower petiole and blade, and both young chamber floor seams", () => {
  const reader = readBorageOriginalStatic(source);
  const seams = new Map(
    reader.manifest.welds.map((record) => [record.id, record]),
  );
  assert.equal(seams.size, 25);
  const incl = source.fifthIncludedCorolla;
  const outer = seams.get(fifth + "/weld/included-corolla-outer");
  const inner = seams.get(fifth + "/weld/chamber-floor");
  assert.deepEqual(outer?.owners, [lining, corolla + "/outer"]);
  assert.deepEqual(inner?.owners, [corolla + "/return", floor]);
  assert.deepEqual(
    outer?.rimVertexIds,
    incl.mount.outer.map((v) => source.vertexIds[v]),
  );
  assert.deepEqual(
    inner?.rimVertexIds,
    incl.mount.inner.map((v) => source.vertexIds[v]),
  );
  for (let i = 1; i <= 6; i++) {
    const joint = seams.get(cluster(i) + "/weld/mount");
    assert.ok(joint);
    assert.equal(joint.owners[0], cluster(i) + "/pedicel");
    assert.equal(
      joint.owners[1],
      cluster(i) + (i === 1 ? "/calyx" : "/receptacle"),
    );
    assert.ok(
      joint.rimVertexIds.every((id) => id.startsWith(stalk(i) + "/v/")),
    );
    assert.ok(reader.node(joint.owners[1]));
  }
  const blade = original + "/lower-leaf/0/blade";
  const attach = seams.get(original + "/weld/blade-root");
  assert.equal(attach?.owners[1], blade);
  assert.deepEqual(
    attach?.rimVertexIds,
    source.basalLeaf.bladeRings[0].map((v) => source.vertexIds[v]),
  );
  assert.ok(reader.faceIds(blade)?.every((id) => id.startsWith(blade + "/f/")));
  for (const [i, proof] of [
    [5, source.youngBudFifth.floor],
    [6, source.sixthYoungBud.proofFloor],
  ] as const) {
    const floor = seams.get(cluster(i) + "/weld/chamber-floor");
    assert.deepEqual(
      floor?.rimVertexIds,
      proof.rim.map((v) => source.vertexIds[v]),
    );
    assert.ok(
      source.vertexIds[proof.center].startsWith(cluster(i) + "/receptacle/"),
    );
  }
});

test("the manifest is deterministic even when unrelated faces are reordered; source bytes remain unchanged", () => {
  const before = digest();
  const a = readBorageOriginalStatic(source);
  const faces = source.faceIds.slice();
  const owners = source.faceOwners.slice();
  const index = source.index.slice();
  const last = faces.indexOf(corolla + "/outer/f/band/0/0");
  assert.ok(last > 0);
  [faces[0], faces[last]] = [faces[last], faces[0]];
  [owners[0], owners[last]] = [owners[last], owners[0]];
  const first = index.slice(0, 3);
  index.copyWithin(0, 3 * last, 3 * last + 3);
  index.set([first[1], first[2], first[0]], 3 * last);
  const b = readBorageOriginalStatic({
    ...source,
    faceIds: faces,
    faceOwners: owners,
    index,
  });
  assert.equal(JSON.stringify(a.manifest), JSON.stringify(b.manifest));
  assert.equal(a.face(source.faceIds[0])?.faceIndex, 0);
  assert.equal(b.face(source.faceIds[0])?.faceIndex, last);
  assert.deepEqual(a.faceIds(cluster(6)), b.faceIds(cluster(6)));
  assert.equal(digest(), before);
});

test("rejects duplicate stable face and vertex IDs and unknown or mislabeled owners", () => {
  const faceIds = source.faceIds.slice();
  faceIds[1] = faceIds[0];
  assert.throws(
    () => readBorageOriginalStatic({ ...source, faceIds }),
    /duplicate face/,
  );
  const vertexIds = source.vertexIds.slice();
  vertexIds[1] = vertexIds[0];
  assert.throws(
    () => readBorageOriginalStatic({ ...source, vertexIds }),
    /duplicate vertex/,
  );
  const faceOwners = source.faceOwners.slice();
  faceOwners[0] = cluster(6) + "/unclassified";
  assert.throws(
    () => readBorageOriginalStatic({ ...source, faceOwners }),
    /unknown face owner/,
  );
  faceOwners[0] = cluster(6) + "/calyx";
  assert.throws(
    () => readBorageOriginalStatic({ ...source, faceOwners }),
    /face owner identity/,
  );
});

test("rejects a missing live graft face, substituted mount ring, and retired young cap", () => {
  const f = source.faceIds.findIndex(
    (id) => id === cluster(6) + "/receptacle/f/mount/0/a",
  );
  assert.ok(f >= 0);
  const remove = <T,>(a: readonly T[], i: number) => [
    ...a.slice(0, i),
    ...a.slice(i + 1),
  ];
  const smaller = source.index.filter(
    (_, offset) => offset < 3 * f || offset >= 3 * f + 3,
  );
  assert.throws(
    () =>
      readBorageOriginalStatic({
        ...source,
        index: smaller,
        faceIds: remove(source.faceIds, f),
        faceOwners: remove(source.faceOwners, f),
      }),
    /weld gap/,
  );
  assert.throws(
    () =>
      readBorageOriginalStatic({
        ...source,
        sixthYoungBud: {
          ...source.sixthYoungBud,
          mountRim: source.ports.terminal.rim,
        },
      }),
    /mount/,
  );
  const existing = source.faceOwners.indexOf(stalk(6));
  assert.ok(existing >= 0);
  const oldCap = source.faceIds.slice();
  oldCap[existing] = stalk(6) + "/f/cap/young/0";
  assert.throws(
    () => readBorageOriginalStatic({ ...source, faceIds: oldCap }),
    /stale cap/,
  );
  assert.throws(
    () =>
      readBorageOriginalStatic({
        ...source,
        ports: { ...source.ports, sixth: source.ports.terminal },
      }),
    /construction ports/,
  );
});

test("rejects changed datum, a bad branch link and nonmatching precision", () => {
  assert.throws(
    () =>
      readBorageOriginalStatic({ ...source, coordinateSpace: "rooted-plant" }),
    /head-local datum/,
  );
  assert.throws(
    () => readBorageOriginalStatic({ ...source, units: "m" }),
    /head-local datum/,
  );
  assert.throws(
    () =>
      readBorageOriginalStatic({
        ...source,
        tipClusterId: "borage-preview/cluster/2",
      }),
    /source lineage/,
  );
  const position = source.position.slice();
  position[3] += 1;
  assert.throws(
    () => readBorageOriginalStatic({ ...source, position }),
    /precision/,
  );
});

test("exposes only declared frame fields and rejects a sparse source datum vector", () => {
  const frame = {
    ...source.secondPerianth.frame,
    undeclaredFixtureField: "do not project",
  };
  const reader = readBorageOriginalStatic({
    ...source,
    secondPerianth: { ...source.secondPerianth, frame },
  });
  assert.deepEqual(
    reader.manifest.clusters[2].frame,
    source.secondPerianth.frame,
  );
  const sparse = Array<number>(3) as [number, number, number];
  assert.throws(
    () =>
      readBorageOriginalStatic({
        ...source,
        root: { ...source.root, position: sparse },
      }),
    /invalid vector/,
  );
});

test("all 48 exact lining slots are replaced and every other approved donor face and vertex remains pinned", () => {
  const before = buildBorageSixthYoungBud();
  const result = readBorageOriginalStatic(source);
  const replacements = result.manifest.fifthLiningReplacements;
  const oldIds = new Map(before.faceIds.map((id, i) => [id, i]));
  const newIds = new Map(source.faceIds.map((id, i) => [id, i]));
  assert.equal(replacements.length, 48);
  assert.ok(Object.isFrozen(replacements));
  const report = new Map(
    replacements.map((row) => [row.retiredFaceId, row.liveFaceId]),
  );
  assert.equal(report.size, 48);
  for (let k = 0; k < 48; k++) {
    const old = retired + k;
    const current =
      k % 2
        ? corolla + "/return/f/seat/" + k
        : corolla + "/outer/f/band/0/" + k;
    assert.equal(report.get(old), current);
    assert.equal(newIds.get(current), oldIds.get(old));
    assert.equal(result.face(old), undefined);
    assert.equal(result.face(current)?.kind, "surface");
    assert.equal(result.face(current)?.clusterId, fifth);
  }
  for (const [i, id] of before.faceIds.entries()) {
    if (id.startsWith(retired)) continue;
    assert.equal(source.faceIds[i], id);
    assert.equal(source.faceOwners[i], before.faceOwners[i]);
    for (let k = 0; k < 3; k++)
      assert.equal(source.index[3 * i + k], before.index[3 * i + k]);
  }
  const n = before.vertexIds.length;
  assert.deepEqual(source.vertexIds.slice(0, n), before.vertexIds);
  assert.deepEqual(source.vertexOwners.slice(0, n), before.vertexOwners);
  assert.deepEqual(
    source.referencePosition.subarray(0, n * 3),
    before.referencePosition,
  );
  assert.deepEqual(source.position.subarray(0, n * 3), before.position);
  for (const key of [
    "youngBudFifth",
    "sixthYoungBud",
    "thirdGynoecium",
    "fourthGynoecium",
  ] as const)
    assert.deepEqual(source[key], before[key], key);
});

test("rejects a stale fifth annulus, a replaced mate ID, wrong fifth stage, and a non-fixture floor or rim", () => {
  const offsets = new Map(source.faceIds.map((id, i) => [id, i]));
  const replace = (id: string, wrong: string) => {
    const faceIds = source.faceIds.slice();
    const f = offsets.get(id);
    assert.ok(f !== undefined);
    faceIds[f] = wrong;
    return { ...source, faceIds };
  };
  assert.throws(
    () =>
      readBorageOriginalStatic(
        replace(lining + "/f/inner/20/1", retired + "0"),
      ),
    /stale fifth lining/,
  );
  assert.throws(
    () =>
      readBorageOriginalStatic(
        replace(
          corolla + "/outer/f/band/0/0",
          corolla + "/outer/f/band/0/stale",
        ),
      ),
    /fifth replaced lining mate/,
  );
  const descriptor = source.fifthIncludedCorolla;
  assert.throws(
    () =>
      readBorageOriginalStatic({
        ...source,
        fifthIncludedCorolla: {
          ...descriptor,
          sourceClusterId: "borage-preview/cluster/6",
        },
      }),
    /fifth included corolla lineage/,
  );
  assert.throws(
    () =>
      readBorageOriginalStatic({
        ...source,
        fifthIncludedCorolla: {
          ...descriptor,
          mount: { ...descriptor.mount, outer: descriptor.mount.inner },
        },
      }),
    /fifth included corolla lineage/,
  );
  assert.throws(
    () =>
      readBorageOriginalStatic({
        ...source,
        youngBudFifth: {
          ...source.youngBudFifth,
          floor: {
            ...source.youngBudFifth.floor,
            center: source.sixthYoungBud.proofFloor.center,
          },
        },
      }),
    /invalid fan center/,
  );
  assert.throws(
    () =>
      readBorageOriginalStatic({
        ...source,
        upperCyme: {
          ...source.upperCyme,
          branches: source.upperCyme.branches.map((b) =>
            b.tipClusterId === "borage-preview/cluster/5"
              ? { ...b, tip: { ...b.tip, kind: "mature" } }
              : b,
          ),
        },
      }),
    /invalid young source lineage/,
  );
});

test("requires every one of four middle and upper source points before projection", () => {
  const middle = source.middleCyme.branches[0];
  const upper = source.upperCyme.branches[0];
  const missing = middle.publicPoints.slice();
  delete missing[1];
  const alternate = middle.publicPoints.map((p) => p.slice());
  alternate[2][0] = NaN;
  for (const points of [missing, Array<unknown>(4), undefined, alternate]) {
    const invalid = {
      ...source,
      middleCyme: {
        branches: [
          { ...middle, publicPoints: points },
          source.middleCyme.branches[1],
        ],
      },
    } as unknown as BorageOriginalStaticInput;
    assert.throws(
      () => readBorageOriginalStatic(invalid),
      /invalid source points/,
    );
  }
  for (const points of [undefined, upper.coefficients.slice(0, 3)]) {
    const invalid = {
      ...source,
      upperCyme: {
        ...source.upperCyme,
        branches: [
          { ...upper, coefficients: points },
          source.upperCyme.branches[1],
        ],
      },
    } as unknown as BorageOriginalStaticInput;
    assert.throws(
      () => readBorageOriginalStatic(invalid),
      /invalid source points/,
    );
  }
});

test("rejects singular, reflected, or rotated donor bases without normalizing the accepted scale", () => {
  const manifest = readBorageOriginalStatic(source).manifest;
  for (const [i, branch] of source.upperCyme.branches.entries()) {
    const b = branch.tip.basis;
    assert.deepEqual(manifest.clusters[5 + i].sourcePlacement?.basis, b);
    const [u, v, w] = b;
    const determinant =
      u[0] * (v[1] * w[2] - v[2] * w[1]) +
      u[1] * (v[2] * w[0] - v[0] * w[2]) +
      u[2] * (v[0] * w[1] - v[1] * w[0]);
    assert.ok(Math.abs(determinant - branch.tip.scale ** 3) < 1e-14);
    assert.ok(Math.abs(determinant - 1) > 0.8);
  }
  const upper = source.upperCyme.branches[0];
  const b = upper.tip.basis;
  for (const basis of [
    [
      [0, 0, 0],
      [0, 0, 0],
      [0, 0, 0],
    ],
    [b[0].map((v) => -v), b[1], b[2]],
    [b[0].map((v) => -v), b[1].map((v) => -v), b[2]],
    Array<unknown>(3),
    undefined,
  ]) {
    const invalid = {
      ...source,
      upperCyme: {
        ...source.upperCyme,
        branches: [
          { ...upper, tip: { ...upper.tip, basis } },
          source.upperCyme.branches[1],
        ],
      },
    } as unknown as BorageOriginalStaticInput;
    assert.throws(
      () => readBorageOriginalStatic(invalid),
      /invalid scaled source frame/,
    );
  }
});

test("rejects self-consistent face owner plus ID relabeling to another real organ, and coherent geometry or frame drift", () => {
  const f = source.faceOwners.indexOf(cluster(1) + "/corolla/petal/0");
  assert.ok(f >= 0);
  const blade = original + "/lower-leaf/0/blade";
  const faceOwners = source.faceOwners.slice();
  const faceIds = source.faceIds.slice();
  faceOwners[f] = blade;
  faceIds[f] = blade + "/f/incorrectly-attributed";
  assert.throws(
    () => readBorageOriginalStatic({ ...source, faceOwners, faceIds }),
    /accepted static snapshot/,
  );
  const referencePosition = source.referencePosition.slice();
  const position = source.position.slice();
  referencePosition[0] += 1e-7;
  position[0] = Math.fround(referencePosition[0]);
  assert.throws(
    () => readBorageOriginalStatic({ ...source, referencePosition, position }),
    /accepted static snapshot/,
  );
  const frame = { ...source.secondPerianth.frame, sourceDelay: 0.333 };
  assert.throws(
    () =>
      readBorageOriginalStatic({
        ...source,
        secondPerianth: { ...source.secondPerianth, frame },
      }),
    /accepted static snapshot/,
  );
});

test("rejects a disconnected closed oriented component under a recognized blade owner", () => {
  const n = source.vertexIds.length;
  const owner = original + "/lower-leaf/0/blade";
  assert.throws(
    () =>
      readBorageOriginalStatic({
        ...source,
        vertexIds: [
          ...source.vertexIds,
          ...[0, 1, 2, 3].map((k) => owner + "/v/disconnected/" + k),
        ],
        vertexOwners: [...source.vertexOwners, owner, owner, owner, owner],
        referencePosition: Float64Array.from([
          ...source.referencePosition,
          2,
          0,
          0,
          2.01,
          0,
          0,
          2,
          0.01,
          0,
          2,
          0,
          0.01,
        ]),
        position: Float32Array.from([
          ...source.position,
          2,
          0,
          0,
          2.01,
          0,
          0,
          2,
          0.01,
          0,
          2,
          0,
          0.01,
        ]),
        faceIds: [
          ...source.faceIds,
          ...[0, 1, 2, 3].map((k) => owner + "/f/disconnected/" + k),
        ],
        faceOwners: [...source.faceOwners, owner, owner, owner, owner],
        index: Uint16Array.from([
          ...source.index,
          n,
          n + 2,
          n + 1,
          n,
          n + 1,
          n + 3,
          n + 1,
          n + 2,
          n + 3,
          n + 2,
          n,
          n + 3,
        ]),
      }),
    /disconnected indexed shell/,
  );
});

test("isolates accepted mesh and lookup data from post-admission donor or delivered-view writes", () => {
  const input = structuredClone(source);
  const result = readBorageOriginalStatic(input);
  const id = input.faceIds[0];
  const face = result.face(id);
  assert.ok(face);
  const p = result.mesh.referencePosition[0];
  const v = result.mesh.position[0];
  const index = result.mesh.index[0];
  input.referencePosition[0] += 1;
  input.position[0] += 1;
  input.index[0] = 42;
  input.vertexIds[index] = "replaced-after-read";
  input.faceOwners[0] = original + "/lower-leaf/0/blade";
  assert.equal(result.mesh.referencePosition[0], p);
  assert.equal(result.mesh.position[0], v);
  assert.equal(result.mesh.index[0], index);
  assert.deepEqual(result.face(id), face);
  assert.ok(result.mesh.index instanceof Uint16Array);
  result.mesh.index.set([42, 43, 44]);
  assert.deepEqual(result.face(id), face);
});
