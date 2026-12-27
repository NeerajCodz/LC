/** GEO-006 test only: public pre-thickness midsurfaces, not a new plant evaluator. */
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import ts from "typescript";
import * as three from "three";
import { BORAGE_MODEL } from "../../components/flowers/borage/borageGeometry";
import { roseStructure } from "../../components/flowers/rose/roseStructure";
import type { Vec3 } from "../../lib/flowers/types";
import { seededRandom } from "../../lib/three/noise";
import { specimenGeometry } from "../../lib/three/specimenModel";

import {
  assertPinnedCommits,
  readPinnedBlob,
  readWorktreeFile,
} from "./pinned-git";
export const pins = {
  geometry: [
    "lib/three/geometry.ts",
    "7a2f746e46b76fc9e53fcb8d8d89b965255452370018cfa611dd48b0ecb191e6",
  ],
  noise: [
    "lib/three/noise.ts",
    "d5ace314791867e7f82b1cf489d1fad7708a0f7cf8bae09594cdc7d831e92b14",
  ],
  profile: [
    "components/flowers/rose/roseStructure.ts",
    "b0bebc188406f563933379420922d70a239135805c186786751221a273164e02",
  ],
  borage: [
    "components/flowers/borage/borageGeometry.ts",
    "7a2b4f1568d275622f459989323d2e20cf9efde510fa60df15d47eded8e86842",
  ],
  floors: [
    "lib/three/specimenModel.ts",
    "f2053c219992f2fa2bca95be9f543e61fb263b45a77ebb0ec86cdec681878061",
  ],
  domain: [
    "lib/three/parametricShell.ts",
    "199c805e5e09747715791598ae3a49e223eee118549112101d063f4f2e0f7b2b",
  ],
  layout: [
    "packages/species/rose-head-layout-preview/index.ts",
    "f62622a00544ed6ccef87779579cb5616821cdb30f4d5b33838387c1b5cb468d",
  ],
  kernel: [
    "packages/geometry/src/rose/legacy-shell-preview/index.ts",
    "3d26fb8ab1165e60fde980f45b2fc6a27e5c7c67615f5e110701fdc917c2dd6f",
  ],
} as const;
export const sha = (bytes: string | Uint8Array) =>
  createHash("sha256").update(bytes).digest("hex");
export function checkPin(key: keyof typeof pins, bytes: Buffer) {
  assert.equal(sha(bytes), pins[key][1], "source mismatch: " + key);
  return bytes.toString("utf8");
}
function source(key: keyof typeof pins) {
  const file = pins[key][0];
  const preview = key === "layout" || key === "kernel";
  const bytes = readPinnedBlob(preview ? "rose609" : "main", file);
  const text = checkPin(key, bytes);
  if (!preview) {
    const checkout = readWorktreeFile(file);
    // Accept Git's Windows checkout representation, not arbitrary source edits.
    if (
      !checkout.equals(bytes) &&
      !checkout.equals(Buffer.from(text.replaceAll("\n", "\r\n")))
    ) {
      checkPin(key, checkout);
    }
  }
  return text;
}
assertPinnedCommits();
for (const key of ["noise", "profile", "borage", "floors", "domain"] as const)
  source(key);
assert.equal(ts.version, "6.0.3");
assert.equal(three.REVISION, "185");

// Same pattern as the pinned shell oracle: only the two verified #609 modules,
// plus the verified old builder with two non-mutating observation points.
function compile(
  text: string,
  imports: Record<string, unknown>,
  observe?: unknown,
) {
  const code = ts.transpileModule(text, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
    },
  }).outputText;
  const out: Record<string, unknown> = {};
  new Function("require", "exports", "observe", code)(
    (key: string) => {
      assert.ok(Object.hasOwn(imports, key), "unexpected source import " + key);
      return imports[key];
    },
    out,
    observe,
  );
  return out;
}
const seed = 1234;
const kernel = compile(source("kernel"), {});
const build = compile(source("layout"), {
  "../../geometry/src/rose/legacy-shell-preview/index": kernel,
}).createLegacyRoseHeadLayoutPreview as (
  seed: number,
  quality: "low",
) => {
  placements: {
    sourceLayerIndex: number;
    sourcePetalIndex: number;
    shellIndex: number;
  }[];
  shells: {
    seed: number;
    buffers: {
      columns: number;
      rows: number;
      positions: Float32Array;
      closedPositions: Float32Array;
      uvs: Float32Array;
      indices: Uint16Array;
    };
  }[];
  sample(t: number): { matrix: Float64Array; foldedWeight: number }[];
};
const layout = build(seed, "low");
const first = layout.placements[0];
assert.deepEqual(
  [
    first.sourceLayerIndex,
    first.sourcePetalIndex,
    first.shellIndex,
    layout.shells[0].seed,
  ],
  [0, 0, 0, 1234],
);
const shell = layout.shells[0].buffers;
assert.deepEqual([shell.columns, shell.rows], [20, 28]);
const p = roseStructure.layers[0].profile;
const rng = seededRandom(seed); // separate from #609's placement stream
const phase = rng() * Math.PI * 2,
  asym = (rng() - 0.5) * 0.09;

// Exactly the enabled profile branches of geometry.ts. v is axial,
// u0 is semantic UV; the authored signed width is u, never the UV itself.
export function roseMid(u0: number, v: number): { open: Vec3; folded: Vec3 } {
  const u = u0 * 2 - 1,
    rounded = p.roundness!;
  const envelope =
    0.006 +
    Math.pow(
      Math.max(0, Math.sin(Math.PI * Math.pow(v, 0.83) * (1 - rounded * 0.43))),
      p.taper,
    );
  const ruffle = Math.max(
    Math.pow(Math.abs(u), 3),
    Math.pow(v, 6) * rounded * 0.8,
  );
  const e = Math.sin(v * Math.PI * (1 - rounded * 0.3));
  const x =
    u * p.width * 0.5 * envelope * (1 + asym * u) +
    Math.sin(v * Math.PI) * asym * p.width;
  const y =
    p.length *
      (v * (1 - rounded * 0.3 * (1 - Math.sqrt(Math.max(0, 1 - u * u))))) +
    Math.sin(u * 4.8 + phase) * p.ripple * ruffle * e;
  const z =
    p.length * (p.cup * v * v + p.curl * Math.pow(v, 5)) -
    p.edge * u * u * envelope * Math.sqrt(v) +
    p.ripple * Math.sin(u * 13 + v * 18 + phase) * ruffle * e +
    p.twist * u * v * v * envelope;
  const r = 0.028 + p.length * 0.235 * Math.sin(Math.PI * v);
  return {
    open: [x, y, z],
    folded: [
      Math.sin(u * 1.13) * r,
      p.length * v * (1 - 0.12 * u * u),
      Math.cos(u * 1.13) * r + p.length * 0.125 * v - 0.028,
    ],
  };
}

// Observe actual pre-thickness JS doubles AND the first Float32 buffer cast.
// The legacy builder still executes both thickness calls; match its final
// ordered shell buffers to the independent pinned #609 kernel as a cross-check.
export function checkRoseMid(mid: typeof roseMid) {
  const seen: string[] = [];
  const text = source("geometry")
    .replace(
      "giveThickness(geometry,",
      'observe("open", positions, uvs, geometry); giveThickness(geometry,',
    )
    .replace(
      "giveThickness(closed,",
      'observe("folded", folded, uvs, closed); giveThickness(closed,',
    );
  const observe = (
    key: "open" | "folded",
    xyz: number[],
    uv: number[],
    g: three.BufferGeometry,
  ) => {
    seen.push(key);
    const firstCast = g.getAttribute("position").array;
    assert.equal(xyz.length, 2 * 609 * 3);
    for (let i = 0; i < 609; i++) {
      const u = (i % 21) / 20,
        v = Math.floor(i / 21) / 28;
      assert.deepEqual(uv.slice(2 * i, 2 * i + 2), [u, v]);
      const real = mid(u, v)[key];
      assert.deepEqual(real, xyz.slice(i * 3, i * 3 + 3), key + " double " + i);
      assert.deepEqual(
        real.map(Math.fround),
        Array.from(firstCast.slice(i * 3, i * 3 + 3)),
        key + " first cast " + i,
      );
    }
  };
  const make = compile(text, { three, "./noise": { seededRandom } }, observe)
    .createPetalGeometry as typeof import("../../lib/three/geometry").createPetalGeometry;
  const g = make(p, seed, "low");
  try {
    assert.deepEqual(seen, ["open", "folded"]);
    assert.deepEqual(g.getAttribute("position").array, shell.positions);
    assert.deepEqual(
      g.morphAttributes.position![0].array,
      shell.closedPositions,
    );
    assert.deepEqual(g.getAttribute("uv").array, shell.uvs);
    assert.deepEqual(g.index!.array, shell.indices);
    return shell.positions.length / 6;
  } finally {
    g.dispose();
  }
}

export const keys = [0, 0.5, 1] as const;
export const holdout = 5 / 16;
export const stages = [...keys, holdout];
const poses = new Map<number, ReturnType<typeof layout.sample>[number]>();
function roseSample(u: number, v: number, t: number): Vec3 {
  if (!poses.has(t)) poses.set(t, layout.sample(t)[0]);
  const { matrix: m, foldedWeight: w } = poses.get(t)!;
  const { open: a, folded: b } = roseMid(u, v);
  const [x, y, z] = a.map((n, i) => n + w * (b[i] - n));
  return [0, 1, 2].map(
    (i) => m[i] * x + m[i + 4] * y + m[i + 8] * z + m[i + 12],
  ) as Vec3;
}
export interface Fixture {
  id: string;
  columns: number;
  rows: number;
  floor: [number, number];
  periodic: boolean;
  fixedV: number[];
  fixedU: number[];
  castBudget: number;
  sample: (u: number, v: number, t: number) => Vec3;
}
const [tube, lobe] = BORAGE_MODEL.surfaces;
for (const [surface, role] of [
  [tube, "tube"],
  [lobe, "petal"],
] as const) {
  assert.deepEqual(
    [
      surface.cluster,
      surface.role,
      !!surface.periodic,
      surface.pressureSample,
      surface.cageAttachment,
    ],
    [1, role, role === "tube", undefined, undefined],
  );
  const low = specimenGeometry(surface, "low");
  try {
    assert.equal(
      low.getAttribute("position").count,
      (surface.periodic ? 12 : 13) * 17 * 2,
    );
    assert.equal(
      low.index!.count / 3,
      12 * 16 * 4 + (surface.periodic ? 24 : 56) * 2,
    );
  } finally {
    low.dispose();
  }
}
export const fixtures: Fixture[] = [
  {
    id: "rose/layer0/petal0/seed1234",
    columns: 20,
    rows: 28,
    floor: [20, 28],
    periodic: false,
    fixedU: [0, 0.5, 1],
    fixedV: [0, 1],
    castBudget: 2e-7,
    sample: roseSample,
  },
  {
    id: "borage/cluster1/surface1/lobe0",
    columns: 12,
    rows: 20,
    floor: [12, 16],
    periodic: false,
    fixedU: [0, 0.5, 1],
    fixedV: [0, 0.25, 0.35, 1],
    castBudget: 1e-7,
    sample: lobe.sample,
  },
  {
    id: "borage/cluster1/surface0/tube",
    columns: 20,
    rows: 16,
    floor: [12, 16],
    periodic: true,
    fixedU: [0, 0.2, 0.4, 0.6, 0.8],
    fixedV: [0, 1],
    castBudget: 2e-8,
    sample: tube.sample,
  },
];
