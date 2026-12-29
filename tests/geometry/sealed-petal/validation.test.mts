import assert from "node:assert/strict";
import { test } from "node:test";
import { job, scroll } from "./controls.mjs";
import {
  assertPetal,
  samplePetal,
  evaluatePetalPose,
  type Petal,
} from "../../../packages/geometry/src/sealed-petal/index.mjs";

test("bound the resolution, seed and dimensions before entering authored code", () => {
  let calls = 0;
  const recipe = {
    ...scroll,
    prepare(seed: number) {
      calls++;
      return scroll.prepare(seed);
    },
  };
  for (const bad of [-1, 0.1, NaN, Infinity, 2 ** 32])
    assert.throws(() => samplePetal({ ...job, seed: bad }, recipe), /seed/);
  for (const bad of [-1, 0.5, 129, Infinity])
    assert.throws(
      () => samplePetal(job, { ...recipe, marginTeeth: bad }),
      /marginTeeth/,
    );
  for (const bad of [0, -1, NaN, Infinity])
    for (const key of ["length", "width", "thickness"])
      assert.throws(
        () => samplePetal(job, { ...recipe, [key]: bad }),
        new RegExp(key),
      );
  assert.throws(
    () => samplePetal({ ...job, quality: "constructor" as "low" }, recipe),
    /quality/,
  );
  assert.throws(
    () => samplePetal({ ...job, organId: "\n" }, recipe),
    /organId/,
  );
  assert.equal(calls, 0);
});
for (const [bad, key] of [
  [NaN, "open"],
  [Infinity, "folded"],
  [Number.MAX_VALUE, "open"],
  [1.1, "color"],
] as const) {
  test("non-representable " + key + " sample " + bad, () => {
    assert.throws(
      () =>
        samplePetal(job, {
          ...scroll,
          prepare(seed) {
            const f = scroll.prepare(seed);
            return (u, t) => ({ ...f(u, t), [key]: [bad, 0, 0] });
          },
        }),
      new RegExp("study.panel.*study.blade.*" + key + ".*0"),
    );
  });
}
test("reject collapsed source midsurface and thickness lost on F32 emission", () => {
  assert.throws(
    () =>
      samplePetal(job, {
        ...scroll,
        prepare: () => () => ({
          open: [1, 1, 1],
          folded: [2, 2, 2],
          color: [0, 0, 0],
        }),
      }),
    /open.*triangle/,
  );
  assert.throws(
    () => samplePetal(job, { ...scroll, thickness: 1e-48 }),
    /triangle|thickness/,
  );
});
test("valid flat endpoints with collapsed interpolation are not a valid sampled morph", () => {
  assert.throws(
    () =>
      samplePetal(job, {
        ...scroll,
        prepare: () => (u, t) => ({
          open: [u, t, 0],
          folded: [1 - u, 1 - t, 0],
          color: [0.8, 0.8, 0.8],
        }),
      }),
    /0\.5.*triangle/,
  );
});
test("the folded endpoint preserves stored coordinates despite cancellation", () => {
  const m = samplePetal(job, {
    ...scroll,
    prepare: () => (u, t) => ({
      open: [2 ** 60 * (1 + u), t, 0],
      folded: [u, t, 0],
      color: [0.8, 0.8, 0.8],
    }),
  });

  const pose = evaluatePetalPose(m, 1);
  assert.deepEqual(pose.position, new Float64Array(m.foldedPosition));
  const next = evaluatePetalPose(m, 1);
  assert.notEqual(pose.position.buffer, pose.normal.buffer);
  assert.notEqual(pose.position.buffer, next.position.buffer);
  assert.notEqual(pose.normal.buffer, next.normal.buffer);
});
const mutations: readonly [string, (m: Petal) => void, RegExp][] = [
  [
    "flipped rim",
    (m) => {
      const i = m.index.length - 2;
      [m.index[i], m.index[i + 1]] = [m.index[i + 1]!, m.index[i]!];
    },
    /index/,
  ],
  [
    "missing triangle",
    (m) => {
      m.index = m.index.slice(3);
    },
    /index/,
  ],
  [
    "escaped vertex",
    (m) => {
      m.index[7] = m.metadata.vertices;
    },
    /index.*7/,
  ],
  [
    "wrong index type",
    (m) => {
      m.index = Uint32Array.from(m.index);
    },
    /index/,
  ],
  [
    "flat triangle",
    (m) => {
      m.position.copyWithin(3, 0, 3);
    },
    /triangle/,
  ],
  ["stale folded normals", (m) => m.foldedNormal.set(m.normal), /foldedNormal/],
  [
    "inverted shading",
    (m) => {
      m.normal[2] = -m.normal[2]!;
    },
    /normal/,
  ],
  [
    "tampered chart",
    (m) => {
      m.uv[4] = 0.5;
    },
    /uv/,
  ],
  [
    "wrong color",
    (m) => {
      m.color[8] = Infinity;
    },
    /color/,
  ],
  [
    "invalid input",
    (m) => {
      m.foldedPosition[1] = NaN;
    },
    /foldedPosition/,
  ],
  [
    "lost storage ownership",
    (m) => {
      m.foldedNormal = m.normal;
    },
    /foldedNormal/,
  ],
  [
    "extra backing store",
    (m) => {
      m.position = new Float32Array(m.position.length + 1).subarray(1);
    },
    /position/,
  ],
  [
    "altered source units",
    (m) => Object.assign(m.metadata, { sourceUnitScale: 1 }),
    /sourceUnitScale/,
  ],
  [
    "fabricated tangent",
    (m) => Object.assign(m.metadata, { tangent: "generated" }),
    /tangent/,
  ],
];
for (const [name, mutate, reason] of mutations)
  test("post-handoff: " + name, () => {
    const m = structuredClone(samplePetal(job, scroll));
    mutate(m);
    assert.throws(
      () => assertPetal(m),
      (e: Error) => {
        assert.match(e.message, /study.panel.*study.blade/);
        assert.match(e.message, reason);
        return true;
      },
    );
  });
test("invalid weights and damaged endpoint are rejected before pose delivery", () => {
  const m = samplePetal(job, scroll);
  for (const w of [-0.1, 1.1, NaN, Infinity])
    assert.throws(() => evaluatePetalPose(m, w), /weight/);
  m.foldedNormal.fill(0);
  assert.throws(() => evaluatePetalPose(m, 0), /foldedNormal/);
});
test("reject wrong envelope, surplus channel, implicit array properties and shared backing store", () => {
  const p = samplePetal(job, scroll);
  assert.throws(
    () => assertPetal({ ...p, tangent: p.normal } as Petal),
    /layout/,
  );
  assert.throws(() => assertPetal(Object.create(p)), /layout/);
  const bad = structuredClone(p);
  bad.normal = new Float32Array(new SharedArrayBuffer(p.normal.byteLength));
  bad.normal.set(p.normal);
  assert.throws(() => assertPetal(bad), /normal/);
});
test("reject ambiguous JSON negative-zero job controls", () => {
  assert.throws(() => samplePetal({ ...job, seed: -0 }, scroll), /seed/);
  assert.throws(
    () => samplePetal(job, { ...scroll, marginTeeth: -0 }),
    /marginTeeth/,
  );
});
test("invalid recipe shape, malformed colors and missing endpoint fail with site context", () => {
  assert.throws(
    () => samplePetal(job, { ...scroll, prepare: () => null! }),
    /point sampler/,
  );
  for (const field of ["folded", "color", "open"] as const) {
    assert.throws(
      () =>
        samplePetal(job, {
          ...scroll,
          prepare(seed) {
            const sample = scroll.prepare(seed);
            return (u, v) => ({ ...sample(u, v), [field]: [1, 1] });
          },
        }),
      new RegExp("study.blade.*" + field + ".*0"),
    );
  }
});
test("post-handoff: coordinate matrix cannot acquire a sparse tail", () => {
  const panel = samplePetal(job, scroll);
  Object.defineProperty(panel.metadata.sourceToLocal, "length", { value: 17 });
  assert.throws(() => assertPetal(panel), /sourceToLocal/);
});
test("post-handoff: metadata cannot acquire hidden functions or a shape-changing serializer", () => {
  const panel = samplePetal(job, scroll);
  Object.defineProperty(panel.metadata, "toJSON", { value: () => null });
  assert.throws(() => assertPetal(panel), /metadata/);
});
