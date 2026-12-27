import assert from "node:assert/strict";
import test from "node:test";
import {
  BufferAttribute,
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
import { toNeutralBufferGeometry } from "../../../packages/three/src/geometry/neutral-buffer-geometry.mjs";
import { toRoleGroupedNeutralBufferGeometry } from "../../../packages/three/src/geometry/neutral-material-groups.mjs";
import {
  axial,
  bent,
  cuff,
  spread,
  strip,
  wide,
  wrapped,
} from "./controls.mjs";

const controls = [axial, bent, strip, cuff, spread, wrapped] as const;
type Input = Parameters<typeof toNeutralBufferGeometry>[0];
type Options = Parameters<typeof toRoleGroupedNeutralBufferGeometry>[1];
type NumericView = Float32Array | Float64Array | Uint16Array | Uint32Array;
type Triple = readonly [number, number, number];

const tubeOptions = {
  slots: { wall: 3, baseCap: 1, tipCap: 0 },
  materialCount: 4,
} as const;
const skinOptions = {
  slots: { front: 2, back: 0, rim: 3 },
  materialCount: 4,
} as const;
const isTube = (a: Input) => "frames" in a;
const options = (a: Input) => (isTube(a) ? tubeOptions : skinOptions);
const slotIndices = (a: Input): Triple => (isTube(a) ? [3, 1, 0] : [2, 0, 3]);
const bytes = (v: NumericView) =>
  Buffer.from(v.buffer, v.byteOffset, v.byteLength);
const bits = (v: Float32Array) =>
  new Uint32Array(v.buffer, v.byteOffset, v.length);

function groupCounts(a: Input): Triple {
  if ("frames" in a) {
    const { segments, sides } = a.metadata;
    return [6 * segments * sides, 3 * sides, 3 * sides];
  }
  const { columns, rows } = a.metadata;
  const periodic = "closedPosition" in a && a.metadata.periodic;
  return [
    6 * columns * rows,
    6 * columns * rows,
    12 * (columns + (periodic ? 0 : rows)),
  ];
}

function floatCopy(
  x: unknown,
  a: Float32Array,
  itemSize: number,
  map: Uint32Array,
): Float32Array {
  assert.ok(x instanceof BufferAttribute);
  assert.ok(x.array instanceof Float32Array);
  assert.equal(x.itemSize, itemSize);
  assert.equal(x.normalized, false);
  assert.equal(x.count, map.length);
  assert.notEqual(x.array.buffer, a.buffer);
  const before = bits(a),
    after = bits(x.array);
  for (const [i, src] of map.entries()) {
    for (let j = 0; j < itemSize; j++)
      assert.equal(after[itemSize * i + j], before[itemSize * src + j]);
  }
  return x.array;
}

function verify(
  a: Input,
  g: BufferGeometry,
  map: Uint32Array,
  slots: Triple = slotIndices(a),
) {
  assert.ok(map instanceof Uint32Array);
  assert.equal(map.byteOffset, 0);
  assert.equal(map.byteLength, map.buffer.byteLength);
  assert.deepEqual(g.userData, {});
  assert.equal(g.morphTargetsRelative, false);
  const index = g.getIndex()?.array;
  assert.ok(index instanceof Uint16Array || index instanceof Uint32Array);
  assert.equal(index.length, a.index.length);
  assert.equal(
    index.constructor,
    map.length <= 65535 ? Uint16Array : Uint32Array,
  );

  let start = 0,
    nextVertex = 0;
  const vertexGroup = new Int8Array(map.length).fill(-1);
  const counts = groupCounts(a);
  assert.equal(g.groups.length, 3);
  for (const [group, count] of counts.entries()) {
    assert.equal(count % 3, 0);
    assert.ok(count > 0);
    assert.deepEqual(g.groups[group], {
      start,
      count,
      materialIndex: slots[group],
    });
    const firstUses = new Map<number, number>();
    for (let i = start; i < start + count; i++) {
      const src = a.index[i]!,
        render: number = index[i]!;
      assert.ok(render < map.length);
      const first = firstUses.get(src);
      if (first === undefined) {
        assert.equal(render, nextVertex++);
        assert.equal(vertexGroup[render], -1);
        vertexGroup[render] = group;
        firstUses.set(src, render);
      } else {
        assert.equal(render, first);
      }
      assert.equal(vertexGroup[render], group);
      assert.equal(map[render], src);
    }
    start += count;
  }
  assert.equal(start, a.index.length);
  assert.equal(nextVertex, map.length);
  assert.ok(vertexGroup.every((i) => i >= 0));
  assert.equal(new Set(map).size, a.metadata.vertices);
  assert.ok(map.length > a.metadata.vertices);

  const buffers: NumericView[] = [
    index,
    map,
    floatCopy(g.getAttribute("position"), a.position, 3, map),
    floatCopy(g.getAttribute("normal"), a.normal, 3, map),
    floatCopy(g.getAttribute("color"), a.color, 3, map),
  ];
  if ("uv" in a) {
    const [targetPosition, targetNormal] =
      "closedPosition" in a
        ? [a.closedPosition, a.closedNormal]
        : [a.foldedPosition, a.foldedNormal];
    assert.deepEqual(Object.keys(g.attributes).sort(), [
      "color",
      "normal",
      "position",
      "uv",
    ]);
    assert.deepEqual(Object.keys(g.morphAttributes).sort(), [
      "normal",
      "position",
    ]);
    assert.equal(g.morphAttributes.position?.length, 1);
    assert.equal(g.morphAttributes.normal?.length, 1);
    buffers.push(
      floatCopy(g.getAttribute("uv"), a.uv, 2, map),
      floatCopy(g.morphAttributes.position?.[0], targetPosition, 3, map),
      floatCopy(g.morphAttributes.normal?.[0], targetNormal, 3, map),
    );
  } else {
    assert.deepEqual(Object.keys(g.attributes).sort(), [
      "color",
      "normal",
      "position",
    ]);
    assert.deepEqual(g.morphAttributes, {});
  }
  const origin = Object.values(a).filter(ArrayBuffer.isView) as NumericView[];
  const allOwners = [...buffers, ...origin].map((v) => v.buffer);
  assert.equal(new Set(allOwners).size, allOwners.length);
  return buffers;
}

test("fixtures partition all triangles into exclusive first-use draw vertices with exact tuple bytes", () => {
  assert.equal(REVISION, "185");
  for (const generate of controls) {
    const a = generate();
    const out = toRoleGroupedNeutralBufferGeometry(a, options(a));
    try {
      verify(a, out.geometry, out.sourceVertex);
      if (generate === axial)
        assert.deepEqual(
          [groupCounts(a), a.metadata.vertices, out.sourceVertex.length],
          [[198, 33, 33], 46, 68],
        );
      if (generate === strip)
        assert.deepEqual(
          [groupCounts(a), a.metadata.vertices, out.sourceVertex.length],
          [[576, 576, 240], 234, 314],
        );
      if (generate === cuff) {
        assert.deepEqual(
          [groupCounts(a), a.metadata.vertices, out.sourceVertex.length],
          [[1848, 1848, 264], 660, 748],
        );
        assert.ok(a.position.some((x) => Object.is(x, -0)));
        assert.ok(
          out.geometry
            .getAttribute("position")
            .array.some((x) => Object.is(x, -0)),
        );
      }
    } finally {
      out.geometry.dispose();
    }
  }
});

test("repeated slots are explicit and do not share draw vertices or mutate the neutral source/default API", () => {
  const a = wrapped();
  const o = { slots: { front: 1, back: 1, rim: 1 }, materialCount: 2 } as const;
  const meta = structuredClone(a.metadata);
  const input = Object.values(a).filter(ArrayBuffer.isView) as NumericView[];
  const before = input.map((v) => Buffer.from(bytes(v)));
  const grouped = toRoleGroupedNeutralBufferGeometry(a, o);
  const again = toRoleGroupedNeutralBufferGeometry(a, o);
  const normalApi = toNeutralBufferGeometry(a);
  try {
    const one = verify(a, grouped.geometry, grouped.sourceVertex, [1, 1, 1]);
    const two = verify(a, again.geometry, again.sourceVertex, [1, 1, 1]);
    assert.deepEqual(grouped.sourceVertex, again.sourceVertex);
    assert.deepEqual(normalApi.groups, []);
    assert.deepEqual(normalApi.userData, {});
    const twoBytes = two.map((v) => Buffer.from(bytes(v)));
    const all = [...one, ...two].map((v) => v.buffer);
    assert.equal(new Set(all).size, all.length);
    for (const v of one) v[0] = 17;
    grouped.geometry.groups[0]!.materialIndex = 0;
    assert.deepEqual(input.map(bytes), before);
    assert.deepEqual(a.metadata, meta);
    assert.equal(a.metadata.materialId, "test-color-sidecar");
    assert.deepEqual(two.map(bytes), twoBytes);
    for (const v of input) v[0] = 0;
    assert.deepEqual(two.map(bytes), twoBytes);
    assert.equal(again.geometry.groups[0]?.materialIndex, 1);
  } finally {
    grouped.geometry.dispose();
    again.geometry.dispose();
    normalApi.dispose();
  }
});

test("both forms of skin keep absolute Three CPU morph positions at every seam copy and five weights", () => {
  const weights = [0, 0.25, 0.5, 0.75, 1] as const;
  for (const generate of [strip, cuff, spread, wrapped]) {
    const a = generate();
    const out = toRoleGroupedNeutralBufferGeometry(a, skinOptions);
    const base = toNeutralBufferGeometry(a);
    const material = new MeshBasicMaterial();
    try {
      const g = new Mesh(out.geometry, material),
        b = new Mesh(base, material);
      const gp = new Vector3(),
        bp = new Vector3();
      assert.equal(g.morphTargetInfluences?.length, 1);
      assert.equal(b.morphTargetInfluences?.length, 1);
      for (const w of weights) {
        g.morphTargetInfluences![0] = b.morphTargetInfluences![0] = w;
        for (const [i, src] of out.sourceVertex.entries()) {
          assert.deepEqual(
            g.getVertexPosition(i, gp).toArray(),
            b.getVertexPosition(src, bp).toArray(),
          );
        }
      }
    } finally {
      out.geometry.dispose();
      base.dispose();
      material.dispose();
    }
  }
});

function affine(sx: number) {
  return new Matrix4().set(
    sx,
    1,
    0,
    0.25,
    0,
    2,
    0,
    -0.5,
    0,
    0,
    0.5,
    2,
    0,
    0,
    0,
    1,
  );
}

for (const [generate, sx] of [
  [bent, 3],
  [cuff, -3],
  [wrapped, -3],
] as const) {
  test(
    generate.name +
      " affine bake preserves draw roles, tuples, and pose bounds",
    () => {
      const a = generate();
      const matrix = affine(sx);
      const savedMatrix = matrix.toArray();
      const input = Object.values(a).filter(
        ArrayBuffer.isView,
      ) as NumericView[];
      const before = input.map((v) => Buffer.from(bytes(v)));
      const unbaked = toRoleGroupedNeutralBufferGeometry(a, options(a));
      const { geometry, sourceVertex } = toRoleGroupedNeutralBufferGeometry(
        a,
        options(a),
        matrix,
      );
      const baked = toNeutralBufferGeometry(a, matrix);
      const material = new MeshBasicMaterial();
      try {
        assert.deepEqual(geometry.groups, unbaked.geometry.groups);
        assert.deepEqual(sourceVertex, unbaked.sourceVertex);
        assert.equal(geometry.morphTargetsRelative, false);
        assert.deepEqual(baked.groups, []);

        const index = geometry.getIndex()?.array;
        const localIndex = unbaked.geometry.getIndex()?.array;
        assert.ok(
          index instanceof Uint16Array && localIndex instanceof Uint16Array,
        );
        assert.equal(index.length, a.index.length);
        for (let i = 0; i < index.length; i += 3) {
          const b = i + (sx < 0 ? 2 : 1);
          const c = i + (sx < 0 ? 1 : 2);
          assert.equal(index[i], localIndex[i]);
          assert.equal(index[i + 1], localIndex[b]);
          assert.equal(index[i + 2], localIndex[c]);
          assert.equal(sourceVertex[index[i]!], a.index[i]);
          assert.equal(sourceVertex[index[i + 1]!], a.index[b]);
          assert.equal(sourceVertex[index[i + 2]!], a.index[c]);
        }

        const owners: NumericView[] = [
          ...input,
          index,
          sourceVertex,
          floatCopy(geometry.getAttribute("color"), a.color, 3, sourceVertex),
        ];
        for (const name of ["position", "normal"] as const) {
          const base = baked.getAttribute(name).array;
          assert.ok(base instanceof Float32Array);
          owners.push(
            floatCopy(geometry.getAttribute(name), base, 3, sourceVertex),
          );
          if ("uv" in a) {
            const target = baked.morphAttributes[name]?.[0]?.array;
            assert.ok(target instanceof Float32Array);
            const output = geometry.morphAttributes[name];
            assert.equal(output?.length, 1);
            owners.push(floatCopy(output?.[0], target, 3, sourceVertex));
          }
        }
        if ("uv" in a) {
          owners.push(
            floatCopy(geometry.getAttribute("uv"), a.uv, 2, sourceVertex),
          );
        } else {
          assert.equal(geometry.getAttribute("uv"), undefined);
          assert.deepEqual(geometry.morphAttributes, {});
        }
        assert.equal(geometry.getAttribute("tangent"), undefined);
        assert.equal(Object.hasOwn(geometry.morphAttributes, "tangent"), false);
        assert.equal(new Set(owners.map((v) => v.buffer)).size, owners.length);

        geometry.computeBoundingBox();
        geometry.computeBoundingSphere();
        baked.computeBoundingBox();
        baked.computeBoundingSphere();
        assert.ok(geometry.boundingBox && geometry.boundingSphere);
        assert.deepEqual(geometry.boundingBox, baked.boundingBox);
        assert.deepEqual(geometry.boundingSphere, baked.boundingSphere);

        const mesh = new Mesh(geometry, material);
        const reference = new Mesh(baked, material);
        if ("uv" in a) {
          assert.ok(
            mesh.morphTargetInfluences && reference.morphTargetInfluences,
          );
          const p = new Vector3(),
            q = new Vector3();
          for (const weight of [0, 0.25, 0.5, 0.75, 1]) {
            mesh.morphTargetInfluences[0] = reference.morphTargetInfluences[0] =
              weight;
            for (const [i, source] of sourceVertex.entries()) {
              mesh.getVertexPosition(i, p);
              reference.getVertexPosition(source, q);
              assert.ok(p.equals(q), `position ${i} at ${weight}`);
              assert.ok(geometry.boundingBox.distanceToPoint(p) <= 1e-12);
              assert.ok(geometry.boundingSphere.distanceToPoint(p) <= 1e-12);
            }
          }
        }
        assert.deepEqual(input.map(bytes), before);
        assert.deepEqual(matrix.toArray(), savedMatrix);
      } finally {
        material.dispose();
        baked.dispose();
        geometry.dispose();
        unbaked.geometry.dispose();
      }
    },
  );
}

for (const transform of [undefined, affine(-3)]) {
  test(`Three r185 CPU raycasts select the wall and cap slots (${transform ? "reflected" : "local"})`, (t) => {
    const input = axial();
    const { geometry: g } = toRoleGroupedNeutralBufferGeometry(
      input,
      tubeOptions,
      transform,
    );
    const materials = [0x0000ff, 0xff0000, 0xaaaaaa, 0x00ff00].map(
      (color) => new MeshBasicMaterial({ color }),
    );
    try {
      const mesh = new Mesh(g, materials);
      assert.equal(mesh.material, materials);
      const basis = transform && new Matrix3().getNormalMatrix(transform);
      const position = (i: number) =>
        new Vector3().fromArray(input.position, 3 * input.index[i]!);
      const hits = g.groups.map(({ start }, role) => {
        const a = position(start),
          b = position(start + 1),
          c = position(start + 2);
        // Aim from the original outward side after transforming; using the
        // output face normal here would let incorrect reflected winding pass.
        const n = b.clone().sub(a).cross(c.clone().sub(a));
        const midpoint = a.clone().add(b).add(c).divideScalar(3);
        if (transform && basis) {
          n.applyMatrix3(basis);
          midpoint.applyMatrix4(transform);
        }
        n.normalize();
        const ray = new Raycaster(
          midpoint.addScaledVector(n, 0.002),
          n.negate(),
          0,
          0.005,
        );
        const hit = ray.intersectObject(mesh)[0];
        assert.equal(hit?.faceIndex, start / 3);
        assert.equal(hit?.face?.materialIndex, [3, 1, 0][role]);
        return hit?.face?.materialIndex;
      });
      t.diagnostic(JSON.stringify({ revision: REVISION, slots: hits }));
    } finally {
      g.dispose();
      for (const m of materials) m.dispose();
    }
  });
}

test("the actual Uint16 near-threshold tube promotes after splits and wide indices remain Uint32", (t) => {
  const near = buildOrganicTube({
    organId: "test-near-index-promotion",
    points: [
      [0, 0, 0],
      [0, 1.4, 0],
    ],
    segments: 432,
    sides: 151,
    radius: 0.13,
    endRadius: 0.11,
  });
  for (const [a, inputCount, outputCount] of [
    [near, 65385, 65687],
    [wide(), 65536, 65838],
  ] as const) {
    const unchanged = Buffer.from(bytes(a.index));
    assert.equal(a.metadata.vertices, inputCount);
    assert.equal(a.index.constructor, a === near ? Uint16Array : Uint32Array);
    const out = toRoleGroupedNeutralBufferGeometry(a, tubeOptions);
    try {
      assert.equal(out.sourceVertex.length, outputCount);
      const index = out.geometry.getIndex()?.array;
      assert.ok(index instanceof Uint32Array);
      assert.ok(index.some((i) => i > 65535));
      verify(a, out.geometry, out.sourceVertex);
      assert.equal(bytes(a.index).compare(unchanged), 0);
      t.diagnostic(
        JSON.stringify({
          input: inputCount,
          output: outputCount,
          indexBits: 32,
        }),
      );
    } finally {
      out.geometry.dispose();
    }
  }
});

test("rejects in-range tube cap swaps, role swaps, reversed or rotated triangles, and altered periodic wrap", () => {
  const tube = axial(),
    shape = strip(),
    petal = wrapped(),
    period = cuff();
  function swapped(
    xs: Uint16Array | Uint32Array,
    first: number,
    second: number,
    count: number,
  ) {
    const result = xs.slice();
    result.set(xs.subarray(first, first + count), second);
    result.set(xs.subarray(second, second + count), first);
    return result;
  }
  const p = petal.index.slice(),
    q = shape.index.slice(),
    wrap = period.index.slice();
  [p[1], p[2]] = [p[2]!, p[1]!];
  [q[0], q[1], q[2]] = [q[1]!, q[2]!, q[0]!];
  const seam = 6 * (period.metadata.columns - 1) + 1;
  assert.equal(period.index[seam], 0);
  wrap[seam] = 1;
  for (const [bad, first] of [
    [{ ...tube, index: swapped(tube.index, 198, 231, 33) }, 198],
    [{ ...shape, index: swapped(shape.index, 0, 576, 576) }, 0],
    [{ ...petal, index: p }, 1],
    [{ ...shape, index: q }, 0],
    [{ ...period, index: wrap }, seam],
  ] as const) {
    const unchanged = Buffer.from(bytes(bad.index));
    assert.ok(bad.index.every((v) => v < bad.metadata.vertices));
    for (const transform of [undefined, affine(-3)]) {
      assert.throws(
        () => toRoleGroupedNeutralBufferGeometry(bad, options(bad), transform),
        (e) =>
          e instanceof RangeError &&
          e.message.includes(bad.metadata.meshId) &&
          e.message.includes("index[" + first + "]") &&
          /canonical/.test(e.message),
      );
    }
    assert.equal(bytes(bad.index).compare(unchanged), 0);
  }
});

test("reports invalid affine operands and Float32 collapse on the grouped path", () => {
  const a = axial();
  const projective = affine(-3);
  projective.elements[3] = 0.1;
  for (const [transform, error] of [
    [null, /test-axial.*transform.*finite Matrix4/],
    [affine(0), /test-axial.*transform.*nonsingular/],
    [projective, /test-axial.*transform.*affine Matrix4/],
    [
      new Matrix4().makeTranslation(0, Infinity, 0),
      /test-axial.*transform.*finite/,
    ],
    [
      new Matrix4().makeTranslation(2 ** 30, 2 ** 30, 2 ** 30),
      /test-axial.*position triangle\[0\].*lost area/,
    ],
  ] as const) {
    assert.throws(
      () =>
        toRoleGroupedNeutralBufferGeometry(
          a,
          tubeOptions,
          transform as Matrix4,
        ),
      error,
    );
  }

  const petal = wrapped();
  const foldedPosition = petal.foldedPosition.slice();
  const from = 3 * petal.index[0]!;
  foldedPosition.copyWithin(3 * petal.index[1]!, from, from + 3);
  assert.throws(
    () =>
      toRoleGroupedNeutralBufferGeometry(
        { ...petal, foldedPosition },
        skinOptions,
        affine(-3),
      ),
    /test-wrapped.*foldedPosition triangle\[0\].*lost area/,
  );
});

test("requires exact owned data-only material slots and a bounded material count without invoking getters", () => {
  const tube = axial();
  let read = 0;
  const trap = {
    baseCap: 1,
    tipCap: 0,
    get wall() {
      read++;
      return 3;
    },
  };
  const getter = {
    get slots() {
      read++;
      return tubeOptions.slots;
    },
    materialCount: 4,
  };
  const inherited = Object.assign(Object.create({ wall: 3 }), {
    baseCap: 1,
    tipCap: 0,
  });
  for (const bad of [
    undefined,
    null,
    [],
    getter,
    { ...tubeOptions, [Symbol("slot")]: 7 },
    { ...tubeOptions, extra: true },
    { ...tubeOptions, slots: null },
    { ...tubeOptions, slots: trap },
    { ...tubeOptions, slots: inherited },
    { ...tubeOptions, slots: skinOptions.slots },
    { ...tubeOptions, slots: { wall: 3, tipCap: 0 } },
    { ...tubeOptions, slots: { ...tubeOptions.slots, rim: 0 } },
    { ...tubeOptions, slots: { ...tubeOptions.slots, [Symbol("wall")]: 3 } },
    ...[-1, 0.25, 4, Infinity, "3"].map((wall) => ({
      ...tubeOptions,
      slots: { ...tubeOptions.slots, wall },
    })),
    ...[-1, 0, 1.75, Infinity, NaN, 65537].map((materialCount) => ({
      ...tubeOptions,
      materialCount,
    })),
  ]) {
    assert.throws(
      () => toRoleGroupedNeutralBufferGeometry(tube, bad as unknown as Options),
      /test-axial.*(?:options|slots|materialCount)/,
    );
  }
  assert.equal(read, 0);
});

test("retains the packed layout guards for missing, aliased, detached, wrong-width and corrupt operands", () => {
  const tube = axial(),
    shell = strip(),
    petal = spread();
  const detached = axial();
  assert.ok(detached.index.buffer instanceof ArrayBuffer);
  structuredClone(detached.index, { transfer: [detached.index.buffer] });
  const broken = petal.foldedNormal.slice();
  broken[7] = NaN;
  const missing = { ...petal } as Partial<typeof petal>;
  delete missing.uv;
  let read = 0;
  const borrowed = {
    ...shell.metadata,
    get columns() {
      read++;
      return shell.metadata.columns;
    },
  };
  for (const [sample, err] of [
    [detached, /index.*(?:layout|count)/],
    [{ ...tube, color: tube.position }, /color.*aliased/],
    [{ ...tube, index: new Uint32Array(tube.index) }, /index.*Uint16Array/],
    [
      {
        ...shell,
        metadata: { ...shell.metadata, stride: shell.metadata.stride + 1 },
      },
      /metadata.*dimensions/,
    ],
    [{ ...shell, metadata: borrowed }, /metadata.*(?:data|accessor)/],
    [missing, /uv/],
    [{ ...petal, foldedNormal: broken }, /foldedNormal\[7\].*non-finite/],
  ] as const) {
    const a = sample as Input;
    assert.throws(() => toRoleGroupedNeutralBufferGeometry(a, options(a)), err);
  }
  assert.equal(read, 0);
});

function omitMetadata(m: Input["metadata"], field: string) {
  return Object.fromEntries(Object.entries(m).filter(([key]) => key !== field));
}

const mismatchedRoleMetadata: {
  name: string;
  create: () => Input;
  revise: (m: Input["metadata"]) => object;
  field: RegExp;
}[] = [
  {
    name: "tube tip-before-base and inward",
    create: axial,
    revise: (m) => ({ ...m, winding: "tip-before-base; inward CW" }),
    field: /metadata\.winding.*canonical/,
  },
  {
    name: "shell rim-first and reversed front",
    create: strip,
    revise: (m) => ({ ...m, winding: "rim-first; reversed front" }),
    field: /metadata\.winding.*canonical/,
  },
  {
    name: "petal back-first and clockwise",
    create: spread,
    revise: (m) => ({ ...m, topology: "back-front-perimeter;cw" }),
    field: /metadata\.topology.*canonical/,
  },
  {
    name: "tube missing winding",
    create: axial,
    revise: (m) => omitMetadata(m, "winding"),
    field: /metadata\.winding.*missing/,
  },
  {
    name: "petal missing topology",
    create: spread,
    revise: (m) => omitMetadata(m, "topology"),
    field: /metadata\.topology.*missing/,
  },
  {
    name: "conflicting shell layout and sealed-petal algorithm",
    create: strip,
    revise: (m) => ({ ...m, algorithm: "lc.sealed-petal/1" }),
    field: /metadata\.algorithm.*conflict/i,
  },
];

for (const { name, create, revise, field } of mismatchedRoleMetadata) {
  test("rejects contradictory canonical role metadata: " + name, () => {
    const original = create();
    const unchanged = Buffer.from(bytes(original.index));
    const manifest = structuredClone(original.metadata);
    const bad = { ...original, metadata: revise(original.metadata) } as Input;
    assert.equal(bad.index, original.index);
    assert.throws(
      () => toRoleGroupedNeutralBufferGeometry(bad, options(original)),
      (e) =>
        e instanceof RangeError &&
        e.message.includes(original.metadata.meshId) &&
        field.test(e.message),
    );
    assert.equal(bytes(original.index).compare(unchanged), 0);
    assert.deepEqual(original.metadata, manifest);
  });
}
