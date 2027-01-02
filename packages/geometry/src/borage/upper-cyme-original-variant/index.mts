import { buildBorageThirdMaturePerianth } from "../third-mature-perianth/index.mjs";
import { cross, sub, unit, type Vec } from "../rooted-fork/path.mjs";
import {
  checkCapacity,
  checkPoint,
  openUpperInlet,
  type UpperInlet,
} from "./inlet.mjs";
import { sectors, pedicelSections, upperSections } from "./sections.mjs";

export function buildBorageUpperCymeOriginalVariant() {
  return appendBorageUpperCymeOriginalVariant(buildBorageThirdMaturePerianth());
}

// Static carriers only. The terminal and two young proof caps are not
// blossoms. A different prior composition must repeat the composite audit.
export function appendBorageUpperCymeOriginalVariant<M extends UpperInlet>(
  prior: M,
) {
  const base = openUpperInlet(prior),
    chart = upperSections(base);
  const { axis } = base.frames,
    distal = axis.points[8];
  const { faceIds, faceOwners } = base,
    firstFace = faceIds.length;
  const { ports, ...preserved } = prior;
  const { continuation, ...remaining }: M["ports"] = ports;
  const vertexIds = prior.vertexIds.slice(),
    vertexOwners = prior.vertexOwners.slice();
  const offset = vertexIds.length,
    positions: Vec[] = [],
    added: number[] = [];
  vertexIds[continuation.center] = axis.id + "/v/cap/upper-terminal";
  function get(i: number): Vec {
    if (i === base.retired) return distal;
    if (i >= offset) return positions[i - offset];
    return [
      prior.referencePosition[i * 3],
      prior.referencePosition[i * 3 + 1],
      prior.referencePosition[i * 3 + 2],
    ];
  }
  function vertex(owner: string, key: string, p: Vec) {
    checkCapacity(vertexIds.length + 1);
    positions.push(p);
    vertexOwners.push(owner);
    return vertexIds.push(owner + "/v/" + key) - 1;
  }
  function face(owner: string, key: string, a: number, b: number, c: number) {
    if (
      ![a, b, c].every(
        (i) => Number.isInteger(i) && i >= 0 && i < vertexIds.length,
      )
    )
      throw new Error("upper cyme face outside emitted vertices");
    added.push(a, b, c);
    faceOwners.push(owner);
    faceIds.push(owner + "/f/" + key);
  }
  function quality(i: number, j: number, k: number) {
    const a = get(i),
      b = get(j),
      c = get(k),
      x = sub(b, a),
      y = sub(c, b),
      z = sub(a, c);
    const l = Math.hypot(...x),
      m = Math.hypot(...y),
      n = Math.hypot(...z);
    return Math.hypot(...cross(x, y)) / Math.max(l * m, m * n, l * n);
  }
  function band(
    owner: string,
    key: string,
    first: number[],
    last: number[],
    row?: number,
  ) {
    for (const j of sectors) {
      if (row !== undefined && chart.isWindow(row, j)) continue;
      const k = (j + 1) % 24,
        a = first[j],
        b = first[k],
        c = last[k],
        d = last[j];
      if (Math.min(a, b, c, d) < 0)
        throw new Error("incomplete upper aperture");
      const ac =
        Math.min(quality(a, b, c), quality(a, c, d)) >=
        Math.min(quality(a, b, d), quality(b, c, d));
      face(owner, key + "/" + j + "/a", a, b, ac ? c : d);
      face(owner, key + "/" + j + "/b", ac ? a : b, c, d);
    }
  }
  function cap(owner: string, tag: string, center: number, rim: number[]) {
    for (const j of sectors)
      face(owner, "cap/" + tag + "/" + j, center, rim[j], rim[(j + 1) % 24]);
    return { center, rim };
  }
  const rings = chart.stations.map((t, i) => {
    const ring =
      i === 0
        ? base.rim
        : sectors.map((j) => {
            const q = chart.axisSample(i, j);
            if (!q) return -1;
            const id = vertex(
              axis.id,
              "upper-original/" + i + "/" + j,
              q.point,
            );
            if (q.def) q.def.mouth[q.k] = id;
            return id;
          });
    return { t, ring };
  });
  for (let i = 1; i < rings.length; i++)
    band(axis.id, "upper-original/" + i, rings[i - 1].ring, rings[i].ring, i);

  const portsOut: ReturnType<typeof cap>[] = [];
  const branches = chart.defs.map(
    ({ stem, entry, tip, across, mouth, collarId }, k) => {
      if (mouth.length !== 24 || new Set(mouth).size !== 24)
        throw new Error("incomplete upper mouth");
      const sections = pedicelSections(stem, entry, across, unit(tip.basis[0]));
      const rings = sections.map(({ points, u }, i) => ({
        u,
        ring: points.map((p, j) => vertex(stem.id, "upper/" + i + "/" + j, p)),
      }));
      const throat = rings[0].ring;
      let previous = mouth;
      for (let i = 1; i <= 8; i++) {
        const next =
          i === 8
            ? throat
            : sectors.map((j) =>
                vertex(
                  collarId,
                  "wall/" + i + "/" + j,
                  chart.collar(k, j, get(mouth[j]), get(throat[j]), i / 8),
                ),
              );
        band(collarId, "wall/" + i, previous, next);
        previous = next;
      }
      for (let i = 1; i < rings.length; i++)
        band(stem.id, "wall/" + i, rings[i - 1].ring, rings[i].ring);
      const end = rings[rings.length - 1],
        shift = sections[0].shift;
      end.ring = sectors.map((j) => end.ring[(j + shift + 24) % 24]);
      portsOut.push(
        cap(
          stem.id,
          "young",
          vertex(stem.id, "cap/young", stem.points[3]),
          end.ring,
        ),
      );
      return {
        branchId: stem.id,
        collarId,
        tipClusterId: tip.id,
        tip,
        root: { axisT: stem.axisT, position: stem.points[0] },
        coefficients: stem.points,
        mouth,
        throat,
        rings,
      };
    },
  );
  const terminal = cap(
    axis.id,
    "upper-terminal",
    base.retired,
    rings[rings.length - 1].ring,
  );
  if (
    new Set(vertexIds).size !== vertexIds.length ||
    new Set(faceIds).size !== faceIds.length
  )
    throw new Error("duplicate upper cyme identifier");
  const referencePosition = new Float64Array(3 * vertexIds.length);
  referencePosition.set(prior.referencePosition);
  referencePosition.set(distal, 3 * base.retired);
  referencePosition.set(positions.flat(), 3 * offset);
  const position = new Float32Array(referencePosition);
  for (let i = 0; i < referencePosition.length; i++)
    checkPoint(referencePosition[i], position[i]);
  const index = new Uint16Array(base.index.length + added.length);
  index.set(base.index);
  index.set(added, base.index.length);
  return {
    ...preserved,
    index,
    referencePosition,
    position,
    vertexIds,
    vertexOwners,
    faceIds,
    faceOwners,
    ports: { ...remaining, terminal, fifth: portsOut[0], sixth: portsOut[1] },
    upperCyme: {
      variant: "original-flared-upper" as const,
      firstFace,
      proximalRim: base.rim,
      firstAxisRing: rings[1].ring,
      shaft: { knots: chart.knots, spans: chart.spans, rings },
      branches,
    },
  };
}
