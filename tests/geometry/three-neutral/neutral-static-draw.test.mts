import assert from "node:assert/strict";
import { test, type TestContext } from "node:test";
import {
  Matrix3,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  Raycaster,
  REVISION,
  Vector3,
  type BufferGeometry,
} from "three";
import { buildOrganicTube } from "../../../packages/geometry/src/organic-tube/index.mjs";
import { sampleParametricShell } from "../../../packages/geometry/src/parametric-shell/index.mjs";
import { samplePetal } from "../../../packages/geometry/src/sealed-petal/index.mjs";
import { toNeutralStaticTangentDraw } from "../../../packages/three/src/geometry/neutral-static-draw.mjs";
import { sampleNeutralStaticDraw } from "../../../packages/three/src/geometry/neutral-static-sample.mjs";
import { cuff, plane, strip } from "../parametric-shell/controls.mjs";
import { job, scroll } from "../sealed-petal/controls.mjs";

type MeshData = Parameters<typeof toNeutralStaticTangentDraw>[0];
type Options = Parameters<typeof toNeutralStaticTangentDraw>[1];
type Skin = Exclude<MeshData, ReturnType<typeof buildOrganicTube>>;
const widths = { position: 3, normal: 3, color: 3, uv: 2, tangent: 4 } as const;
const attributes = Object.keys(widths) as (keyof typeof widths)[];

// Synthetic caller-authored test charts, not derived from any producer UVs.
// Welded lattice cuts use U=0 and U=1 at different corners of the same vertex.
// Rim triangles use private UV islands rather than collapsing skin UVs together.
function lattice(vertex: number, stride: number, columns: number, rows: number, cut: boolean) {
  const column = vertex % stride;
  return [(cut && column === 0 ? columns : column) / columns, Math.floor(vertex / stride) / rows];
}

function skinFixture(mesh: Skin, slots = { front: 2, back: 0, rim: 1 }) {
  const { columns, rows, vertices } = mesh.metadata;
  const periodic = "periodic" in mesh.metadata && mesh.metadata.periodic;
  const stride = periodic ? columns : columns + 1;
  const skinCorners = 6 * columns * rows;
  const layer = vertices / 2;
  const uv = new Float32Array(2 * mesh.index.length);
  for (let corner = 0; corner < mesh.index.length; corner++) {
    const face = Math.floor(corner / 3);
    const local = corner % 3;
    if (corner < 2 * skinCorners) {
      const cut = periodic && Math.floor(face / 2) % columns === columns - 1;
      uv.set(lattice(mesh.index[corner]! % layer, stride, columns, rows, cut), 2 * corner);
    } else {
      uv.set([2 * face + (local === 1 ? 1 : 0), local === 2 ? 1 : 0], 2 * corner);
    }
  }
  return {
    mesh,
    options: { bloom: 1, chart: { index: mesh.index, uv }, slots, materialCount: 3 },
    groups: [
      { start: 0, count: skinCorners, materialIndex: slots.front },
      { start: skinCorners, count: skinCorners, materialIndex: slots.back },
      { start: 2 * skinCorners, count: mesh.index.length - 2 * skinCorners, materialIndex: slots.rim },
    ],
  };
}

function tubeFixture() {
  const segments = 3;
  const sides = 8;
  const mesh = buildOrganicTube({
    organId: "static-test-tube", points: [[0, 0, 0], [0, 1.4, 0]],
    segments, sides, radius: 0.13, endRadius: 0.1,
    color: "#48168C", tipColor: "#195E28",
  });
  const wall = 6 * segments * sides;
  const cap = 3 * sides;
  const uv = new Float32Array(2 * mesh.index.length);
  for (let corner = 0; corner < mesh.index.length; corner++) {
    const vertex = mesh.index[corner]!;
    if (corner < wall) {
      const cut = Math.floor(corner / 6) % sides === sides - 1;
      uv.set(lattice(vertex, sides, sides, segments, cut), 2 * corner);
    } else {
      const center = vertex >= (segments + 1) * sides;
      const a = (2 * Math.PI * (vertex % sides)) / sides;
      uv.set(center ? [0, 0] : [Math.cos(a), Math.sin(a)], 2 * corner);
    }
  }
  return {
    mesh,
    options: { bloom: 1, chart: { index: mesh.index, uv }, slots: { wall: 2, baseCap: 0, tipCap: 1 }, materialCount: 3 },
    groups: [
      { start: 0, count: wall, materialIndex: 2 },
      { start: wall, count: cap, materialIndex: 0 },
      { start: wall + cap, count: cap, materialIndex: 1 },
    ],
  };
}

function xyz(geometry: BufferGeometry, name: string, i: number) {
  const a = geometry.getAttribute(name);
  return new Vector3(a.getX(i), a.getY(i), a.getZ(i));
}

function renderGroups(t: TestContext, geometry: BufferGeometry, expected: ReturnType<typeof skinFixture>["groups"]) {
  assert.equal(REVISION, "185");
  assert.deepEqual(geometry.groups, expected);
  const materials = [new MeshBasicMaterial(), new MeshBasicMaterial(), new MeshBasicMaterial()];
  t.after(() => materials.forEach((m) => m.dispose()));
  const mesh = new Mesh(geometry, materials);
  mesh.updateMatrixWorld();
  assert.equal(mesh.morphTargetInfluences, undefined);
  for (const { start, materialIndex } of expected) {
    const a = xyz(geometry, "position", start);
    const b = xyz(geometry, "position", start + 1);
    const c = xyz(geometry, "position", start + 2);
    const face = b.clone().sub(a).cross(c.clone().sub(a)).normalize();
    const center = a.clone().add(b).add(c).multiplyScalar(1 / 3);
    const ray = new Raycaster(center.clone().addScaledVector(face, 1e-4), face.negate(), 0, 2e-4);
    const hit = ray.intersectObject(mesh, false)[0];
    assert.ok(hit?.face, `front-side ray did not hit the face at corner ${start}`);
    assert.equal(hit.faceIndex, start / 3);
    assert.equal(hit.face.materialIndex, materialIndex);
    assert.ok(hit.point.distanceTo(center) < 1e-9);
  }
}

function expectDraw(mesh: MeshData, options: Options, result: ReturnType<typeof toNeutralStaticTangentDraw>) {
  const { geometry, sourceVertex } = result;
  const { chart, bloom, transform } = options;
  const closedPosition = "foldedPosition" in mesh ? mesh.foldedPosition
    : "closedPosition" in mesh ? mesh.closedPosition : undefined;
  const closedNormal = "foldedNormal" in mesh ? mesh.foldedNormal
    : "closedNormal" in mesh ? mesh.closedNormal : undefined;
  const reflected = transform !== undefined && transform.determinant() < 0;
  const basis = transform && new Matrix3().getNormalMatrix(transform);
  assert.equal(geometry.getIndex(), null);
  assert.ok(sourceVertex instanceof Uint32Array);
  assert.equal(sourceVertex.length, mesh.index.length);
  for (const name of attributes) {
    const attr = geometry.getAttribute(name);
    assert.ok(attr.array instanceof Float32Array);
    assert.equal(attr.itemSize, widths[name]);
    assert.equal(attr.count, mesh.index.length);
    assert.ok(attr.array.every(Number.isFinite), `${name} contains non-finite lanes`);
  }
  const outputUV = geometry.getAttribute("uv").array;
  for (let i = 0; i < sourceVertex.length; i++) {
    const j = reflected && i % 3 !== 0 ? i + (i % 3 === 1 ? 1 : -1) : i;
    const v = mesh.index[j]!;
    assert.equal(sourceVertex[i], v);
    assert.equal(outputUV[2 * i], chart.uv[2 * j]);
    assert.equal(outputUV[2 * i + 1], chart.uv[2 * j + 1]);
    const source = (stream: Float32Array) => new Vector3().fromArray(stream, 3 * v);
    const endpoint = (stream: Float32Array) => {
      const p = source(stream);
      if (transform) p.applyMatrix4(transform);
      return p;
    };
    const p = endpoint(mesh.position);
    const n = source(mesh.normal);
    if (basis) n.applyMatrix3(basis);
    if (closedPosition && closedNormal) {
      const q = endpoint(closedPosition);
      const m = source(closedNormal);
      if (basis) m.applyMatrix3(basis);
      if (bloom === 0) {
        p.copy(q);
        n.copy(m);
      } else if (bloom !== 1) {
        p.set(Math.fround(p.x), Math.fround(p.y), Math.fround(p.z))
          .multiplyScalar(bloom).addScaledVector(q.set(Math.fround(q.x), Math.fround(q.y), Math.fround(q.z)), 1 - bloom);
        n.multiplyScalar(bloom).addScaledVector(m, 1 - bloom);
      }
    }
    assert.deepEqual(xyz(geometry, "position", i).toArray(), p.toArray().map(Math.fround));
    assert.deepEqual(xyz(geometry, "color", i).toArray(), source(mesh.color).toArray());
    assert.ok(xyz(geometry, "normal", i).distanceTo(n.normalize()) < 2e-7, `normal at corner ${i}`);
  }
  const tangentAttr = geometry.getAttribute("tangent");
  for (let i = 0; i < sourceVertex.length; i += 3) {
    const a = xyz(geometry, "position", i);
    const e = xyz(geometry, "position", i + 1).sub(a);
    const f = xyz(geometry, "position", i + 2).sub(a);
    const du1 = outputUV[2 * i + 2]! - outputUV[2 * i]!;
    const dv1 = outputUV[2 * i + 3]! - outputUV[2 * i + 1]!;
    const du2 = outputUV[2 * i + 4]! - outputUV[2 * i]!;
    const dv2 = outputUV[2 * i + 5]! - outputUV[2 * i + 1]!;
    const det = du1 * dv2 - du2 * dv1;
    const u = e.clone().multiplyScalar(dv2 / det).addScaledVector(f, -dv1 / det);
    const v = f.multiplyScalar(du1 / det).addScaledVector(e, -du2 / det);
    for (let j = i; j < i + 3; j++) {
      const n = xyz(geometry, "normal", j);
      const tangent = xyz(geometry, "tangent", j);
      const expected = u.clone().addScaledVector(n, -u.dot(n) / n.lengthSq()).normalize();
      const parity = tangentAttr.getW(j);
      assert.ok(tangent.distanceTo(expected) < 2e-7, `+U at corner ${j}`);
      assert.ok(parity === -1 || parity === 1);
      assert.ok(n.cross(tangent).multiplyScalar(parity).dot(v) > 0, `+V at corner ${j}`);
    }
  }
}

for (const [label, make, seamCorner] of [
  ["capped tube with a welded wall seam", tubeFixture, 6 * 7 + 1],
  ["periodic shell with a welded skin seam", () => skinFixture(sampleParametricShell("static-test-cuff", cuff)), 6 * 15 + 1],
  ["nonperiodic shell", () => skinFixture(sampleParametricShell("static-test-strip", strip)), undefined],
  ["sealed petal with adjacent roles sharing a slot", () => skinFixture(samplePetal({ ...job, quality: "overview" }, scroll), { front: 2, back: 2, rim: 0 }), undefined],
] as const) {
  test(`static tangent draw: ${label}`, (t) => {
    const { mesh, options, groups } = make();
    const before = structuredClone({ mesh, options });
    for (const bloom of [0, 0.37, 1]) {
      const sample = { ...options, bloom };
      const draw = toNeutralStaticTangentDraw(mesh, sample);
      t.after(() => draw.geometry.dispose());
      expectDraw(mesh, sample, draw);
      if (seamCorner !== undefined) {
        const uv = draw.geometry.getAttribute("uv");
        assert.equal(draw.sourceVertex[0], draw.sourceVertex[seamCorner]);
        assert.equal(uv.getX(0), 0);
        assert.equal(uv.getX(seamCorner), 1);
      }
      if (bloom === 0.37) renderGroups(t, draw.geometry, groups);
    }
    assert.deepEqual({ mesh, options }, before);
  });
}

test("a reflected nonuniform affine pose reverses each face once and flips tangent parity", (t) => {
  const { mesh, options, groups } = skinFixture(sampleParametricShell("static-test-affine", strip));
  const positive = new Matrix4().set(
    2, 0.3, -0.2, 0.4,
    0, 0.75, 0.12, -0.6,
    0, 0, 1.4, 0.2,
    0, 0, 0, 1,
  );
  const reflected = new Matrix4().makeScale(-1, 1, 1).multiply(positive);
  const bloom = 0.37;
  const first = toNeutralStaticTangentDraw(mesh, { ...options, bloom, transform: positive });
  const request = { ...options, bloom, transform: reflected };
  const second = toNeutralStaticTangentDraw(mesh, request);
  t.after(() => { first.geometry.dispose(); second.geometry.dispose(); });
  expectDraw(mesh, request, second);
  renderGroups(t, second.geometry, groups);
  for (let i = 0; i < mesh.index.length; i++) {
    const j = i + ([0, 1, -1] as const)[i % 3]!;
    for (const name of ["normal", "tangent"]) {
      const original = xyz(first.geometry, name, j);
      original.x *= -1;
      assert.ok(xyz(second.geometry, name, i).distanceTo(original) < 2e-7);
    }
    assert.equal(second.geometry.getAttribute("tangent").getW(i), -first.geometry.getAttribute("tangent").getW(j));
  }
});

test("a single mirrored chart face keeps signed zero and exact corner order without affecting its neighbor", (t) => {
  const { mesh, options } = skinFixture(sampleParametricShell("static-test-mirrored", plane));
  const storage = new Float32Array(options.chart.uv.length + 2).fill(NaN);
  const uv = storage.subarray(1, -1);
  uv.set(options.chart.uv);
  uv.set([-0, 0, -1, 0, -1, 1]);
  const base = toNeutralStaticTangentDraw(mesh, options);
  const request = { ...options, chart: { index: mesh.index, uv } };
  const mirrored = toNeutralStaticTangentDraw(mesh, request);
  t.after(() => { base.geometry.dispose(); mirrored.geometry.dispose(); });
  expectDraw(mesh, request, mirrored);
  const tangent = mirrored.geometry.getAttribute("tangent");
  const original = base.geometry.getAttribute("tangent");
  assert.equal(mirrored.sourceVertex[0], mirrored.sourceVertex[3]);
  assert.equal(tangent.getW(0), -original.getW(0));
  assert.ok(xyz(mirrored.geometry, "tangent", 0).dot(xyz(base.geometry, "tangent", 0)) < -0.999999);
  assert.deepEqual(tangent.array.slice(12), original.array.slice(12));
});

test("mutating every expanded channel and the corner map leaves the source and another draw unchanged", (t) => {
  const { mesh, options } = skinFixture(sampleParametricShell("static-test-ownership", strip));
  const before = structuredClone({ mesh, options });
  const first = toNeutralStaticTangentDraw(mesh, options);
  const second = toNeutralStaticTangentDraw(mesh, options);
  t.after(() => { first.geometry.dispose(); second.geometry.dispose(); });
  const snapshots = attributes.map((name) => second.geometry.getAttribute(name).array.slice());
  const map = second.sourceVertex.slice();
  for (const name of attributes) first.geometry.getAttribute(name).array.fill(99);
  first.sourceVertex.fill(123);
  assert.deepEqual({ mesh, options }, before);
  assert.deepEqual(second.sourceVertex, map);
  assert.deepEqual(attributes.map((name) => second.geometry.getAttribute(name).array), snapshots);
});

test("no repairs for missing charts, detached index identity, bad topology, or zero chart area", () => {
  const { mesh, options } = skinFixture(sampleParametricShell("static-test-invalid-chart", plane));
  const { bloom, slots, materialCount } = options;
  const withoutChart: unknown = { bloom, slots, materialCount };
  assert.throws(() => toNeutralStaticTangentDraw(mesh, withoutChart as Options), /chart/);
  assert.throws(() => toNeutralStaticTangentDraw(mesh, { ...options, chart: { ...options.chart, index: mesh.index.slice() } }), /index/);
  assert.throws(() => toNeutralStaticTangentDraw(mesh, { ...options, chart: { index: mesh.index, uv: mesh.uv } }), /uv/i);
  const uv = options.chart.uv.slice();
  uv.fill(0, 0, 6);
  assert.throws(() => toNeutralStaticTangentDraw(mesh, { ...options, chart: { index: mesh.index, uv } }), /triangle\[0\].*UV/i);
  uv.set([0, 0, 1, 0, 0, Infinity]);
  assert.throws(() => toNeutralStaticTangentDraw(mesh, { ...options, chart: { index: mesh.index, uv } }), /uv.*finite/i);
  mesh.index[1] = mesh.index[0]!;
  assert.throws(() => toNeutralStaticTangentDraw(mesh, options), /index/);
});

test("a source color accessor cannot return one buffer for validation and another for drawing", () => {
  const { mesh, options } = skinFixture(sampleParametricShell("static-test-color-accessor", plane));
  const corrupt = new Float32Array(mesh.color.length).fill(NaN);
  let reads = 0;
  const misleading = Object.defineProperty({ ...mesh }, "color", {
    get: () => reads++ === 0 ? corrupt : mesh.color,
  });
  assert.throws(() => toNeutralStaticTangentDraw(misleading, options), /color/);
  assert.equal(reads, 0);
});

test("spoofed fixed storage cannot hide an intrinsically resizable chart or source index", () => {
  const { mesh, options } = skinFixture(sampleParametricShell("static-test-resizable", plane));
  const ResizableArrayBuffer = ArrayBuffer as new (
    bytes: number,
    options: { maxByteLength: number },
  ) => ArrayBuffer;
  const intrinsicResizable = Object.getOwnPropertyDescriptor(ArrayBuffer.prototype, "resizable")?.get;
  let reads = 0;
  const resizable = (bytes: number) => {
    const storage = new ResizableArrayBuffer(bytes, { maxByteLength: bytes + 4 });
    assert.equal(intrinsicResizable?.call(storage), true);
    Object.defineProperty(storage, "resizable", { get: () => { reads++; return false; } });
    return storage;
  };
  const uv = new Float32Array(resizable(options.chart.uv.byteLength));
  uv.set(options.chart.uv);
  assert.throws(() => toNeutralStaticTangentDraw(mesh, { ...options, chart: { index: mesh.index, uv } }), /uv/i);
  const index = new Uint16Array(resizable(mesh.index.byteLength));
  index.set(mesh.index);
  assert.throws(() => toNeutralStaticTangentDraw({ ...mesh, index }, { ...options, chart: { ...options.chart, index } }), /index/);
  assert.equal(reads, 0);
});

test("unsupported static options, material slots, and affine samples fail explicitly", () => {
  const { mesh, options } = skinFixture(sampleParametricShell("static-test-invalid-options", plane));
  const morph = { ...options, morph: true };
  assert.throws(() => toNeutralStaticTangentDraw(mesh, morph), /morph|options/);
  const accessor = Object.defineProperty({ ...options }, "bloom", {
    get: () => assert.fail("must not invoke caller getters"),
  });
  assert.throws(() => toNeutralStaticTangentDraw(mesh, accessor), /bloom|options/);
  for (const bloom of [-0.01, 1.01, NaN])
    assert.throws(() => toNeutralStaticTangentDraw(mesh, { ...options, bloom }), /bloom/);
  for (const slots of [{ front: 1, rim: 0 }, { ...options.slots, wall: 0 }, { ...options.slots, rim: 3 }])
    assert.throws(() => toNeutralStaticTangentDraw(mesh, { ...options, slots }), /slot|role|material/i);
  for (const materialCount of [0, 3.5, 2 ** 32])
    assert.throws(() => toNeutralStaticTangentDraw(mesh, { ...options, materialCount }), /materialCount/);
  assert.throws(() => toNeutralStaticTangentDraw(mesh, { ...options, slots: { ...options.slots, rim: 2 ** 32 } }), /slots\.rim/);
  for (const transform of [
    new Matrix4().makeScale(1, 0, 1),
    new Matrix4().makePerspective(-1, 1, 1, -1, 1, 10),
    new Matrix4().makeTranslation(Infinity, 0, 0),
  ])
    assert.throws(() => toNeutralStaticTangentDraw(mesh, { ...options, transform }), /transform/);
  assert.throws(() => toNeutralStaticTangentDraw(mesh, { ...options, transform: new Matrix4().makeTranslation(2 ** 32, 0, 0) }), /triangle\[0\].*(winding|area)/i);
});

test("an affine draw cannot consume matrix elements that changed after validation", (t) => {
  const { mesh, options } = skinFixture(sampleParametricShell("static-test-transform-accessor", plane));
  const transform = new Matrix4();
  const identity = transform.elements;
  const projective = identity.slice();
  projective[15] = 2;
  let reads = 0;
  Object.defineProperty(transform, "elements", {
    get: () => reads++ === 0 ? identity : projective,
  });
  let draw: ReturnType<typeof toNeutralStaticTangentDraw>;
  try {
    draw = toNeutralStaticTangentDraw(mesh, { ...options, transform });
  } catch (error) {
    assert.ok(error instanceof RangeError);
    assert.match(error.message, /transform/);
    return;
  }
  t.after(() => draw.geometry.dispose());
  assert.equal(reads, 1);
  expectDraw(mesh, options, draw);
});

test("source validation sees color corruption made while capturing an affine matrix", () => {
  const { mesh, options } = skinFixture(sampleParametricShell("static-test-transform-color", plane));
  const transform = new Matrix4();
  const identity = transform.elements;
  Object.defineProperty(transform, "elements", {
    get() {
      mesh.color[0] = NaN;
      return identity;
    },
  });
  assert.throws(() => {
    toNeutralStaticTangentDraw(mesh, { ...options, transform }).geometry.dispose();
  }, { name: "RangeError", message: /color\[0\].*non-finite/ });
});

function twiceXYArea(a: Vector3, b: Vector3, c: Vector3) {
  return (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
}

const origin = 2 ** 25 + 16; // Float32 spacing on both sides is 4.
const midpoint = { bloom: 0.5, closedX: [0, 4, -8, 4], unrounded: 6, safe: [[1, 4], [0, 8]] } as const;

// Historical #639 at 096ad2f: isolate its mutated triangle at the numeric
// helper boundary. These buffers do not claim to be valid producer output.
for (const { label, reflected, bloom, closedX, unrounded, safe } of [
  { ...midpoint, label: "identity midpoint", reflected: false },
  { ...midpoint, label: "reflected midpoint", reflected: true },
  {
    label: "off-quarter between positive packed checkpoints", reflected: false,
    bloom: 27 / 32, closedX: [12, 12, -8, 4], unrounded: 37 / 8,
    safe: [[1, 4], [0.75, 8], [0.5, 12], [0.25, 4], [0, 8]],
  },
] as const) {
  test(`numeric sampler rejects a packed Float32 winding inversion: ${label}`, () => {
    const pack = (x: readonly number[]) => new Float32Array(x.flatMap((value, i) => [
      (reflected ? 0 : origin) + value, [0, 1, 3, 3][i]!, 1,
    ]));
    const position = pack([-4, 0, -8, 4]);
    const closedPosition = pack(closedX);
    const normal = new Float32Array(Array.from({ length: 4 }, () => new Vector3(1, 2, 3).normalize().toArray()).flat());
    const input = { meshId: "static-rounding-control", index: new Uint16Array([0, 1, 3]), position, closedPosition, normal, closedNormal: normal };
    const transform = reflected ? new Matrix4().makeScale(-1, 1, 1).setPosition(-origin, 0, 0) : undefined;
    const order = reflected ? [0, 3, 1] : [0, 1, 3];
    const points = order.map((i) => {
      const p = new Vector3().fromArray(closedPosition, 3 * i).lerp(new Vector3().fromArray(position, 3 * i), bloom);
      return transform ? p.applyMatrix4(transform) : p;
    });
    assert.equal(twiceXYArea(points[0]!, points[1]!, points[2]!), unrounded);
    for (const p of points) p.set(Math.fround(p.x), Math.fround(p.y), Math.fround(p.z));
    assert.equal(twiceXYArea(points[0]!, points[1]!, points[2]!), -4);
    const sample = (bloom: number) => sampleNeutralStaticDraw({ ...input, bloom, ...(transform && { transform }) });
    for (const [bloom, area] of safe) {
      const output = sample(bloom);
      assert.deepEqual([...output.sourceVertex], order);
      assert.equal(output.reflected, reflected);
      const p = (i: number) => new Vector3().fromArray(output.position, 3 * i);
      assert.equal(twiceXYArea(p(0), p(1), p(2)), area);
    }
    assert.throws(() => sample(bloom), {
      name: "RangeError",
      message: new RegExp(`^static-rounding-control bloom ${bloom} triangle\\[0\\].*winding`, "i"),
    });
  });
}

test("numeric sampler interpolates packed transformed endpoints, not a transformed source blend", () => {
  const normal = new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1]);
  const sample = sampleNeutralStaticDraw({
    meshId: "static-endpoint-packing", bloom: 0.5, index: new Uint16Array([0, 1, 2]),
    position: new Float32Array([1.75, 0, 0, 9.75, 0, 0, 1.75, 3, 0]),
    closedPosition: new Float32Array([3.75, 0, 0, 11.75, 0, 0, 3.75, 3, 0]),
    normal, closedNormal: normal, transform: new Matrix4().makeTranslation(origin, 0, 0),
  });
  assert.deepEqual([...sample.position], [origin, 0, 0, origin + 8, 0, 0, origin, 3, 0]);
  assert.equal(Math.fround(origin + 2.75), origin + 4);
});
