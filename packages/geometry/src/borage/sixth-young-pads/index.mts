import { buildBorageFifthYoungIncludedCorolla } from "../fifth-young-included-corolla/index.mjs";
import { cross, sub, type Vec } from "../rooted-fork/path.mjs";
import { checkPoint } from "../upper-cyme-original-variant/inlet.mjs";
import { padSections } from "./profiles.mjs";
import {
  added,
  openSixthPadSeats,
  padOwner,
  type SixthPadInput,
} from "./seats.mjs";

/** Original low staminal-pad approximations on the existing sixth inner
 * lining only; no additional corolla, mature organ, or calibrated pose. */
export function graftSixthYoungPads<M extends SixthPadInput>(prior: M) {
  const { seats, at, local } = openSixthPadSeats(prior);
  const vertexIds = prior.vertexIds.slice(),
    vertexOwners = prior.vertexOwners.slice();
  const faceIds = prior.faceIds.slice(),
    faceOwners = prior.faceOwners.slice();
  const index = Array.from(prior.index),
    nv = vertexIds.length,
    nf = faceIds.length;
  const newPositions: Vec[] = [];
  function point(i: number) {
    return i >= nv ? newPositions[i - nv] : at(i);
  }
  function grade(a: number, b: number, c: number) {
    const x = point(a),
      y = point(b),
      z = point(c),
      u = sub(y, x),
      v = sub(z, y),
      w = sub(x, z);
    const P = Math.hypot(...u),
      Q = Math.hypot(...v),
      R = Math.hypot(...w);
    return Math.hypot(...cross(u, v)) / Math.max(P * Q, Q * R, R * P);
  }
  const pads = seats.map((p, k) => {
    const name = padOwner + k,
      d = padSections(p, k);
    function vertex(id: string, q: Vec) {
      const world = p.fromChart(q);
      for (const x of [world, world.map(Math.fround) as Vec]) {
        const [r, s, h] = p.toChart(x),
          [u, v] = local(x);
        if (!(
          r > 0.232 &&
          Math.abs(s) <= r * Math.tan((13 * Math.PI) / 180) &&
          h >= 1.2648 &&
          h <= 1.3553 &&
          Math.hypot(u, v) <= 0.295
        ))
          throw new Error("sixth pad escaped its protected seat");
      }
      newPositions.push(world);
      vertexOwners.push(name);
      return vertexIds.push(name + "/v/" + id) - 1;
    }
    let old = 0;
    function emit(id: string, a: number, b: number, c: number) {
      const f = old < p.slots.length ? p.slots[old++] : faceIds.length;
      faceIds[f] = name + "/f/" + id;
      faceOwners[f] = name;
      index[3 * f] = a;
      index[3 * f + 1] = b;
      index[3 * f + 2] = c;
    }
    const rings = d.rings.map((row, i) =>
      row.map((q, j) => vertex("shoulder/" + i + "/" + j, q)),
    );
    let seed = p.rim;
    for (const [i, next] of rings.entries()) {
      const tag = "shoulder/" + i + "/";
      let seq = 0;
      if (i === 0) {
        for (const [j, a] of seed.entries()) {
          const q = (j + 1) % seed.length,
            b = seed[q],
            x = next[2 * j],
            y = next[2 * j + 1],
            z = next[2 * q];
          emit(tag + seq++, a, y, x);
          emit(tag + seq++, a, b, y);
          emit(tag + seq++, b, z, y);
        }
      } else {
        for (const [j, a] of seed.entries()) {
          const q = (j + 1) % seed.length,
            b = seed[q],
            c = next[q],
            d = next[j];
          const diagonal =
            Math.min(grade(a, b, c), grade(a, c, d)) >=
            Math.min(grade(a, b, d), grade(b, c, d));
          emit(tag + seq++, a, b, diagonal ? c : d);
          emit(tag + seq++, diagonal ? a : b, c, d);
        }
      }
      seed = next;
    }
    const crest = vertex("crest", d.crest);
    for (const [i, a] of seed.entries())
      emit("crest/" + i, a, seed[(i + 1) % seed.length], crest);
    if (old !== p.slots.length) throw new Error("unfilled sixth pad seat");
    return { owner: name, sector: p.sector, rim: p.rim, rings, crest };
  });
  if (
    newPositions.length !== added ||
    faceIds.length !== nf + 2 * added ||
    index.length !== 3 * faceIds.length ||
    new Set(vertexIds).size !== vertexIds.length ||
    new Set(faceIds).size !== faceIds.length
  )
    throw new Error("incomplete sixth original pad shell");
  const referencePosition = new Float64Array(3 * vertexIds.length);
  referencePosition.set(prior.referencePosition);
  referencePosition.set(newPositions.flat(), 3 * nv);
  const position = new Float32Array(referencePosition);
  for (let i = 3 * nv; i < position.length; i++)
    checkPoint(referencePosition[i], position[i]);
  return {
    ...prior,
    index: new Uint16Array(index),
    referencePosition,
    position,
    vertexIds,
    vertexOwners,
    faceIds,
    faceOwners,
    sixthYoungPads: { pads },
  };
}
export function buildBorageSixthYoungPads() {
  return graftSixthYoungPads(buildBorageFifthYoungIncludedCorolla());
}
