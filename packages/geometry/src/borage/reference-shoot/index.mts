import { chordLengths, pinnedCurve } from "../middle-cyme-branches/curves.mjs";
import {
  add,
  cross,
  cubic,
  mul,
  reject,
  sub,
  unit,
  type Vec,
} from "../rooted-fork/path.mjs";
import {
  lateralCymes,
  terminalCyme,
  trunkHeight,
  trunkPath,
  trunkRadius,
  type CymeId,
  type CymeShape,
} from "./branches.mjs";

const prefix = "borage-reference-shoot";
const trunkOwner = `${prefix}/trunk`;
const halfCut = 3;
const cells = 2 * halfCut;
const sides = 4 * cells;
const phase = (k: number) => (2 * Math.PI * k) / sides;
const slots = Array.from({ length: sides }, (_, k) => k);
const cosines = slots.map((k) => Math.cos(phase(k)));
const sines = slots.map((k) => Math.sin(phase(k)));
const wrapSide = (k: number) => (k + sides + sides / 2) % sides - sides / 2;
const stride = cells + 1;

// The squared chart opening has a 24-edge boundary. Visit it from +sector
// through +height, just as the round throat runs from +side through +up.
const windowSlots = new Int8Array(stride * stride).fill(-1);
for (const k of slots) {
  let side = halfCut;
  let row = ((k + halfCut) % cells) - halfCut;
  for (let i = 0; i < Math.floor((k + halfCut) / cells); i++)
    [side, row] = [-row, side];
  windowSlots[(row + halfCut) * stride + side + halfCut] = k;
}

type Ring = number[];
type Attachment = {
  id: CymeId;
  parentOwner: string;
  childOwner: string;
  collarOwner?: string;
  mouth: Ring;
  throat: Ring;
};
type Port = {
  kind: "proof-cap";
  id: "crop" | CymeId;
  owner: string;
  rim: Ring;
  center: number;
};

function trunkFrame(y: number) {
  const { center, tangent } = trunkPath(y);
  const radial = unit(reject([1, 0, 0], tangent));
  return { center, tangent, radial, side: cross(tangent, radial) };
}

function trunkWall(
  frame: ReturnType<typeof trunkFrame>,
  radius: number,
  cos: number,
  sin: number,
) {
  const normal = add(mul(frame.radial, cos), mul(frame.side, sin));
  return add(frame.center, mul(normal, radius));
}

/** Private neutral study of a normalized trunk and its attached cyme axes.
 * The cropped base and bare axis tips have removable proof caps; no flower,
 * pedicel, stage correspondence, or physically calibrated length is implied.
 * `trunk.sections` are chart rows: interior slots of the cut windows are -1.
 * The rims in `attachments` and `ports` contain only live mesh indices.
 */
export function buildBorageReferenceShoot() {
  const vertices: Vec[] = [];
  const indices: number[] = [];
  const vertexIds: string[] = [];
  const vertexOwners: string[] = [];
  const faceIds: string[] = [];
  const faceOwners: string[] = [];
  const ports: Port[] = [];

  function vertex(owner: string, key: string, position: Vec) {
    vertexIds.push(`${owner}/v/${key}`);
    vertexOwners.push(owner);
    return vertices.push(position) - 1;
  }
  function face(owner: string, key: string, a: number, b: number, c: number) {
    faceIds.push(`${owner}/f/${key}`);
    faceOwners.push(owner);
    indices.push(a, b, c);
  }
  function join(owner: string, row: number, a: Ring, b: Ring, cutSector?: number) {
    for (const k of slots) {
      if (cutSector !== undefined) {
        const side = wrapSide(k - cutSector);
        if (side >= -halfCut && side < halfCut) continue;
      }
      const j = (k + 1) % sides;
      const key = `wall/${row}/${k}`;
      face(owner, `${key}/a`, a[k], a[j], b[j]);
      face(owner, `${key}/b`, a[k], b[j], b[k]);
    }
  }
  function cap(owner: string, id: Port["id"], position: Vec, rim: Ring) {
    const center = vertex(owner, `cap/${id}`, position);
    const reverse = id === "crop";
    for (const k of slots) {
      const j = (k + 1) % sides;
      face(owner, `cap/${id}/${k}`, center, rim[reverse ? j : k], rim[reverse ? k : j]);
    }
    ports.push({ kind: "proof-cap", id, owner, rim, center });
  }

  const windows = lateralCymes.map((shape) => ({
    shape,
    row: 0,
    mouth: new Array<number>(sides),
  }));
  const stations = [0];
  function trunkSpan(to: number) {
    const from = stations[stations.length - 1];
    const count = Math.ceil((to - from) / 0.0048);
    for (let i = 1; i < count; i++) stations.push(from + (to - from) * (i / count));
    stations.push(to);
  }
  // Sample the trunk in height order while keeping the authored cyme order.
  for (const window of [...windows].sort((a, b) => a.shape.seatY - b.shape.seatY)) {
    const { seatY, halfHeight } = window.shape;
    trunkSpan(seatY - halfHeight);
    window.row = stations.length - 1 + halfCut;
    for (let j = 1; j <= cells; j++)
      stations.push(seatY + halfHeight * ((j - halfCut) / halfCut));
  }
  trunkSpan(trunkHeight);

  const trunkSections: Ring[] = [];
  for (let row = 0; row < stations.length; row++) {
    const y = stations[row];
    const window = windows.find((w) => Math.abs(row - w.row) <= halfCut);
    const frame = trunkFrame(y);
    const radius = trunkRadius(y);
    const ring = slots.map((k) => {
      if (window) {
        const side = wrapSide(k - window.shape.sector);
        if (Math.abs(side) <= halfCut) {
          const height = row - window.row;
          const rimSlot = windowSlots[(height + halfCut) * stride + side + halfCut];
          if (rimSlot < 0) return -1; // no buried wall or vertices inside the window
          const { seatY, halfHeight, halfAngle, sector } = window.shape;
          const h = seatY + halfHeight * sines[rimSlot];
          const theta = phase(sector) + halfAngle * cosines[rimSlot];
          const point = trunkWall(trunkFrame(h), trunkRadius(h), Math.cos(theta), Math.sin(theta));
          const id = vertex(trunkOwner, `${row}/${k}`, point);
          window.mouth[rimSlot] = id;
          return id;
        }
      }
      const point = trunkWall(frame, radius, cosines[k], sines[k]);
      return vertex(trunkOwner, `${row}/${k}`, point);
    });
    if (row > 0) {
      const sector = window && row > window.row - halfCut ? window.shape.sector : undefined;
      join(trunkOwner, row, trunkSections[row - 1], ring, sector);
    }
    trunkSections.push(ring);
  }
  cap(trunkOwner, "crop", trunkPath(0).center, trunkSections[0]);

  function buildCyme(
    id: CymeId,
    shape: CymeShape,
    start: Vec,
    departure: Vec,
    radial: Vec,
    shared?: Ring,
  ) {
    const owner = `${prefix}/cyme/${id}`;
    const controls = [start, ...shape.points];
    const distances = chordLengths(controls);
    const length = distances[distances.length - 1];
    const curve = pinnedCurve(controls, distances, departure);
    let u = radial;
    function section(d: number, row: number) {
      const { center, tangent } = curve.at(d);
      u = unit(reject(u, tangent));
      const v = cross(tangent, u);
      const t = d / length;
      const radius =
        shape.endRadius +
        (shape.startRadius - shape.endRadius) * (1 - t) * (1 - shape.taperBias * t);
      return slots.map((k) => {
        const normal = add(mul(u, cosines[k]), mul(v, sines[k]));
        return vertex(owner, `${row}/${k}`, add(center, mul(normal, radius)));
      });
    }
    const sections = [shared ?? section(0, 0)];
    let landmark = sections[0];
    for (let i = 0; i < shape.points.length; i++) {
      const from = distances[i];
      const to = distances[i + 1];
      const count = Math.ceil((to - from) / 0.0032);
      for (let j = 1; j <= count; j++) {
        const d = j === count ? to : from + (to - from) * (j / count);
        const row = sections.length;
        const ring = section(d, row);
        join(owner, row, sections[row - 1], ring);
        sections.push(ring);
      }
      if (i === shape.landmark) landmark = sections[sections.length - 1];
    }
    cap(owner, id, shape.points[shape.points.length - 1], sections[sections.length - 1]);
    return { id, owner, sections, landmark };
  }

  const apex = trunkFrame(trunkHeight);
  const continuation = trunkSections[trunkSections.length - 1];
  const terminal = buildCyme(
    "terminal", terminalCyme, apex.center, apex.tangent, apex.radial, continuation,
  );
  const cymes = [terminal];
  const attachments: Attachment[] = [
    {
      id: "terminal",
      parentOwner: trunkOwner,
      childOwner: terminal.owner,
      mouth: continuation,
      throat: continuation,
    },
  ];

  for (const { shape, mouth } of windows) {
    const { id, seatY, sector, halfHeight, halfAngle, rise, collarReach } = shape;
    const parent = trunkFrame(seatY);
    const theta = phase(sector);
    const radial = add(
      mul(parent.radial, cosines[sector]),
      mul(parent.side, sines[sector]),
    );
    const departure = unit(add(radial, mul(parent.tangent, rise)));
    const start = add(
      add(parent.center, mul(radial, trunkRadius(seatY))),
      mul(departure, collarReach),
    );
    const cyme = buildCyme(id, shape, start, departure, cross(parent.tangent, radial));
    const throat = cyme.sections[0];
    const collarOwner = `${prefix}/collar/${id}`;

    // Start tangent into the aperture on the actual trunk chart (including
    // centerline curvature and taper). End tangent along the lateral shaft.
    const seamStep = 1e-3;
    const handle = 0.32;
    const handles = slots.map((k) => {
      const a = vertices[mouth[k]];
      const d = vertices[throat[k]];
      const h = seatY + (1 - seamStep) * halfHeight * sines[k];
      const angle = theta + (1 - seamStep) * halfAngle * cosines[k];
      const inside = trunkWall(trunkFrame(h), trunkRadius(h), Math.cos(angle), Math.sin(angle));
      const b = add(a, mul(sub(inside, a), handle / seamStep));
      const c = sub(d, mul(departure, handle * collarReach));
      return { a, b, c, d };
    });
    let last = mouth;
    for (let row = 1; row <= 5; row++) {
      const ring = row === 5 ? throat : handles.map(({ a, b, c, d }, k) =>
        vertex(collarOwner, `${row}/${k}`, cubic(a, b, c, d, row / 5)));
      join(collarOwner, row, last, ring);
      last = ring;
    }
    cymes.push(cyme);
    attachments.push({
      id, parentOwner: trunkOwner, childOwner: cyme.owner, collarOwner, mouth, throat,
    });
  }

  const referencePosition = new Float64Array(vertices.length * 3);
  for (let i = 0; i < vertices.length; i++) referencePosition.set(vertices[i], 3 * i);
  return {
    coordinateSpace: "borage-reference-shoot" as const,
    units: "visible-shoot-height" as const,
    viewDirection: [0, 0, 1] as const,
    viewUp: [0, 1, 0] as const,
    trunk: { owner: trunkOwner, sections: trunkSections },
    cymes,
    attachments,
    ports,
    vertexIds,
    vertexOwners,
    faceIds,
    faceOwners,
    referencePosition,
    position: new Float32Array(referencePosition),
    index: new Uint16Array(indices),
  };
}
