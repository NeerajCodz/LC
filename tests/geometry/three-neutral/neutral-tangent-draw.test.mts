import assert from "node:assert/strict";
import test from "node:test";
import {
  Matrix3,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  Vector3,
  type BufferGeometry,
} from "three";
import { sampleParametricShell } from "../../../packages/geometry/src/parametric-shell/index.mjs";
import { toRoleGroupedNeutralBufferGeometry } from "../../../packages/three/src/geometry/neutral-material-groups.mjs";
import { toRoleGroupedNeutralTangentBufferGeometry } from "../../../packages/three/src/geometry/neutral-tangent-draw.mjs";
import { axial, strip } from "./controls.mjs";

const slots = {
  slots: { front: 2, back: 0, rim: 2 },
  materialCount: 3,
} as const;
const bloomDraw = toRoleGroupedNeutralTangentBufferGeometry;

function xyz(g: BufferGeometry, name: string, i: number) {
  return new Vector3().fromBufferAttribute(g.getAttribute(name), i);
}

function sourceAt(
  open: Float32Array,
  closed: Float32Array,
  vertex: number,
  bloom: number,
) {
  const lane = 3 * vertex;
  return new Vector3()
    .fromArray(open, lane)
    .lerp(new Vector3().fromArray(closed, lane), 1 - bloom);
}

function tuples(g: BufferGeometry, name: string, i: number) {
  const { array, itemSize } = g.getAttribute(name);
  return Array.from(array.slice(i * itemSize, (i + 1) * itemSize));
}

function authoredChart(mesh: ReturnType<typeof strip>) {
  const uv = new Float32Array(2 * mesh.index.length);
  for (let i = 0; i < uv.length; i += 12) {
    // Neighboring triangles have opposite UV orientation and disagree at A.
    uv.set([0, 0, 1, -0, 0, 1, 1, 1, 1, 0, 0, 1], i);
  }
  return { index: mesh.index, uv };
}

function verifyFrame(g: BufferGeometry, face: number) {
  const a = xyz(g, "position", face);
  const e = xyz(g, "position", face + 1).sub(a);
  const f = xyz(g, "position", face + 2).sub(a);
  const uv = g.getAttribute("uv");
  const u1 = uv.getX(face + 1) - uv.getX(face);
  const u2 = uv.getX(face + 2) - uv.getX(face);
  const v1 = uv.getY(face + 1) - uv.getY(face);
  const v2 = uv.getY(face + 2) - uv.getY(face);
  const det = u1 * v2 - u2 * v1;
  const increasingU = e
    .clone()
    .multiplyScalar(v2)
    .addScaledVector(f, -v1)
    .divideScalar(det);
  const increasingV = f
    .clone()
    .multiplyScalar(u1)
    .addScaledVector(e, -u2)
    .divideScalar(det);
  const tangents = g.getAttribute("tangent");
  for (let i = face; i < face + 3; i++) {
    const n = xyz(g, "normal", i);
    const t = xyz(g, "tangent", i);
    // (N × U) × N is proportional to the projection for any nonzero N.
    // Treating the packed N as exactly unit leaks a normal component that
    // gets magnified by normalization when U is nearly parallel to N.
    const expected = new Vector3()
      .crossVectors(n, increasingU)
      .cross(n)
      .normalize();
    assert.ok(Math.abs(n.length() - 1) < 1e-6);
    assert.ok(t.distanceTo(expected) < 1e-6, `+U at corner ${i}`);
    assert.ok(Math.abs(n.dot(t)) < 1e-6, `orthogonality at corner ${i}`);
    const parity = tangents.getW(i);
    assert.ok(parity === -1 || parity === 1);
    assert.ok(n.cross(t).dot(increasingV) * parity > 0, `+V at corner ${i}`);
  }
  return e.cross(f);
}

test("reflected nonuniform draw widens exact corner frames at each selected bloom", () => {
  const mesh = strip();
  for (let i = 0; i < mesh.metadata.vertices; i++) {
    mesh.color[3 * i] = (i % 17) / 16;
    mesh.color[3 * i + 1] = (i % 11) / 16;
  }
  const cornerUV = authoredChart(mesh);
  const transform = new Matrix4().set(
    -2,
    0.3,
    0.15,
    1,
    0,
    1.4,
    0.2,
    -0.2,
    0,
    0,
    0.5,
    0.7,
    0,
    0,
    0,
    1,
  );
  const inputs = [
    mesh.index,
    mesh.position,
    mesh.normal,
    mesh.closedPosition,
    mesh.closedNormal,
    mesh.color,
    mesh.uv,
    cornerUV.uv,
  ];
  const before = inputs.map((view) => view.slice());
  const { geometry: grouped, sourceVertex: groupedSource } =
    toRoleGroupedNeutralBufferGeometry(mesh, slots, transform);
  const materials = Array.from(
    { length: slots.materialCount },
    () => new MeshBasicMaterial(),
  );
  const groupedMesh = new Mesh(grouped, materials);
  const normalMatrix = new Matrix3().getNormalMatrix(transform);
  const groupedIndex = grouped.getIndex()!;
  try {
    for (const bloom of [0, 0.37, 1]) {
      groupedMesh.morphTargetInfluences![0] = 1 - bloom;
      const { geometry, sourceVertex } = bloomDraw(
        mesh,
        slots,
        { bloom, cornerUV },
        transform,
      );
      try {
        const staticMesh = new Mesh(geometry, materials);
        assert.equal(geometry.getIndex(), null);
        assert.deepEqual(geometry.groups, grouped.groups);
        assert.deepEqual(geometry.morphAttributes, {});
        assert.equal(sourceVertex.length, mesh.index.length);
        assert.equal(sourceVertex[0], sourceVertex[3]);
        assert.notDeepEqual(
          tuples(geometry, "uv", 0),
          tuples(geometry, "uv", 3),
        );
        assert.equal(geometry.getAttribute("tangent").getW(0), -1);
        assert.equal(geometry.getAttribute("tangent").getW(3), 1);
        const widths = { color: 3, normal: 3, position: 3, tangent: 4, uv: 2 };
        assert.deepEqual(
          Object.keys(geometry.attributes).sort(),
          Object.keys(widths),
        );
        const owners = [...inputs.map((a) => a.buffer), sourceVertex.buffer];
        let bytes = sourceVertex.byteLength;
        for (const [name, width] of Object.entries(widths)) {
          const attribute = geometry.getAttribute(name);
          assert.ok(attribute.array instanceof Float32Array);
          assert.equal(attribute.itemSize, width);
          assert.equal(attribute.count, sourceVertex.length);
          assert.equal(attribute.normalized, false);
          owners.push(attribute.array.buffer);
          bytes += attribute.array.byteLength;
        }
        assert.equal(new Set(owners).size, owners.length);
        assert.equal(bytes, 64 * mesh.index.length);

        for (let face = 0; face < sourceVertex.length; face += 3) {
          const [a, b, c] = [0, 1, 2].map((j) =>
            sourceAt(mesh.position, mesh.closedPosition, mesh.index[face + j]!, bloom),
          );
          const sourceWinding = b!
            .sub(a!)
            .cross(c!.sub(a!))
            .applyMatrix3(normalMatrix);
          for (let j = 0; j < 3; j++) {
            const corner = face + j;
            const sourceCorner = face + (j === 0 ? 0 : 3 - j);
            const vertex = groupedIndex.getX(corner);
            assert.equal(sourceVertex[corner], groupedSource[vertex]);
            assert.equal(sourceVertex[corner], mesh.index[sourceCorner]);
            assert.deepEqual(tuples(geometry, "uv", corner), [
              cornerUV.uv[2 * sourceCorner],
              cornerUV.uv[2 * sourceCorner + 1],
            ]);
            assert.deepEqual(
              tuples(geometry, "color", corner),
              tuples(grouped, "color", vertex),
            );

            const p = groupedMesh.getVertexPosition(vertex, new Vector3());
            const n = sourceAt(
              mesh.normal,
              mesh.closedNormal,
              mesh.index[sourceCorner]!,
              bloom,
            )
              .applyMatrix3(normalMatrix)
              .normalize();
            assert.ok(
              staticMesh.getVertexPosition(corner, new Vector3()).distanceTo(p) < 2e-7,
            );
            assert.ok(xyz(geometry, "normal", corner).distanceTo(n) < 2e-7);
          }
          assert.ok(
            verifyFrame(geometry, face).dot(sourceWinding) > 0,
            `source winding at triangle ${face / 3}, bloom ${bloom}`,
          );
        }
      } finally {
        geometry.dispose();
      }
    }
  } finally {
    grouped.dispose();
    for (const material of materials) material.dispose();
  }
  assert.deepEqual(inputs, before);
});

function twiceXYArea(a: Vector3, b: Vector3, c: Vector3) {
  return (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
}

const midpointRounding = {
  bloom: 0.5,
  closedX: [0, 4, -8, 4],
  unroundedArea: 6,
  safeSamples: [[1, 4], [0, 8]],
} as const;

for (const { name, reflected, bloom, closedX, unroundedArea, safeSamples } of [
  { ...midpointRounding, name: "midpoint without a transform", reflected: false },
  { ...midpointRounding, name: "midpoint after reflection", reflected: true },
  {
    name: "off-quarter pose between positive packed checkpoints",
    reflected: false,
    // At closed weight 5/32 the first two X offsets are -1.5 and 1.875.
    // Both round to zero, without either lane being on a tie.
    bloom: 27 / 32,
    closedX: [12, 12, -8, 4],
    unroundedArea: 37 / 8,
    safeSamples: [[1, 4], [0.75, 8], [0.5, 12], [0.25, 4], [0, 8]],
  },
] as const) {
  test(`rejects Float32 winding inversion at the ${name}`, () => {
    const mesh = sampleParametricShell("rounding-control", {
      columns: 1,
      rows: 1,
      thickness: 2,
      sample: (u, v) => [u, v, 0],
    });
    assert.deepEqual([...mesh.index.subarray(0, 3)], [0, 1, 3]);

    const origin = 2 ** 25 + 16; // Float32 spacing is 4 on both sides here.
    const offset = reflected ? 0 : origin;
    const transform = reflected
      ? new Matrix4().makeScale(-1, 1, 1).setPosition(-origin, 0, 0)
      : undefined;
    const openX = [-4, 0, -8, 4];
    const y = [0, 1, 3, 3];
    const normal = new Vector3(1, 2, 3).normalize().toArray();
    for (let vertex = 0; vertex < mesh.metadata.vertices; vertex++) {
      const j = vertex % 4;
      const z = vertex < 4 ? 1 : -1;
      mesh.position.set([offset + openX[j]!, y[j]!, z], 3 * vertex);
      mesh.closedPosition.set([offset + closedX[j]!, y[j]!, z], 3 * vertex);
      mesh.normal.set(normal, 3 * vertex);
      mesh.closedNormal.set(normal, 3 * vertex);
    }
    const uv = new Float32Array(2 * mesh.index.length);
    for (let i = 0; i < uv.length; i += 6) uv.set([0, 0, 1, 0, 0, 1], i);
    const cornerUV = { index: mesh.index, uv };

    // Compute the counterfactual sample independently, in final corner order.
    // All transformed endpoint lanes are exactly representable in this fixture.
    const firstFace = reflected ? [0, 3, 1] : [0, 1, 3];
    const points = firstFace.map((vertex) => {
      const p = sourceAt(mesh.position, mesh.closedPosition, vertex, bloom);
      return transform ? p.applyMatrix4(transform) : p;
    });
    assert.equal(twiceXYArea(points[0]!, points[1]!, points[2]!), unroundedArea);
    for (const p of points) p.set(Math.fround(p.x), Math.fround(p.y), Math.fround(p.z));
    assert.equal(twiceXYArea(points[0]!, points[1]!, points[2]!), -4);

    for (const [safeBloom, area] of safeSamples) {
      const { geometry, sourceVertex } = bloomDraw(
        mesh,
        slots,
        { bloom: safeBloom, cornerUV },
        transform,
      );
      try {
        assert.deepEqual([...sourceVertex.subarray(0, 3)], firstFace);
        assert.equal(
          twiceXYArea(
            xyz(geometry, "position", 0),
            xyz(geometry, "position", 1),
            xyz(geometry, "position", 2),
          ),
          area,
        );
      } finally {
        geometry.dispose();
      }
    }

    assert.throws(
      () => bloomDraw(mesh, slots, { bloom, cornerUV }, transform),
      (error: unknown) => {
        assert.ok(error instanceof RangeError);
        assert.ok(error.message.startsWith(`${mesh.metadata.meshId} `), error.message);
        assert.ok(error.message.includes(`bloom ${bloom} `), error.message);
        assert.match(error.message, /triangle\[0\].*winding/);
        return true;
      },
    );
  });
}

test("native UV draw keeps coincident UV seam sites and their distinct fold normals", () => {
  const mesh = sampleParametricShell("tangent-fold-seam", {
    columns: 4,
    rows: 1,
    thickness: 0.16,
    sample(u, v) {
      const a = 2 * Math.PI * u;
      return [Math.sin(a), v, Math.cos(a)];
    },
  });
  const { columns, stride, vertices } = mesh.metadata;
  for (const position of [mesh.position, mesh.closedPosition]) {
    // Close the open chart's duplicate geometric sites exactly, without
    // averaging their two one-sided authored directions.
    for (let base = 0; base < vertices; base += stride)
      position.copyWithin(3 * (base + columns), 3 * base, 3 * base + 3);
  }
  for (let i = vertices / 2; i < vertices; i++) {
    // Give the back skin a different chart offset, including across the rim.
    // This makes the existing per-vertex UV chart nonsingular on every wall.
    mesh.uv[2 * i] = mesh.uv[2 * i]! + 0.125;
    mesh.uv[2 * i + 1] = mesh.uv[2 * i + 1]! + 0.25;
  }
  const { geometry, sourceVertex } = bloomDraw(mesh, slots, { bloom: 1 });
  try {
    const left = sourceVertex.indexOf(0);
    const right = sourceVertex.indexOf(columns);
    assert.ok(left >= 0 && right >= 0);
    assert.deepEqual(
      tuples(geometry, "position", left),
      tuples(geometry, "position", right),
    );
    assert.deepEqual(tuples(geometry, "uv", left), [0, 0]);
    assert.deepEqual(tuples(geometry, "uv", right), [1, 0]);
    const normalLeft = xyz(geometry, "normal", left);
    const normalRight = xyz(geometry, "normal", right);
    assert.ok(normalLeft.dot(normalRight) < 0.95);
    assert.ok(
      normalLeft.distanceTo(new Vector3().fromArray(mesh.normal, 0)) < 1e-7,
    );
    assert.ok(
      normalRight.distanceTo(
        new Vector3().fromArray(mesh.normal, 3 * columns),
      ) < 1e-7,
    );
    assert.deepEqual(sourceVertex, new Uint32Array(mesh.index));
    for (let face = 0; face < sourceVertex.length; face += 3)
      verifyFrame(geometry, face);
  } finally {
    geometry.dispose();
  }
});

test("missing, collapsed, and near-degenerate UV charts reject without repair", () => {
  assert.throws(
    () =>
      bloomDraw(
        axial(),
        { slots: { wall: 1, baseCap: 0, tipCap: 0 }, materialCount: 2 },
        { bloom: 1 },
      ),
    /tube uv: .*requires an authored UV chart/,
  );
  const mesh = strip();
  assert.throws(
    () => bloomDraw(mesh, slots, { bloom: 1 }),
    /degenerate or tiny UV chart axis/,
  );
  const cornerUV = authoredChart(mesh);
  cornerUV.uv[5] = 2 ** -24;
  assert.throws(
    () => bloomDraw(mesh, slots, { bloom: 1, cornerUV }),
    /triangle\[0\]: degenerate or tiny UV chart axis/,
  );
});

test("static samples reject unsupported options and unbound or malformed corner charts", () => {
  const mesh = strip();
  const cornerUV = authoredChart(mesh);
  const unsupported = { bloom: 1, animate: true };
  assert.throws(
    () => bloomDraw(mesh, slots, unsupported),
    /sample: unexpected field/,
  );
  assert.throws(
    () => bloomDraw(mesh, slots, { bloom: NaN }),
    /bloom: expected a finite sample/,
  );
  assert.throws(
    () =>
      bloomDraw(mesh, slots, {
        bloom: 1,
        cornerUV: { ...cornerUV, index: mesh.index.slice() },
      }),
    /cornerUV\.index: expected the neutral source index view/,
  );
  const subview = new Float32Array(cornerUV.uv.length + 2).subarray(2);
  assert.throws(
    () =>
      bloomDraw(mesh, slots, {
        bloom: 1,
        cornerUV: { ...cornerUV, uv: subview },
      }),
    /cornerUV\.uv: expected packed Float32 pairs/,
  );
  cornerUV.uv[5] = Infinity;
  assert.throws(
    () => bloomDraw(mesh, slots, { bloom: 1, cornerUV }),
    /uv\[5\]: non-finite/,
  );
});
