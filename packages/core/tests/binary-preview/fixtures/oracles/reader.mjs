// Draft fixture reader only. No production/public schema or implicit migrations.
import { createHash } from "node:crypto";
const fail = (field) => {
  throw new Error(`invalid ${field}`);
};
const check = (ok, field) => {
  if (!ok) fail(field);
};
const exact = (value, names, field) =>
  check(
    value &&
      typeof value === "object" &&
      !Array.isArray(value) &&
      Object.keys(value).sort().join(",") === names.split(" ").sort().join(","),
    field,
  );
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const sha = (b) => createHash("sha256").update(b).digest("hex");
const identity = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
export function readSnapshot(d, b) {
  exact(
    d,
    "schema representation definitionId organId instanceId sourceContract coordinates algorithm buffer vertexCount attributes indices topology lifecycle bounds",
    "descriptor fields",
  );
  check(
    d.schema === "lc-core002-draft-mesh/1",
    "schema (unsupported; no implicit migration)",
  );
  check(d.representation === "synthetic-evaluated-snapshot", "representation");
  for (const k of ["definitionId", "organId", "instanceId"])
    check(typeof d[k] === "string" && /^[A-Za-z0-9-]+$/.test(d[k]), k);
  exact(d.sourceContract, "pr sha", "sourceContract");
  check(
    d.sourceContract.pr === 581 &&
      d.sourceContract.sha === "e65e89348d022281d7c821a9030f7ca08f14e9ef",
    "sourceContract pin",
  );
  exact(
    d.coordinates,
    "handedness up front units unitBasis matrixStorage sourceToLocal",
    "coordinates",
  );
  for (const [key, value] of Object.entries({
    handedness: "right",
    up: "+Y",
    front: "+Z",
    units: "m",
    unitBasis: "synthetic-test-input-not-measured",
    matrixStorage: "column-major",
  }))
    check(d.coordinates[key] === value, `coordinates.${key}`);
  check(
    eq(d.coordinates.sourceToLocal, identity),
    "source transform (only identity supported in fixture)",
  );
  exact(d.algorithm, "id version dependencies", "algorithm");
  check(
    d.algorithm.id === "synthetic-triangle" &&
      d.algorithm.version === 1 &&
      eq(d.algorithm.dependencies, []),
    "algorithm provenance",
  );
  exact(d.buffer, "byteLength byteOrder sha256", "buffer");
  check(
    Buffer.isBuffer(b) && b.length > 0 && b.length <= 1048576,
    "buffer size",
  );
  check(
    d.buffer.byteLength === b.length && d.buffer.byteOrder === "little",
    "buffer length/byteOrder",
  );
  check(d.buffer.sha256 === sha(b), "buffer checksum");
  check(
    Number.isSafeInteger(d.vertexCount) &&
      d.vertexCount >= 3 &&
      d.vertexCount <= 10000,
    "vertexCount",
  );
  exact(d.attributes, "position normal uv", "attributes");
  exact(d.topology, "primitive winding degeneratePolicy", "topology");
  check(
    d.topology.primitive === "triangles" &&
      d.topology.winding === "CCW" &&
      ["reject", "allow"].includes(d.topology.degeneratePolicy),
    "topology",
  );
  exact(d.lifecycle, "kind topologyStable", "lifecycle");
  check(
    d.lifecycle.kind === "static" && d.lifecycle.topologyStable === true,
    "lifecycle (morph/cache unsupported)",
  );
  exact(d.bounds, "min max", "bounds");
  const used = new Set();
  const decode = (view, type, components, count, label) => {
    exact(
      view,
      "type components byteOffset byteStride count",
      `${label} fields`,
    );
    check(
      view.type === type && view.components === components,
      `${label} type/components`,
    );
    check(
      Number.isSafeInteger(view.count) &&
        view.count > 0 &&
        view.count <= 30000 &&
        (count === null || view.count === count),
      `${label} count`,
    );
    const size = type === "float32" ? 4 : 2;
    for (const k of ["byteOffset", "byteStride"])
      check(
        Number.isSafeInteger(view[k]) && view[k] >= 0 && view[k] % size === 0,
        `${label}.${k}`,
      );
    check(
      view.byteStride >= components * size &&
        view.byteOffset +
          (view.count - 1) * view.byteStride +
          components * size <=
          b.length,
      `${label} layout`,
    );
    const rows = [];
    for (let i = 0; i < view.count; i++) {
      const row = [];
      for (let j = 0; j < components; j++) {
        const offset = view.byteOffset + i * view.byteStride + j * size;
        for (let n = offset; n < offset + size; n++) {
          check(!used.has(n), `${label} overlap`);
          used.add(n);
        }
        const value =
          type === "float32" ? b.readFloatLE(offset) : b.readUInt16LE(offset);
        check(Number.isFinite(value), `${label} nonfinite`);
        row.push(value);
      }
      rows.push(row);
    }
    return rows;
  };
  const positions = decode(
    d.attributes.position,
    "float32",
    3,
    d.vertexCount,
    "position",
  );
  const normals = decode(
    d.attributes.normal,
    "float32",
    3,
    d.vertexCount,
    "normal",
  );
  const uv = decode(d.attributes.uv, "float32", 2, d.vertexCount, "uv");
  const indices = decode(d.indices, "uint16", 1, null, "indices").flat();
  check(used.size === b.length, "undeclared buffer bytes");
  check(
    indices.length % 3 === 0 && indices.every((i) => i < d.vertexCount),
    "indices range/count",
  );
  check(
    normals.every((n) => Math.abs(Math.hypot(...n) - 1) <= 1e-6),
    "normal length",
  );
  const min = [0, 1, 2].map((k) => Math.min(...positions.map((p) => p[k])));
  const max = [0, 1, 2].map((k) => Math.max(...positions.map((p) => p[k])));
  check(eq(d.bounds.min, min) && eq(d.bounds.max, max), "bounds");
  let degenerateTriangles = 0;
  for (let i = 0; i < indices.length; i += 3) {
    const [a, c, e] = indices.slice(i, i + 3).map((j) => positions[j]);
    const u = c.map((x, k) => x - a[k]),
      v = e.map((x, k) => x - a[k]);
    const cross = [
      u[1] * v[2] - u[2] * v[1],
      u[2] * v[0] - u[0] * v[2],
      u[0] * v[1] - u[1] * v[0],
    ];
    if (Math.hypot(...cross) <= 1e-12) {
      degenerateTriangles++;
      check(d.topology.degeneratePolicy === "allow", "undeclared degeneracy");
    } else
      for (const j of indices.slice(i, i + 3))
        check(
          cross.reduce((sum, x, k) => sum + x * normals[j][k], 0) > 0,
          "normal/winding",
        );
  }
  return {
    schema: d.schema,
    definitionId: d.definitionId,
    organId: d.organId,
    instanceId: d.instanceId,
    vertexCount: d.vertexCount,
    indexCount: indices.length,
    coordinates: d.coordinates,
    payloadSha256: sha(b),
    positions,
    normals,
    uv,
    indices,
    degenerateTriangles,
  };
}
