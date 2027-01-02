import { borageFrames } from "../legacy-corolla-preview/cyme.mjs";
import type { buildBorageMatureCalyx } from "../mature-calyx/index.mjs";
import { add, cross, mul, reject, sub, unit } from "../rooted-fork/path.mjs";

type Calyx = ReturnType<typeof buildBorageMatureCalyx>;

const anchor = {
  vertices: 3020,
  faces: 6036,
  firstFace: 4512,
  center: 2329,
  firstRim: 2305,
  rimCount: 24,
  maturePortFirst: 1871,
  owner: "borage-original/cluster/1/calyx",
};

function frame(m: Calyx) {
  const {
    clusters: [, tip],
    pedicels: [pedicel],
  } = borageFrames();
  if (
    tip.kind !== "mature" ||
    m.calyx.clusterId !== tip.id ||
    m.tipClusterId !== tip.id ||
    m.calyx.rim[0] !== anchor.maturePortFirst ||
    m.vertexIds[m.calyx.rim[0]] !== pedicel.id + "/v/2/8/0"
  )
    throw new Error("unexpected mature Borage calyx frame");
  const [x, y, z] = m.referencePosition.subarray(
    3 * anchor.maturePortFirst,
    3 * anchor.maturePortFirst + 3,
  );
  const n = unit(tip.basis[1]);
  const u = unit(reject(sub([x, y, z], tip.position), n)),
    v = cross(n, u);
  return (h: number, r: number, angle: number) =>
    add(
      tip.position,
      mul(
        add(
          mul(n, h),
          add(mul(u, r * Math.cos(angle)), mul(v, r * Math.sin(angle))),
        ),
        pedicel.endRadius,
      ),
    );
}

/**
 * Remove just the reviewed 24-face floor fan, including its no-longer-used
 * center. Any different input is a new migration, not an implicit remap.
 */
export function removeCalyxFloor(m: Calyx) {
  const { vertices, faces, firstFace, center, firstRim, rimCount, owner } =
    anchor;
  if (
    m.calyx.floorCenter !== center ||
    m.vertexIds[center] !== owner + "/v/floor-center" ||
    m.vertexOwners[center] !== owner ||
    m.referencePosition.length !== 3 * vertices ||
    m.position.length !== 3 * vertices ||
    m.index.length !== 3 * faces ||
    m.vertexIds.length !== vertices ||
    m.vertexOwners.length !== vertices ||
    m.faceIds.length !== faces ||
    m.faceOwners.length !== faces
  )
    throw new Error("unexpected Borage floor center/layout");
  const xyz = frame(m);
  const rim = Array.from({ length: rimCount }, (_, i) => firstRim + i);
  for (const [k, j] of rim.entries()) {
    const expected = xyz(0.29, 0.36, (2 * Math.PI * k) / rimCount);
    if (
      m.vertexIds[j] !== owner + "/v/floor/" + k ||
      m.vertexOwners[j] !== owner ||
      expected.some(
        (x, i) =>
          !Object.is(m.referencePosition[3 * j + i], x) ||
          !Object.is(m.position[3 * j + i], Math.fround(x)),
      )
    )
      throw new Error("unexpected Borage floor rim vertex/coordinate");
    const f = firstFace + k;
    if (
      m.faceIds[f] !== owner + "/f/inner/floor/" + k ||
      m.faceOwners[f] !== owner ||
      m.index[3 * f] !== center ||
      m.index[3 * f + 1] !== j ||
      m.index[3 * f + 2] !== rim[(k + 1) % rim.length]
    )
      throw new Error("unexpected Borage floor fan");
  }
  function remap(i: number) {
    if (!Number.isInteger(i) || i < 0 || i >= vertices || i === center)
      throw new Error("invalid survivor or dangling Borage floor center");
    return i < center ? i : i - 1;
  }
  const index = new Uint16Array(3 * (faces - rimCount));
  index.set(m.index.subarray(0, 3 * firstFace));
  index.set(m.index.subarray(3 * (firstFace + rimCount)), 3 * firstFace);
  for (let i = 0; i < index.length; i++) index[i] = remap(index[i]);
  const referencePosition = new Float64Array(3 * (vertices - 1)),
    position = new Float32Array(3 * (vertices - 1));
  referencePosition.set(m.referencePosition.subarray(0, 3 * center));
  referencePosition.set(
    m.referencePosition.subarray(3 * (center + 1)),
    3 * center,
  );
  position.set(m.position.subarray(0, 3 * center));
  position.set(m.position.subarray(3 * (center + 1)), 3 * center);

  const verticesWithoutCenter = (a: string[]) => [
    ...a.slice(0, center),
    ...a.slice(center + 1),
  ];
  const facesWithoutFan = (a: string[]) => [
    ...a.slice(0, firstFace),
    ...a.slice(firstFace + rimCount),
  ];
  return {
    rim: rim.map(remap),
    xyz,
    remap,
    referencePosition,
    position,
    index,
    vertexIds: verticesWithoutCenter(m.vertexIds),
    vertexOwners: verticesWithoutCenter(m.vertexOwners),
    faceIds: facesWithoutFan(m.faceIds),
    faceOwners: facesWithoutFan(m.faceOwners),
  };
}
