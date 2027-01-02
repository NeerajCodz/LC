import assert from "node:assert/strict";
import { test } from "node:test";
import {
  assertOrganicTube,
  buildOrganicTube,
  type TubeOptions,
  type TubeMesh,
} from "../../../packages/geometry/src/organic-tube/index.mjs";
import { buildFrozenBorageHair } from "../../../packages/geometry/src/organic-tube/validate.mjs";

const source: TubeOptions = {
  organId: "test.stem",
  points: [
    [0, 0, 0],
    [0, 1, 0],
  ],
  radius: 0.03,
};
test("JSON metadata preserves ownership, uncalibrated source coordinates and missing attributes", () => {
  const a = buildOrganicTube(source),
    b = buildOrganicTube(source);
  assert.deepEqual(a, b);
  assert.deepEqual(a.metadata, JSON.parse(JSON.stringify(a.metadata)));
  assert.equal(a.metadata.organId, "test.stem");
  assert.equal(a.metadata.meshId, "test.stem/tube");
  assert.equal(a.metadata.sourceUnitScale, null);
  assert.equal(a.metadata.legacyToSI, null);
  assert.equal(a.metadata.axes, "right-handed +Y up +Z front");
  assert.deepEqual(
    a.metadata.sourceToLocalColumnMajor,
    [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1],
  );
  assert.deepEqual(Object.keys(a).sort(), [
    "color",
    "frames",
    "index",
    "metadata",
    "normal",
    "position",
  ]);
  for (const k of ["color", "frames", "index", "normal", "position"] as const)
    assert.notEqual(a[k].buffer, b[k].buffer);
  assert.doesNotThrow(() => assertOrganicTube(structuredClone(a)));
});

test("public tube admission stays strict for a legacy two-control bristle", () => {
  const options = {
    organId: "overview.hair0",
    points: [
      [0.04319118708372116, -0.7305842638015747, -0.027877258136868477],
      [0.05722622591063475, -0.726268107486032, -0.04825263161700437],
    ] as const,
    radius: 0.0015,
    endRadius: 0.00025,
    segments: 22,
    sides: 6,
    grain: 0.06,
  };
  const error = {
    name: "RangeError",
    message: /^overview\.hair0\/tube frames\[\d+\]: require right-handed orthonormal section$/,
  };
  assert.throws(() => buildOrganicTube(options), error);
  const legacy = buildFrozenBorageHair(options);
  assert.throws(() => assertOrganicTube(legacy), error);
});

const invalid: [string, Partial<TubeOptions>, RegExp][] = [
  ["flat count", { segments: 0 }, /segments/],
  ["fractional count", { sides: 4.5 }, /sides/],
  ["two sides", { sides: 2 }, /sides/],
  ["over segment limit", { segments: 4097 }, /segments/],
  ["over side limit", { sides: 513 }, /sides/],
  ["allocation overflow", { segments: Number.MAX_SAFE_INTEGER }, /segments/],
  ["combined budget", { segments: 4096, sides: 512 }, /budget/],
  ["point budget", { points: Array(130).fill([0, 0, 0]) }, /points/],
  ["one point", { points: [[0, 0, 0]] }, /points/],
  [
    "NaN point",
    {
      points: [
        [0, 0, 0],
        [0, Number.NaN, 1],
      ],
    },
    /points\[1\]/,
  ],
  [
    "same point",
    {
      points: [
        [0, 0, 0],
        [0, 0, 0],
      ],
    },
    /points/,
  ],
  [
    "backtrack",
    {
      points: [
        [0, 0, 0],
        [1, 0, 0],
        [0.1, 0, 0],
      ],
    },
    /points|tangent/,
  ],
  [
    "infinite chord",
    {
      points: [
        [0, 0, 0],
        [Number.MAX_VALUE, 0, 0],
      ],
    },
    /points|chord/,
  ],
  [
    "loop ends on its own cap",
    {
      points: [
        [0, 0, 0],
        [0.5, 0.5, 0],
        [1, 0, 0],
        [0, 0, 0],
      ],
    },
    /points/,
  ],
  [
    "non-consecutive duplicate",
    {
      points: [
        [0, 0, 0],
        [0.4, 0.4, 0],
        [0.8, 0.1, 0],
        [0, 0, 0],
        [-0.2, -0.1, 0],
      ],
    },
    /points/,
  ],
  ["collapsed section", { flatten: 0 }, /flatten/],
  ["phase", { sectionRoll: Infinity }, /sectionRoll/],
  ["unsafe grain", { grain: 1 }, /grain/],
  ["unparsed color", { color: "palegoldenrod" }, /color/],
  ["invalid tip RGB", { tipColor: "#RRGGBB" }, /tipColor/],
  ["negative tip", { endRadius: -0.02 }, /endRadius/],
  ["zero radius", { radius: 0 }, /radius/],
  ["F32 underflow", { radius: 1e-80 }, /position|radius/],
  ["F32 overflow", { radius: 1e60 }, /position|radius/],
  [
    "F32 centerline collapse",
    {
      points: [
        [1e10, 1e10, 1e10],
        [1e10, 1e10 + 100, 1e10],
      ],
    },
    /position|chord/,
  ],
];
for (const [name, extra, error] of invalid)
  test("input rejects " + name, () => {
    assert.throws(
      () => buildOrganicTube({ ...source, ...extra }),
      (e) =>
        e instanceof Error &&
        e.message.includes("test.stem/tube") &&
        error.test(e.message),
    );
  });
test("organ IDs cannot masquerade as a path", () =>
  assert.throws(
    () => buildOrganicTube({ ...source, organId: "../secret" }),
    /organId/,
  ));

test("the vertex ceiling includes both fan centers", () => {
  const mesh = buildOrganicTube({ ...source, segments: 256, sides: 510 });
  assert.equal(mesh.position.length / 3, 131072);
  assert.deepEqual(mesh.index.subarray(-3), Uint32Array.of(131071, 131069, 130560));
  // A 256 by 512 grid fits only if both fan centers are omitted.
  assert.throws(
    () => buildOrganicTube({ ...source, segments: 255, sides: 512 }),
    /test\.stem\/tube vertex budget/,
  );
});

const invalidMeshes: [string, (m: TubeMesh) => void, RegExp][] = [
  [
    "nonfinite position",
    (m) => {
      m.position[5] = NaN;
    },
    /position\[5\]/,
  ],
  [
    "out-of-range index",
    (m) => {
      m.index[4] = 65535;
    },
    /index\[4\]/,
  ],
  [
    "flipped cap",
    (m) => {
      const n = m.index.length;
      [m.index[n - 1], m.index[n - 2]] = [m.index[n - 2]!, m.index[n - 1]!];
    },
    /index\[/,
  ],
  [
    "broken wrap",
    (m) => {
      m.index[55] = 9;
    },
    /index\[55\]/,
  ],
  [
    "collapsed face",
    (m) => {
      m.position.copyWithin(3, 0, 3);
    },
    /position/,
  ],
  [
    "reversed orientation",
    (m) => {
      for (let i = 0; i < m.position.length; i += 3)
        m.position[i] = m.position[i]! * -1;
    },
    /position/,
  ],
  [
    "misaligned color",
    (m) => {
      Object.assign(m, { color: m.color.subarray(1) });
    },
    /color/,
  ],
  [
    "stray backing bytes",
    (m) => {
      Object.assign(m, {
        color: new Float32Array(m.color.length + 1).subarray(0, m.color.length),
      });
    },
    /color/,
  ],
  [
    "full-span resizable color",
    (m) => {
      const bytes = m.color.byteLength;
      const buffer = new ArrayBuffer(bytes, {
        maxByteLength: bytes + Float32Array.BYTES_PER_ELEMENT,
      });
      const color = new Float32Array(buffer);
      color.set(m.color);
      Object.assign(m, { color });
    },
    /color.*buffer ownership/,
  ],
  [
    "alias",
    (m) => {
      Object.assign(m, { color: m.position });
    },
    /color|alias/,
  ],
  [
    "wrong precision",
    (m) => {
      Object.assign(m, { normal: new Float64Array(m.normal) });
    },
    /normal/,
  ],
  [
    "normal wrong but finite",
    (m) => {
      m.normal[5] = m.normal[5]! + 0.15;
    },
    /normal\[5\]/,
  ],
  [
    "infinite normal",
    (m) => {
      m.normal[2] = Infinity;
    },
    /normal\[2\]/,
  ],
  [
    "frame hand",
    (m) => {
      m.frames[9] = 1;
    },
    /frames\[/,
  ],
  [
    "normal and binormal copied from opposite phase",
    (m) => {
      m.frames[20] = m.frames[20]! * -1;
      m.frames[21] = m.frames[21]! * -1;
    },
    /frames\[/,
  ],
  [
    "interior frame not on its own section",
    (m) => {
      m.frames[13] = m.frames[13]! + 0.002;
    },
    /frames\[/,
  ],
  [
    "orthonormal frame in the wrong plane",
    (m) => {
      m.frames[15] = 1;
      m.frames[16] = 0;
      m.frames[21] = 0;
      m.frames[22] = 1;
    },
    /frames\[/,
  ],
  [
    "invalid frame",
    (m) => {
      m.frames[15] = NaN;
    },
    /frames\[/,
  ],
  [
    "cap center moved",
    (m) => {
      m.position[m.position.length - 2] =
        m.position[m.position.length - 2]! + 0.0001;
    },
    /position/,
  ],
  [
    "incorrect index width",
    (m) => {
      Object.assign(m, { index: new Uint32Array(m.index) });
    },
    /index/,
  ],
  [
    "shifted source origin",
    (m) => {
      Object.assign(m.metadata.sourceToLocalColumnMajor, { 12: 2 });
    },
    /metadata/,
  ],
  [
    "invented UV",
    (m) => {
      Object.assign(m, { uv: new Float32Array(2) });
    },
    /layout|uv/,
  ],
  [
    "invented scale",
    (m) => {
      Object.assign(m.metadata, { sourceUnitScale: 1 });
    },
    /metadata|sourceUnitScale/,
  ],
];
for (const [name, change, error] of invalidMeshes)
  test("buffer validation rejects " + name, () => {
    const m = structuredClone(buildOrganicTube(source));
    change(m);
    assert.throws(
      () => assertOrganicTube(m),
      (e) =>
        e instanceof Error &&
        e.message.includes("test.stem/tube") &&
        error.test(e.message),
    );
  });
