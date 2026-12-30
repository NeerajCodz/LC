// Frozen Borage cyme, in head-local authored units. These are source slots,
// not a botanical calibration, animation sample, or public organ graph.
type Vec = [number, number, number];
// axis t, position, arrival direction, uniform scale, delay, young, nod
type Node = [number, Vec, Vec, number, number, boolean, number];
const nodes: Node[] = [
  [0.14, [-0.31, -0.02, 0.22], [-0.42, -0.38, 0.82], 0.84, 0, false, 0.02],
  [0.3, [0.14, 0.18, 0.44], [0.08, -0.44, 0.89], 0.82, 0.03, false, 0.02],
  [0.46, [0.6, 0.22, 0.24], [0.72, -0.46, 0.52], 0.78, 0.06, false, 0.02],
  [0.63, [0.64, 0.09, -0.18], [0.64, -0.48, -0.6], 0.68, 0.09, false, 0.018],
  [0.8, [0.53, -0.04, 0.09], [0.32, -0.88, 0.35], 0.48, 0.12, true, 0.014],
  [0.94, [0.34, -0.07, 0.04], [-0.36, -0.88, 0.31], 0.38, 0.14, true, 0.012],
];

// The six pedicel roots sample the curve, not the nine-point axis polyline.
function axisAt(t: number): Vec {
  let x = 0,
    y = 0;
  for (let i = 0; i < 32; i++) {
    const u = ((i + 0.5) / 32) * t;
    const theta = 5.2 * u * (0.62 + 0.38 * u);
    const ds = (t / 32) * 1.52 * (1 - 0.52 * u);
    x += Math.sin(theta) * ds;
    y += Math.cos(theta) * ds;
  }
  return [x, y, 0.055 * Math.sin(Math.PI * t)];
}

// Specialization for these six non-antipodal directions: rotate +Y to the
// unit tangent via normalized (cross, 1 + dot), then recover XYZ radians.
function rotationOf([x, y, z]: Vec): Vec {
  const inv = 1 / Math.sqrt(z * z + x * x + (1 + y) * (1 + y));
  const qx = z * inv,
    qz = -x * inv,
    qw = (1 + y) * inv;
  return [
    Math.atan2(2 * qw * qx, 1 - 2 * qx * qx),
    Math.asin(2 * qx * qz),
    Math.atan2(2 * qw * qz, 1 - 2 * qz * qz),
  ];
}

function cluster(
  sourceClusterOrdinal: number,
  kind: "cyme" | "mature" | "young",
  position: Vec,
  rotation: Vec,
  scale: number,
  delay: number | null,
  nod: number,
) {
  const [x, y, z] = rotation;
  const cx = Math.cos(x),
    sx = Math.sin(x);
  const cy = Math.cos(y),
    sy = Math.sin(y);
  const cz = Math.cos(z),
    sz = Math.sin(z);
  // Columns of R_x R_y R_z times the positive uniform source scale.
  const basis: [Vec, Vec, Vec] = [
    [
      cy * cz * scale,
      (cx * sz + sx * cz * sy) * scale,
      (sx * sz - cx * cz * sy) * scale,
    ],
    [
      -cy * sz * scale,
      (cx * cz - sx * sz * sy) * scale,
      (sx * cz + cx * sz * sy) * scale,
    ],
    [sy * scale, -sx * cy * scale, cx * cy * scale],
  ];
  return {
    id: "borage-preview/cluster/" + sourceClusterOrdinal,
    sourceClusterOrdinal,
    kind,
    position,
    rotation,
    rotationOrder: "XYZ" as const,
    scale,
    basis,
    delay,
    nod,
  };
}

function normalizedDirection([x, y, z]: Vec): Vec {
  const inv = 1 / Math.sqrt(x * x + y * y + z * z);
  return [x * inv, y * inv, z * inv];
}

function flowerFrame(
  sourceClusterOrdinal: number,
  [, pos, , scale, delay, young, nod]: Node,
  direction: Vec,
) {
  return cluster(
    sourceClusterOrdinal,
    young ? "young" : "mature",
    [...pos],
    rotationOf(direction),
    scale,
    delay,
    nod,
  );
}

// Select a single authored flower frame without evaluating the cyme stalks.
export function borageFlowerFrame(sourceClusterOrdinal: number) {
  if (
    !Number.isInteger(sourceClusterOrdinal) ||
    sourceClusterOrdinal < 1 ||
    sourceClusterOrdinal > nodes.length
  ) {
    throw new RangeError("Unsupported Borage preview cluster ordinal");
  }
  const node = nodes[sourceClusterOrdinal - 1];
  return flowerFrame(sourceClusterOrdinal, node, normalizedDirection(node[2]));
}

export function borageFrames() {
  const origin = cluster(0, "cyme", [0, 0, 0], [0, 0, 0], 1, null, 0);
  const clusters = [origin];
  const axis = {
    id: "borage-preview/stalk/0",
    name: "scorpioid borage cyme axis",
    sourceStalkOrdinal: 0,
    ownerId: origin.id,
    points: Array.from({ length: 9 }, (_, i) => axisAt(i / 8)),
    radius: 0.024,
    endRadius: 0.008,
  };
  const pedicels = nodes.map(
    (node, i) => {
      const [axisT, pos, arrival] = node;
      const direction = normalizedDirection(arrival);
      const tip = flowerFrame(i + 1, node, direction);
      clusters.push(tip);
      const root = axisAt(axisT);
      const points: Vec[] = [
        root,
        [
          root[0] + (pos[0] - root[0]) * 0.42,
          Math.max(root[1], pos[1]) + 0.055,
          root[2] + (pos[2] - root[2]) * 0.42,
        ],
        [
          pos[0] - direction[0] * 0.055,
          pos[1] - direction[1] * 0.055,
          pos[2] - direction[2] * 0.055,
        ],
        [...pos],
      ];
      return {
        id: "borage-preview/stalk/" + (i + 1),
        name: "nodding borage floral pedicel",
        sourceStalkOrdinal: i + 1,
        ownerId: origin.id,
        tipClusterId: tip.id,
        axisT,
        points,
        radius: 0.012,
        endRadius: 0.0085,
      };
    },
  );
  // The frozen source appends bracts at the first three pedicel roots only.
  const bracts = Array.from({ length: 3 }, (_, i) => {
    const { axisT, points } = pedicels[i];
    const [x, y, z] = points[0];
    const side = i === 1 ? -1 : 1;
    const sourceStalkOrdinal = 7 + i;
    const bractPoints: Vec[] = [
      [x, y, z],
      [x - 0.03 * side, y + 0.075, z - 0.035],
      [x - 0.06 * side, y + 0.145, z - 0.07],
    ];
    return {
      id: "borage-preview/stalk/" + sourceStalkOrdinal,
      name: "leafy borage cyme bract",
      sourceStalkOrdinal,
      ownerId: origin.id,
      axisT,
      points: bractPoints,
      radius: 0.026,
      endRadius: 0.003,
      flatten: 0.26,
    };
  });
  return { clusters, axis, pedicels, bracts };
}

// Transform only fresh evaluated buffers. Uniform positive scale means the
// normal uses the same basis followed by normalization, without translation.
export function placeSurface(
  { basis: [a, b, c], position: t }: ReturnType<typeof cluster>,
  position: Float32Array,
  normal: Float32Array,
) {
  for (let k = 0; k < position.length; k += 3) {
    const x = position[k],
      y = position[k + 1],
      z = position[k + 2];
    const nx = normal[k],
      ny = normal[k + 1],
      nz = normal[k + 2];
    const u = a[0] * nx + b[0] * ny + c[0] * nz;
    const v = a[1] * nx + b[1] * ny + c[1] * nz;
    const w = a[2] * nx + b[2] * ny + c[2] * nz;
    const inv = 1 / Math.sqrt(u * u + v * v + w * w);
    normal[k] = u * inv;
    normal[k + 1] = v * inv;
    normal[k + 2] = w * inv;
    for (let j = 0; j < 3; j++)
      position[k + j] = a[j] * x + b[j] * y + c[j] * z + t[j];
  }
}
