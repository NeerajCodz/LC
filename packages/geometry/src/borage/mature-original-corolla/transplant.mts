import { borageFrames } from "../legacy-corolla-preview/cyme.mjs";
import type { buildBorageMatureGynoecium } from "../mature-gynoecium/index.mjs";
import { add, cross, mul, reject, sub, unit } from "../rooted-fork/path.mjs";

type Mature = ReturnType<typeof buildBorageMatureGynoecium>;
const calyx = "borage-original/cluster/1/calyx";
const first = 4356,
  count = 96;
const phase = (k: number, n: number) => (2 * Math.PI * k) / n;

function localFrame(m: Mature) {
  const {
    clusters: [, tip],
    pedicels: [pedicel],
  } = borageFrames();
  const i = m.calyx.rim[0];
  if (
    tip.kind !== "mature" ||
    m.tipClusterId !== tip.id ||
    m.calyx.clusterId !== tip.id ||
    i !== 1871 ||
    m.vertexIds[i] !== pedicel.id + "/v/2/8/0"
  )
    throw new Error("unexpected mature calyx frame for corolla");
  const [x, y, z] = m.referencePosition.subarray(3 * i, 3 * i + 3);
  const n = unit(tip.basis[1]),
    u = unit(reject(sub([x, y, z], tip.position), n)),
    v = cross(n, u);
  return (h: number, r: number, a: number) =>
    add(
      tip.position,
      mul(
        add(mul(n, h), add(mul(u, r * Math.cos(a)), mul(v, r * Math.sin(a)))),
        pedicel.endRadius,
      ),
    );
}

/** Cut only the reviewed inner shoulder annulus. Both boundaries and
 * all interior anatomy remain indexed exactly as before the cut. */
export function removeShoulderBand(m: Mature) {
  const vertices = 4196,
    faces = 8388;
  if (
    m.referencePosition.length !== 3 * vertices ||
    m.position.length !== 3 * vertices ||
    m.index.length !== 3 * faces ||
    m.vertexIds.length !== vertices ||
    m.vertexOwners.length !== vertices ||
    m.faceIds.length !== faces ||
    m.faceOwners.length !== faces
  )
    throw new Error("unexpected mature Borage composite for corolla");
  const xyz = localFrame(m);
  function verifyRim(
    id: string,
    start: number,
    n: number,
    h: number,
    r: number,
  ) {
    return Array.from({ length: n }, (_, k) => {
      const j = start + k;
      const expected = xyz(h, r, phase(k, n));
      if (
        m.vertexIds[j] !== calyx + "/v/" + id + "/" + k ||
        m.vertexOwners[j] !== calyx ||
        expected.some(
          (s, i) =>
            !Object.is(m.referencePosition[3 * j + i], s) ||
            !Object.is(m.position[3 * j + i], Math.fround(s)),
        )
      )
        throw new Error("unexpected shoulder rim vertex/coordinate");
      return j;
    });
  }
  const lowerRim = verifyRim("bowl", 2269, 36, 0.36, 0.75);
  const upperRim = verifyRim("inner-shoulder", 2209, 60, 0.56, 1.14);
  // The removed inner-wall strip winds opposite an outer tube. Check every
  // ordered triangle, not just that the face labels happen to match.
  let i = 0,
    j = 0,
    k = 0;
  const a = lowerRim,
    b = upperRim,
    m0 = a.length,
    n0 = b.length;
  while (i < m0 || j < n0) {
    const x = a[i % m0],
      y = b[j % n0];
    const f = first + k;
    let expected: number[];
    if (j === n0 || (i < m0 && (i + 1) * n0 <= (j + 1) * m0)) {
      expected = [x, y, a[(i + 1) % m0]];
      i++;
    } else {
      expected = [x, y, b[(j + 1) % n0]];
      j++;
    }
    if (
      m.faceOwners[f] !== calyx ||
      m.faceIds[f] !== calyx + "/f/inner/shoulder/" + k ||
      expected.some((v, j) => m.index[3 * f + j] !== v)
    )
      throw new Error("unexpected inner shoulder band");
    k++;
  }
  if (k !== count) throw new Error("unexpected inner shoulder band size");
  const index = new Uint16Array(m.index.length - count * 3);
  index.set(m.index.subarray(0, 3 * first));
  index.set(m.index.subarray(3 * (first + count)), 3 * first);
  const trim = (s: string[]) => [
    ...s.slice(0, first),
    ...s.slice(first + count),
  ];
  return {
    lowerRim,
    upperRim,
    xyz,
    index,
    faceIds: trim(m.faceIds),
    faceOwners: trim(m.faceOwners),
  };
}
