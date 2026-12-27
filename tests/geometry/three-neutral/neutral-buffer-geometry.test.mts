import assert from "node:assert/strict";
import test from "node:test";
import {
  BufferAttribute,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  REVISION,
  Vector3,
  type BufferGeometry,
} from "three";
import { toNeutralBufferGeometry } from "../../../packages/three/src/geometry/neutral-buffer-geometry.mjs";
import {
  axial,
  bent,
  cuff,
  spread,
  strip,
  wide,
  wrapped,
} from "./controls.mjs";

const cases = [axial, bent, wide, strip, cuff, spread, wrapped] as const;
type Input = ReturnType<(typeof cases)[number]>;
type Floats = Float32Array | Float64Array;
type View = Floats | Uint16Array | Uint32Array;

function bytes(a: View) {
  return Buffer.from(a.buffer, a.byteOffset, a.byteLength);
}

function endpoint(input: Input) {
  if ("foldedPosition" in input)
    return { p: input.foldedPosition, n: input.foldedNormal };
  if ("closedPosition" in input)
    return { p: input.closedPosition, n: input.closedNormal };
  return null;
}

function exact(
  attribute: unknown,
  array: Float32Array | Uint16Array | Uint32Array,
  itemSize: number,
  label: string,
) {
  assert.ok(attribute instanceof BufferAttribute, label);
  assert.equal(attribute.itemSize, itemSize, label);
  assert.equal(attribute.count, array.length / itemSize, label);
  assert.equal(attribute.normalized, false, label);
  assert.equal(attribute.array.constructor, array.constructor, label);
  assert.notEqual(attribute.array.buffer, array.buffer, label);
  assert.equal(bytes(array).compare(bytes(attribute.array as View)), 0, label);
  return attribute.array;
}

function verifyPayload(input: Input, g: BufferGeometry) {
  const morph = endpoint(input);
  const verify = (
    name: string,
    a: Float32Array | Uint16Array | Uint32Array,
    width: number,
  ) => {
    const attribute = name === "index" ? g.getIndex() : g.getAttribute(name);
    return exact(attribute, a, width, name);
  };

  const owned = [
    verify("index", input.index, 1),
    verify("position", input.position, 3),
    verify("normal", input.normal, 3),
    verify("color", input.color, 3),
  ];
  if (morph && "uv" in input) {
    owned.push(
      verify("uv", input.uv, 2),
      exact(g.morphAttributes.position?.[0], morph.p, 3, "target position"),
      exact(g.morphAttributes.normal?.[0], morph.n, 3, "target normal"),
    );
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
    assert.notEqual(bytes(morph.n).compare(bytes(input.normal)), 0);
  } else {
    assert.deepEqual(Object.keys(g.attributes).sort(), [
      "color",
      "normal",
      "position",
    ]);
    assert.deepEqual(Object.keys(g.morphAttributes), []);
  }
  assert.equal(g.morphTargetsRelative, false);
  assert.deepEqual(g.groups, []);
  assert.deepEqual(g.userData, {});
  assert.equal(g.boundingBox, null);
  assert.equal(g.boundingSphere, null);
  const owners = new Set(owned.map((a) => a.buffer));
  assert.equal(owners.size, owned.length);
  return owned;
}

test("converts the seven live neutral profiles and retains actual index widths and bytes", () => {
  assert.equal(REVISION, "185");
  for (const generate of cases) {
    const input = generate();
    const geometry = toNeutralBufferGeometry(input);
    try {
      const copied = verifyPayload(input, geometry);
      if (generate === wide) {
        assert.equal(input.metadata.vertices, 65536);
        assert.ok(input.index.includes(65535));
        assert.ok(geometry.getIndex()?.array instanceof Uint32Array);
      } else {
        assert.ok(geometry.getIndex()?.array instanceof Uint16Array);
      }
      // A real cuff contains negative zero in both endpoint position streams.
      // The exact-byte comparator above must cover that budget-free sign bit.
      if (generate === cuff) {
        const closed = endpoint(input);
        assert.ok(input.position.some((x) => Object.is(x, -0)));
        assert.ok(closed?.p.some((x) => Object.is(x, -0)));
      }
      console.log(
        JSON.stringify({
          profile: input.metadata.meshId,
          vertices: input.metadata.vertices,
          triangles: input.index.length / 3,
          indexBits: input.index.BYTES_PER_ELEMENT * 8,
          attributeBytes: copied.reduce((n, a) => n + a.byteLength, 0),
        }),
      );
    } finally {
      geometry.dispose();
    }
  }
});

for (const generate of [bent, strip, wrapped] as const) {
  test(
    generate.name +
      " transfer owns all views; neither result nor caller metadata is changed",
    () => {
      const input = generate();
      const m = input.metadata,
        saved = structuredClone(m);
      const origin = Object.values(input).filter(ArrayBuffer.isView) as View[];
      const original = origin.map((a) => a.slice());
      const g = toNeutralBufferGeometry(input);
      const other = toNeutralBufferGeometry(input);
      try {
        const a = verifyPayload(input, g);
        const b = verifyPayload(input, other);
        assert.notEqual(g, other);
        const everyOwner = [...origin, ...a, ...b].map((v) => v.buffer);
        assert.equal(new Set(everyOwner).size, everyOwner.length);
        const prior = b.map((v) => v.slice());
        for (const v of a) v[0] = 7;
        for (let i = 0; i < origin.length; i++)
          assert.equal(bytes(origin[i]!).compare(bytes(original[i]!)), 0);
        for (const v of origin) v[0] = 1;
        for (const [i, v] of b.entries())
          assert.equal(bytes(v as View).compare(bytes(prior[i]! as View)), 0);
        for (const v of a) assert.equal(v[0], 7);
        assert.strictEqual(input.metadata, m);
        assert.deepEqual(m, saved);
        assert.deepEqual(g.userData, {});
      } finally {
        other.dispose();
        g.dispose();
      }
    },
  );
}

for (const generate of [strip, cuff, spread, wrapped] as const) {
  test(
    generate.name +
      " absolute CPU Mesh morph agrees at endpoints and three intermediate weights",
    () => {
      const input = generate();
      const closed = endpoint(input);
      assert.ok(closed);
      const g = toNeutralBufferGeometry(input);
      const material = new MeshBasicMaterial(),
        mesh = new Mesh(g, material);
      const weights = mesh.morphTargetInfluences;
      const p = new Vector3();
      let maxDelta = 0;
      try {
        assert.equal(weights?.length, 1);
        assert.ok(weights);
        for (const w of [0, 0.25, 0.5, 0.75, 1]) {
          weights[0] = w;
          for (let i = 0; i < input.metadata.vertices; i++) {
            mesh.getVertexPosition(i, p);
            for (let k = 0; k < 3; k++) {
              const j = 3 * i + k,
                start = input.position[j]!;
              maxDelta = Math.max(
                maxDelta,
                Math.abs(
                  p.getComponent(k) - (start + (closed.p[j]! - start) * w),
                ),
              );
            }
          }
        }
        assert.equal(maxDelta, 0);

        // Prove that the real CPU check distinguishes absolute data passed as
        // relative deltas, not just typed lengths common to both conventions.
        const i = Math.floor(input.metadata.vertices / 3),
          j = 3 * i + 1;
        weights[0] = 0.5;
        const right = mesh.getVertexPosition(i, p).y;
        assert.equal(
          right,
          input.position[j]! + (closed.p[j]! - input.position[j]!) * 0.5,
        );
        g.morphTargetsRelative = true;
        assert.notEqual(mesh.getVertexPosition(i, p).y, right);
        console.log(
          JSON.stringify({
            profile: input.metadata.meshId,
            weights: 5,
            maxDelta,
          }),
        );
      } finally {
        material.dispose();
        g.dispose();
      }
    },
  );
}

for (const [generate, sx] of [
  [bent, 3],
  [cuff, -3],
  [wrapped, -3],
] as const) {
  test(generate.name + " affine bake preserves winding and corresponding poses", () => {
    const input = generate();
    const closed = endpoint(input);
    const reflected = sx < 0;
    const matrix = new Matrix4().set(
      sx, 1, 0, 0.25,
      0, 2, 0, -0.5,
      0, 0, 0.5, 2,
      0, 0, 0, 1,
    );
    const transform = matrix.toArray();
    const sources = Object.values(input).filter(ArrayBuffer.isView) as View[];
    const saved = sources.map((a) => bytes(a).toString("hex"));
    const geometry = toNeutralBufferGeometry(input, matrix);
    const material = new MeshBasicMaterial();
    const mesh = new Mesh(geometry, material);
    const mix = (
      base: Float32Array,
      target: Float32Array | undefined,
      vertex: number,
      weight: number,
    ) => {
      const p = new Vector3().fromArray(base, 3 * vertex);
      return target
        ? p.lerp(new Vector3().fromArray(target, 3 * vertex), weight)
        : p;
    };
    const covector = ({ x, y, z }: Vector3) =>
      new Vector3(x / sx, (y - x / sx) / 2, 2 * z);
    const actual = (vertex: number) =>
      mesh.getVertexPosition(vertex, new Vector3());
    try {
      assert.equal(geometry.morphTargetsRelative, false);
      const index = geometry.getIndex();
      assert.ok(index);
      assert.equal(index.array.constructor, input.index.constructor);
      assert.notEqual(index.array.buffer, input.index.buffer);
      const baseNormal = geometry.getAttribute("normal");
      const endNormal = geometry.morphAttributes.normal?.[0];
      assert.ok(baseNormal instanceof BufferAttribute);
      if (closed) assert.ok(endNormal instanceof BufferAttribute);
      else assert.equal(endNormal, undefined);
      exact(geometry.getAttribute("color"), input.color, 3, "unchanged color");
      if ("uv" in input)
        exact(geometry.getAttribute("uv"), input.uv, 2, "unchanged UV");
      else assert.equal(geometry.getAttribute("uv"), undefined);
      assert.equal(geometry.getAttribute("tangent"), undefined);
      assert.equal(Object.hasOwn(geometry.morphAttributes, "tangent"), false);

      for (const w of closed ? [0, 0.25, 0.5, 0.75, 1] : [0]) {
        if (closed) {
          assert.ok(mesh.morphTargetInfluences);
          mesh.morphTargetInfluences[0] = w;
        }
        for (let i = 0; i < input.metadata.vertices; i++) {
          const { x, y, z } = mix(input.position, closed?.p, i, w);
          const want = new Vector3(sx * x + y + 0.25, 2 * y - 0.5, 0.5 * z + 2);
          assert.ok(actual(i).distanceTo(want) < 5e-7, `position ${i} at ${w}`);
          const direction = new Vector3().fromBufferAttribute(baseNormal, i);
          if (endNormal)
            direction.lerp(new Vector3().fromBufferAttribute(endNormal, i), w);
          const expected = covector(mix(input.normal, closed?.n, i, w));
          assert.ok(direction.distanceTo(expected) < 2e-7, `normal ${i} at ${w}`);
        }
        for (let i = 0; i < index.count; i += 3) {
          const a = input.index[i]!;
          const b = input.index[i + 1]!;
          const c = input.index[i + 2]!;
          const j = index.getX(i + 1);
          const k = index.getX(i + 2);
          assert.equal(index.getX(i), a);
          assert.equal(j, reflected ? c : b);
          assert.equal(k, reflected ? b : c);
          const origin = mix(input.position, closed?.p, a, w);
          const outward = covector(
            mix(input.position, closed?.p, b, w).sub(origin).cross(
              mix(input.position, closed?.p, c, w).sub(origin),
            ),
          );
          const p = actual(a);
          const face = actual(j).sub(p).cross(actual(k).sub(p));
          assert.ok(face.dot(outward) > 0, `triangle ${i / 3} at ${w}`);
        }
      }

      if ("closedPosition" in input) {
        // The periodic cuff is welded, not recharted. Its back skin and
        // wrap triangles have signed UV areas; rim triangles have zero UV area.
        const area = (a: number, b: number, c: number) => {
          const u = input.uv[2 * a]!;
          const v = input.uv[2 * a + 1]!;
          return (
            (input.uv[2 * b]! - u) * (input.uv[2 * c + 1]! - v) -
            (input.uv[2 * b + 1]! - v) * (input.uv[2 * c]! - u)
          );
        };
        let walls = 0;
        let wrapSkin = 0;
        let mirroredSkin = 0;
        for (let i = 0; i < index.count; i += 3) {
          const a = input.index[i]!;
          const b = input.index[i + 1]!;
          const c = input.index[i + 2]!;
          const signed = area(a, b, c);
          assert.equal(
            Math.sign(area(index.getX(i), index.getX(i + 1), index.getX(i + 2))) || 0,
            -Math.sign(signed) || 0,
          );
          if (signed === 0) walls++;
          else {
            if (signed < 0) mirroredSkin++;
            const u = [a, b, c].map((j) => input.uv[2 * j]!);
            if (Math.max(...u) - Math.min(...u) > 0.5) wrapSkin++;
          }
        }
        assert.equal(walls, 4 * input.metadata.columns);
        assert.equal(wrapSkin, 4 * input.metadata.rows);
        assert.equal(mirroredSkin, 2 * input.metadata.columns * input.metadata.rows);
      }
      assert.deepEqual(sources.map((a) => bytes(a).toString("hex")), saved);
      assert.deepEqual(matrix.toArray(), transform);
    } finally {
      material.dispose();
      geometry.dispose();
    }
  });
}

test("rejects invalid and Float32-collapsing affine transforms with the failing field", () => {
  const input = axial();
  const projective = new Matrix4();
  projective.elements[3] = 0.1;
  for (const [matrix, error] of [
    [new Matrix4().makeScale(1, 0, 1), /test-axial.*transform.*nonsingular/],
    [projective, /test-axial.*transform.*affine/],
    [new Matrix4().makeTranslation(0, Infinity, 0), /test-axial.*transform.*finite/],
    [new Matrix4().makeTranslation(1e39, 0, 0), /test-axial.*position\[0\].*non-finite/],
    [new Matrix4().makeTranslation(2 ** 30, 2 ** 30, 2 ** 30), /test-axial.*position triangle\[0\].*lost area/],
  ] as const) {
    assert.throws(() => toNeutralBufferGeometry(input, matrix), error);
  }
});

test("rejects a degenerate folded triangle on the transform path", () => {
  const input = wrapped();
  const foldedPosition = input.foldedPosition.slice();
  const a = 3 * input.index[0]!;
  const b = 3 * input.index[1]!;
  foldedPosition.copyWithin(b, a, a + 3);
  assert.throws(
    () => toNeutralBufferGeometry({ ...input, foldedPosition }, new Matrix4().makeScale(-2, 3, 4)),
    /test-wrapped.*foldedPosition triangle\[0\].*lost area/,
  );
});

interface Rejection {
  name: string;
  make: () => { input: Input; bad: Input };
  error: RegExp;
}

function corrupt<T extends Input>(original: () => T, revise: (a: T) => object) {
  return () => {
    const input = original();
    return { input, bad: revise(input) as unknown as Input };
  };
}
const negatives: Rejection[] = [
  {
    name: "nonfinite base coordinate includes site",
    make: corrupt(axial, (a) => {
      const position = a.position.slice();
      position[5] = NaN;
      return { ...a, position };
    }),
    error: /test-axial.*position\[5\].*non-finite/,
  },
  {
    name: "nonfinite target coordinate includes site",
    make: corrupt(wrapped, (a) => {
      const foldedNormal = a.foldedNormal.slice();
      foldedNormal[3] = Infinity;
      return { ...a, foldedNormal };
    }),
    error: /test-wrapped.*foldedNormal\[3\].*non-finite/,
  },
  {
    name: "wrong view length",
    make: corrupt(strip, (a) => ({ ...a, uv: a.uv.slice(1) })),
    error: /test-strip.*uv.*(?:layout|count|length)/,
  },
  {
    name: "wrong triangle record count",
    make: corrupt(strip, (a) => ({ ...a, index: a.index.slice(1) })),
    error: /test-strip.*index.*(?:layout|count|length|record)/,
  },
  {
    name: "outside vertex domain",
    make: corrupt(axial, (a) => {
      const index = a.index.slice();
      index[1] = a.metadata.vertices;
      return { ...a, index };
    }),
    error: /test-axial.*index\[1\].*(?:range|vertex)/,
  },
  {
    name: "wrong native index view width",
    make: corrupt(axial, (a) => ({ ...a, index: new Uint32Array(a.index) })),
    error: /test-axial.*index.*(?:layout|width|Uint16Array)/,
  },
  {
    name: "stale declared width",
    make: corrupt(cuff, (a) => ({
      ...a,
      metadata: { ...a.metadata, indices: "u32" },
    })),
    error: /test-lobed-cuff.*index.*width/,
  },
  {
    name: "declared dimensions do not match vertex spans",
    make: corrupt(axial, (a) => ({
      ...a,
      metadata: { ...a.metadata, sides: a.metadata.sides + 1 },
    })),
    error: /test-axial.*(?:meta|vertices).*(?:count|layout|match)/,
  },
  {
    name: "stale declared target triangle count",
    make: corrupt(wrapped, (a) => ({
      ...a,
      metadata: { ...a.metadata, triangles: a.metadata.triangles + 1 },
    })),
    error: /test-wrapped.*(?:meta|triangles).*(?:count|layout|match)/,
  },
  {
    name: "missing shell endpoint normal",
    make: corrupt(strip, (a) => {
      const { closedNormal: removed, ...bad } = a;
      assert.ok(removed);
      return bad;
    }),
    error: /test-strip.*closedNormal.*(?:missing|required)/,
  },
  {
    name: "mismatched petal target vertex count",
    make: corrupt(wrapped, (a) => ({
      ...a,
      foldedPosition: a.foldedPosition.slice(3),
    })),
    error: /test-wrapped.*foldedPosition.*(?:layout|count|length)/,
  },
  {
    name: "a public-looking relative payload is not accepted",
    make: corrupt(wrapped, (a) => ({
      ...a,
      metadata: { ...a.metadata, morph: "relative" },
    })),
    error: /test-wrapped.*morph.*absolute/,
  },
  {
    name: "unknown schema discriminator",
    make: corrupt(axial, (a) => ({
      ...a,
      metadata: { ...a.metadata, layout: "organic-tube/v2" },
    })),
    error: /test-axial.*layout.*unsupported/,
  },
  {
    name: "unknown declared attribute format",
    make: corrupt(cuff, (a) => ({
      ...a,
      metadata: { ...a.metadata, attributes: "rgba:f32x4" },
    })),
    error: /test-lobed-cuff.*attributes.*(?:layout|format)/,
  },
  {
    name: "wrong petal normal layout",
    make: corrupt(wrapped, (a) => ({
      ...a,
      metadata: {
        ...a.metadata,
        layout: { ...a.metadata.layout, foldedNormal: "f32.xy/8" },
      },
    })),
    error: /test-wrapped.*foldedNormal.*(?:layout|format)/,
  },
  {
    name: "unexpected UV on static tube",
    make: corrupt(axial, (a) => ({
      ...a,
      uv: new Float32Array(2 * a.metadata.vertices),
    })),
    error: /test-axial.*uv.*unexpected/,
  },
  {
    name: "unexpected morph entry on static tube",
    make: corrupt(axial, (a) => ({ ...a, closedPosition: a.position.slice() })),
    error: /test-axial.*closedPosition.*unexpected/,
  },
  {
    name: "unexpected hidden tangent entry",
    make: corrupt(axial, (a) =>
      Object.defineProperty({ ...a }, "tangent", { value: [] }),
    ),
    error: /test-axial.*tangent.*unexpected/,
  },
  {
    name: "mixed folded and closed payload on a folded petal",
    make: corrupt(spread, (a) => ({
      ...a,
      closedNormal: a.foldedNormal.slice(),
    })),
    error: /test-spread.*closedNormal.*unexpected/,
  },
  {
    name: "denies sibling attribute owners that alias",
    make: corrupt(spread, (a) => ({
      ...a,
      foldedPosition: new Float32Array(a.position.buffer),
    })),
    error: /test-spread.*foldedPosition.*(?:alias|owner)/,
  },
  {
    name: "wrong Float64 typed arrays",
    make: corrupt(axial, (a) => ({ ...a, normal: new Float64Array(a.normal) })),
    error: /test-axial.*normal.*(?:layout|Float32Array)/,
  },
  {
    name: "nonzero view byteOffset",
    make: corrupt(axial, (a) => {
      const buffer = new ArrayBuffer(a.color.byteLength + 4);
      const color = new Float32Array(buffer, 4);
      color.set(a.color);
      return { ...a, color };
    }),
    error: /test-axial.*color.*(?:layout|buffer|offset)/,
  },
  {
    name: "detached array",
    make: corrupt(axial, (a) => {
      const color = new Float32Array(a.color);
      structuredClone(color.buffer, { transfer: [color.buffer] });
      return { ...a, color };
    }),
    error: /test-axial.*color.*(?:layout|detach|buffer)/,
  },
  {
    name: "shared array",
    make: corrupt(axial, (a) => {
      const position = new Float32Array(
        new SharedArrayBuffer(a.position.byteLength),
      );
      position.set(a.position);
      return { ...a, position };
    }),
    error: /test-axial.*position.*(?:layout|shared|buffer)/,
  },
  {
    name: "resizable array owner",
    make: corrupt(axial, (a) => {
      const color = new Float32Array(
        new ArrayBuffer(a.color.byteLength, {
          maxByteLength: a.color.byteLength + 4,
        }),
      );
      color.set(a.color);
      return { ...a, color };
    }),
    error: /test-axial.*color.*(?:layout|resize|buffer)/,
  },
];

for (const { name, make, error } of negatives)
  test("rejects " + name + " without mutating caller-owned data", () => {
    const { input, bad } = make();
    const owned = [
      ...new Set([...Object.values(input), ...Object.values(bad)]),
    ].filter(ArrayBuffer.isView) as View[];
    const original = owned.map((v) => ({
      owner: v.buffer,
      data: v.byteLength === 0 ? null : Buffer.from(bytes(v)),
    }));
    const metadata = structuredClone(input.metadata);
    const badMetadata = structuredClone(bad.metadata);
    const prior = Object.getOwnPropertyDescriptors(bad);
    assert.throws(() => toNeutralBufferGeometry(bad), error);
    assert.deepEqual(input.metadata, metadata);
    assert.deepEqual(bad.metadata, badMetadata);
    for (const [i, view] of owned.entries()) {
      const before = original[i]!;
      assert.strictEqual(view.buffer, before.owner);
      if (before.data) assert.equal(bytes(view).compare(before.data), 0);
      else assert.equal(view.byteLength, 0);
    }
    assert.deepEqual(Object.getOwnPropertyDescriptors(bad), prior);
  });
