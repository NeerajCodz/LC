import { buildBorageFourthMatureFaucalScales } from "../fourth-mature-faucal-scales/index.mjs";
import { add, cross, mul, sub, type Vec } from "../rooted-fork/path.mjs";
import { checkPoint } from "../upper-cyme-original-variant/inlet.mjs";
import {
  addedVertices,
  openFifthYoungPort,
  type FifthYoungInput,
} from "./port.mjs";
import { fifthYoungOwners as owner, fifthYoungProfile } from "./profiles.mjs";

/**
 * Original fifth folded calyx and receptacle, on the reviewed indexed stalk.
 * The distal lobes are not a closing disc: the continuous lip returns down
 * its own lining into a recessed pocket. No interior organs, time dependence
 * or calibration are supplied by this authored static phase.
 */
export function graftFifthYoungCalyx<M extends FifthYoungInput>(prior: M) {
  const { ports, ...preserved } = prior;
  const { fifth, ...remaining }: M["ports"] = ports;
  const port = openFifthYoungPort(prior, fifth);
  const profile = fifthYoungProfile();
  const center = port.toWorld(profile.floor);
  const vertexIds = prior.vertexIds.slice(),
    vertexOwners = prior.vertexOwners.slice();
  const faceIds = prior.faceIds.slice(),
    faceOwners = prior.faceOwners.slice();
  const index = Array.from(prior.index);
  const v0 = vertexIds.length,
    f0 = faceIds.length;
  const positions: Vec[] = [];
  vertexIds[port.center] = owner.floor + "/v/center";
  vertexOwners[port.center] = owner.floor;
  function vertex(group: string, label: string, p: Vec) {
    positions.push(port.toWorld(p));
    vertexOwners.push(group);
    return vertexIds.push(group + "/v/" + label) - 1;
  }
  function face(
    group: string,
    label: string,
    a: number,
    b: number,
    c: number,
    slot = faceIds.length,
  ) {
    faceIds[slot] = group + "/f/" + label;
    faceOwners[slot] = group;
    index[3 * slot] = a;
    index[3 * slot + 1] = b;
    index[3 * slot + 2] = c;
  }
  function at(i: number): Vec {
    if (i === port.center) return center;
    return i >= v0 ? positions[i - v0] : port.at(i);
  }
  function quality(a: number, b: number, c: number) {
    const A = at(a),
      B = at(b),
      C = at(c);
    const u = sub(B, A),
      v = sub(C, B),
      w = sub(A, C);
    const x = Math.hypot(...u),
      y = Math.hypot(...v),
      z = Math.hypot(...w);
    return Math.hypot(...cross(u, v)) / Math.max(x * y, y * z, z * x);
  }
  function band(
    group: string,
    tag: string,
    up: number[],
    down: number[],
    cut?: number[],
  ) {
    let n = 0;
    const emit = (a: number, b: number, c: number, slot?: number) =>
      face(group, tag + "/" + n++, a, b, c, slot);
    if (up.length === down.length) {
      for (const [i, a] of up.entries()) {
        const j = (i + 1) % up.length,
          b = up[j],
          c = down[j],
          d = down[i];
        const ac = Math.min(quality(a, b, c), quality(a, c, d));
        const bd = Math.min(quality(a, b, d), quality(b, c, d));
        emit(a, b, ac >= bd ? c : d, cut?.[i]);
        emit(ac >= bd ? a : b, c, d);
      }
    } else if (down.length === 2 * up.length) {
      for (const [i, a] of up.entries()) {
        const j = (i + 1) % up.length,
          b = up[j],
          c = down[2 * i],
          d = down[2 * i + 1],
          e = down[2 * j];
        emit(a, d, c);
        emit(a, b, d);
        emit(b, e, d);
      }
    } else if (up.length === 2 * down.length) {
      for (const [i, d] of down.entries()) {
        const j = (i + 1) % down.length,
          a = up[2 * i],
          b = up[2 * i + 1],
          c = up[2 * j],
          e = down[j];
        emit(a, b, d);
        emit(b, e, d);
        emit(b, c, e);
      }
    } else throw new Error("incompatible fifth calyx ring resolution");
  }

  const neck = port.rim.map((i, k) => {
    const p = port.toLocal(port.at(i));
    const step = sub(p, port.toLocal(port.at(port.pre[k])));
    const h = 0.168;
    if (!(step[2] > h)) throw new Error("invalid fifth inlet tangent");
    return vertex(
      owner.receptacle,
      "neck/" + k,
      add(p, mul(step, (h - p[2]) / step[2])),
    );
  });
  band(owner.receptacle, "neck", port.rim, neck, port.cut);
  let last = neck;
  const outer = profile.outer.map((points, i) => {
    const group = i < 3 ? owner.receptacle : owner.calyx;
    const tag = "outer/" + i;
    const ring = points.map((p, j) => vertex(group, tag + "/" + j, p));
    band(group, tag, last, ring);
    last = ring;
    return ring;
  });
  const inner = profile.inner.map((points, i) => {
    const group = i < 4 ? owner.calyx : owner.lining;
    const tag = "inner/" + i;
    const ring = points.map((p, j) => vertex(group, tag + "/" + j, p));
    band(group, tag, last, ring);
    last = ring;
    return ring;
  });
  for (const [k, a] of last.entries())
    face(owner.floor, "fan/" + k, port.center, a, last[(k + 1) % last.length]);

  if (
    positions.length !== addedVertices ||
    faceIds.length !== f0 + 3744 ||
    index.length !== 3 * faceIds.length
  )
    throw new Error("incomplete fifth young calyx disk");
  if (
    new Set(vertexIds).size !== vertexIds.length ||
    new Set(faceIds).size !== faceIds.length
  )
    throw new Error("duplicate fifth young result identifiers");
  const referencePosition = new Float64Array(3 * vertexIds.length);
  referencePosition.set(prior.referencePosition);
  referencePosition.set(center, 3 * port.center);
  referencePosition.set(positions.flat(), 3 * v0);
  const position = new Float32Array(referencePosition);
  for (let j = 3 * port.center; j < 3 * port.center + 3; j++)
    checkPoint(referencePosition[j], position[j]);
  for (let j = 3 * v0; j < position.length; j++)
    checkPoint(referencePosition[j], position[j]);
  return {
    ...preserved,
    ports: remaining,
    index: new Uint16Array(index),
    referencePosition,
    position,
    vertexIds,
    vertexOwners,
    faceIds,
    faceOwners,
    youngBudFifth: {
      sourceClusterId: port.tip.id,
      sourceStalkId: port.stem.id,
      mount: port.rim,
      neck,
      outer,
      inner,
      floor: { center: port.center, rim: last },
    },
  };
}
export function buildBorageFifthYoungCalyx() {
  return graftFifthYoungCalyx(buildBorageFourthMatureFaucalScales());
}
