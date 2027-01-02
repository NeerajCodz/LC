import { buildBorageFifthYoungAndroecium } from "../../src/borage/fifth-young-androecium/index.mjs";
import { buildBorageSixthYoungPads } from "../../src/borage/sixth-young-pads/index.mjs";

export const parent = buildBorageSixthYoungPads();
export const mesh = buildBorageFifthYoungAndroecium();
export const members = mesh.fifthYoungAndroecium.stamens;
export type V = [number, number, number];
export type P = Float32Array | Float64Array;
export const both = [mesh.referencePosition, mesh.position];
export const R = 0.0085;
export const fifth = "borage-original/cluster/5/",
  sixth = "borage-original/cluster/6/",
  pads = sixth + "immature-staminal-pad/",
  own = fifth + "young-androecium/",
  tube = fifth + "young-corolla/";
export const fresh = (f: number) => mesh.faceOwners[f].startsWith(own);
export const corners = (f: number, index = mesh.index): V => [
  index[3 * f],
  index[3 * f + 1],
  index[3 * f + 2],
];
export const all = mesh.faceIds.map((_, f) => corners(f)),
  before = parent.faceIds.map((_, f) => corners(f, parent.index));
export const at = (p: P, i: number): V => [
  p[3 * i],
  p[3 * i + 1],
  p[3 * i + 2],
];
export const plus = (a: V, b: V): V => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const minus = (a: V, b: V): V => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const times = (a: V, s: number): V => [a[0] * s, a[1] * s, a[2] * s];
export const dot = (a: V, b: V) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: V, b: V): V => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
export const norm = (v: V) => Math.hypot(...v);
