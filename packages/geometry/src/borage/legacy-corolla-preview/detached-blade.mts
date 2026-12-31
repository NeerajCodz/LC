import {
  sampleParametricShell,
  validateParametricShell,
  type ParametricShell,
} from "../../parametric-shell/index.mjs";
import { sampleBorageLeafBlade } from "./foliage.mjs";
import type { Point } from "./samples.mjs";
import type { BoragePreviewQuality } from "./shell.mjs";

const organId = "borage-detached:cauline-blade-static";
// This thickness is newly authored. The legacy V1 descriptor remains 0.012.
const thickness = 0.010;
const weightUnits = 0x400000;
const bend = 0.44;
const rootRadius = Math.fround(0.0014);
const tipRadius = Math.fround(0.00025);
const radii: Point = Object.freeze([
  rootRadius,
  Math.fround((1 - bend) * rootRadius + bend * tipRadius),
  tipRadius,
]);
const hairPalette = Object.freeze({ color: "#c5cfb0", tipColor: "#eef2df" });

type Seat = readonly [face: number, a: number, b: number, dx: number, dy: number, dz: number];
type Tier = { columns: number; rows: number; seats: readonly Seat[] };

// Measured static seats in the strict shell's canonical triangle order. Two
// integer numerators specify each interior dyadic seat; the third is implied.
// The last three values retain the corresponding V1 tip-minus-root vector in
// source hair order. No V1 rendered, stored fold, or petiole buffers are needed.
const tiers = {
  overview: {
    columns: 6, rows: 10,
    seats: [
      [226, 3895049, 106026, 0.005698750871649713, 0.008049987320794538, -0.024839527333690038],
      [143, 128918, 3909810, 0.0032789202965159137, 0.00655623873727279, -0.020155773551067804],
      [69, 149577, 163422, -0.003283547894418287, 0.003815694361862132, 0.02693029940798017],
      [79, 130489, 174567, -0.00020601937588510304, 0.003380486967444196, 0.03040948060321127],
    ],
  },
  low: {
    columns: 12, rows: 16,
    seats: [
      [736, 3616853, 133229, 0.0027867870040905116, 0.007711404138812217, -0.025380830435170795],
      [449, 122385, 3900299, 0.0017404664808054193, 0.006257390803652896, -0.02035191161661899],
      [233, 126390, 187255, -0.0025775772213013914, 0.0028237949461439316, 0.02689411655893712],
      [273, 191344, 391766, 0.0031225799381887215, 0.0035844606226622666, 0.030268210683114874],
      [560, 164582, 140359, -0.0007657835326667847, 0.008623640420417633, -0.02130344157882134],
      [141, 139014, 165681, -0.005673838083259303, 0.0023342946340140225, 0.030459948871992777],
      [175, 129610, 166849, 0.003089026223258129, 0.00475939517240398, 0.02389598414600326],
      [161, 141028, 162464, -0.0019353751277227105, 0.004352016759518018, 0.023199297121193257],
      [100, 176888, 3877206, 0.003627015638620973, 0.0044557508141163105, 0.02773269805741747],
      [27, 106262, 3906429, 0.0038156523815611187, 0.0066750645911669015, 0.03301401308723503],
    ],
  },
  medium: {
    columns: 20, rows: 24,
    seats: [
      [1781, 195116, 3324785, -0.00024398186556778454, 0.007792451496950736, -0.025521004476448353],
      [1139, 262144, 3670016, 0.0005186239762423155, 0.006776351186741136, -0.020407328940133737],
      [589, 262144, 262144, -0.0040905831331725095, 0.001790648763025593, 0.02654758028950769],
      [724, 395807, 3630782, 0.007419936863030496, 0.0005571651567320979, 0.02907663357755548],
      [1351, 262144, 3670016, 0.004660480494801611, 0.008688202946344314, -0.02079813349846973],
      [410, 262144, 3670016, 0.005344821203498287, 0.0019739393003673777, 0.030482331985262304],
      [435, 262144, 262144, -0.005799523254609362, 0.004669220413235586, 0.02338103639974521],
      [456, 262144, 3670016, 0.0009681252957274671, 0.0065447683502658505, 0.023394334484265956],
      [248, 262144, 3670016, 0.004056433218762451, 0.004835086099653052, 0.02769142728354997],
      [87, 203282, 3612225, 0.002679632067728227, 0.006738548874975769, 0.03312697014917518],
      [1812, 668904, 174801, -0.002830775515719232, 0.009605664151545068, -0.023219512561347813],
      [1395, 262144, 3670016, 0.0052791153705314675, 0.007016303710353, -0.021225805813219662],
      [170, 262144, 3670016, 0.002000021039676947, 0.0074442680523083005, 0.030274373698021353],
      [167, 262144, 262144, 0.003822362411566388, 0.00438020496658359, 0.02664032808057902],
      [286, 262144, 3670016, 0.003742514127355795, 0.004506832642786507, 0.03023727653998147],
      [1410, 262144, 262144, -0.003670678716266612, 0.009723990681836492, -0.028113809516448974],
      [1309, 262144, 3670016, 0.004553506904834484, 0.005517400162119213, -0.02847705449775042],
      [1654, 386493, 200775, -0.0031474317465801163, 0.008294570549179148, -0.02386952176270433],
    ],
  },
  high: {
    columns: 32, rows: 32,
    seats: [
      [3864, 917758, 209558, -0.004503491430182027, 0.007932247404909498, -0.025101455342376695],
      [2453, 223052, 3573306, -0.0024104262032838136, 0.006622867323100079, -0.020276151039050894],
      [1324, 413088, 3579765, -0.005104580132765726, 0.0017029283698059006, 0.026355948588094327],
      [1516, 3285273, 635597, -0.004034373137174668, 0.005264276701473336, 0.030262700409686663],
      [2964, 367413, 231092, -0.0021411641834514356, 0.01133943747059607, -0.020897929516535463],
      [803, 234118, 372791, 0.0013366435847382355, 0.0034292560990857313, 0.031040163135212687],
      [941, 231368, 386495, -0.0020725421623472434, 0.0019684078043855635, 0.023683372693466934],
      [972, 365923, 3607924, 0.0031460996844498157, 0.005780128510802673, 0.02317836499567902],
      [526, 402082, 3557069, 0.0043298410211904115, 0.005126634906108152, 0.02766052216830516],
      [207, 273034, 3319164, 0.001065032420893175, 0.006286699535749396, 0.0332055679553324],
      [3852, 903473, 201558, -0.0027678195433117753, 0.009701786974234516, -0.0232143028121928],
      [3050, 386528, 236911, 0.001888019366144869, 0.009482890682943057, -0.021492527456996834],
      [297, 290336, 582949, -0.002267140462223205, 0.007743027731709984, 0.03025141939958117],
      [420, 387085, 3601268, -0.00009470236953662559, 0.005420411129130054, 0.02695352183814944],
      [600, 374748, 3586961, 0.0029751735463980356, 0.003359445198603206, 0.030274778380318626],
      [2927, 237207, 3584968, 0.0047880748328586464, 0.009215726086358789, -0.028019411358582685],
      [2866, 361220, 229232, 0.005448229876313465, 0.009475914682898656, -0.02807447615039911],
      [3443, 290234, 3271341, 0.0029758520153946727, 0.008698311904894118, -0.02384644839754931],
      [2650, 378022, 234150, -0.0020375267105802244, 0.006138603753235383, -0.027029736253590425],
      [3682, 662609, 222766, -0.0019576110688979374, 0.009329431862067361, -0.02561399971064419],
      [3598, 620099, 234201, -0.005699928331399207, 0.011358498271802353, -0.021339045559438406],
      [856, 371781, 3588896, -0.0016193321648389492, 0.0062420151427194925, 0.0323642623568092],
      [809, 232690, 368586, -0.00006671482331266354, 0.003342701532512593, 0.03242581101394759],
      [1376, 614255, 3292229, -0.0024774190061605597, 0.003751434991653202, 0.03003407542231977],
      [3617, 219904, 3315412, 0.00013050606081754727, 0.010351790686512152, -0.02971859162365624],
      [735, 233052, 376583, -0.00028948308003409404, 0.0002661354990695086, 0.034676659639431874],
      [1741, 233710, 1137591, 0.005254136732146544, 0.0020594273686891373, 0.027506716151535188],
      [3800, 899643, 244625, -0.0036108928981961504, 0.008745108089877496, -0.02356858207464185],
    ],
  },
  ultra: {
    columns: 48, rows: 44,
    seats: [
      [7803, 294608, 2530898, -0.001060810030969403, 0.006898524595875033, -0.02560923889289432],
      [5119, 317263, 3264181, -0.002547435430629033, 0.006974809575887753, -0.02024609752084236],
      [2617, 349377, 804294, 0.004874038555801888, 0.0031789379885079905, 0.026619280610536866],
      [3088, 830628, 3071090, 0.006922404231723897, -0.0005264680893873885, 0.028966125121429147],
      [6007, 336003, 3290010, -0.0006084908704128908, 0.00807332248420145, -0.021328688553994564],
      [1685, 331945, 574690, 0.001956033476405678, 0.0037750375858889296, 0.031026128795962008],
      [2066, 587276, 3281006, -0.002641588487250289, 0.006091263372866806, 0.023987957782473486],
      [1885, 333468, 587087, -0.0020585378232508417, 0.0028532875049471773, 0.022975883997484865],
      [1098, 589433, 3287165, -0.0005034253513703235, 0.006794497748201178, 0.027993949635745634],
      [604, 3272382, 644973, 0.0009159343137881276, 0.006590132239721991, 0.03321910921862425],
      [7846, 2767742, 290979, 0.0019735700388157154, 0.009707218246951643, -0.023294539395524092],
      [6197, 326848, 3285660, 0.0023995224524909695, 0.005715895131513049, -0.02178426292079307],
      [792, 621103, 3273826, 0.00353043397529286, 0.007003031744849231, 0.03013495932053082],
      [815, 301649, 602712, -0.0005465061412237258, 0.003942579847479921, 0.026878493155875177],
      [1264, 574975, 3285162, 0.004279230991304284, 0.00463384917231896, 0.030168610118358752],
      [6174, 566637, 320880, -0.003159616615903485, 0.011554871282038803, -0.02783225857481871],
      [5829, 332268, 3299759, 0.005618296633790709, 0.005604542423875092, -0.028286834061968795],
      [7182, 650112, 273162, 0.006125212539820013, 0.008837083879223773, -0.02322015816121945],
      [5492, 575450, 331373, -0.001978514829537925, 0.006962114007103393, -0.02701263708739546],
      [7532, 882526, 280937, 0.001166409800359338, 0.009344683222648031, -0.025660601281619858],
      [7257, 331546, 2989615, 0.001459359964264148, 0.010044256590787781, -0.022224461175703907],
      [1764, 573902, 3289049, -0.001533696352830835, 0.005765013325590984, 0.032342272936351404],
      [1699, 335080, 561477, -0.005262899062960583, 0.0034115573346266137, 0.03200111522669422],
      [2711, 340599, 815468, 0.0036220667845154875, 0.0022856631856079668, 0.029857073963829757],
      [7524, 868490, 284325, 0.0017750872408958882, 0.010608611459136164, -0.029642117082959003],
      [1561, 340209, 581482, 0.008163102304340975, 0.0032411367590533535, 0.033987522712707385],
      [3618, 2753961, 1150123, -0.0025556347700642773, 0.002085813106813439, 0.027891490219060185],
      [7750, 2746807, 320199, 0.00414141590847697, 0.009028458654174454, -0.023436860142759374],
      [3622, 2764074, 1145240, -0.0019512962690869176, 0.003239904436770802, 0.023034548092332158],
      [7808, 1131977, 279197, -0.0027918347583178946, 0.009745165181913817, -0.020181948592488706],
      [5834, 561040, 323078, 0.0052834749365238964, 0.009420405060588222, -0.028981932696627355],
      [1502, 578847, 3286451, -0.003280066699850828, 0.007567325669145641, 0.03340804800228816],
      [5539, 331609, 3286803, 0.0017178094764270097, 0.008225361240580598, -0.02846169677442688],
      [7934, 2487660, 308466, 0.003679706841999808, 0.0104338654575723, -0.025070308191827935],
      [5827, 332095, 3296851, 0.0043765229090345775, 0.0035807850594911095, -0.02762770517060638],
      [6695, 312850, 3264565, 0.005783340908291371, 0.007855515476243413, -0.02011076249928542],
      [7171, 346744, 2984576, 0.0030947500958645457, 0.006469973254595307, -0.03051659286293784],
      [4767, 339492, 3051362, 0.0018978171551471273, 0.006193055568498029, -0.02527407039267843],
      [1317, 327551, 580012, -0.0010085761652014608, 0.003265297916448029, 0.024358523362690794],
      [3295, 313214, 1104237, 0.004695080318179577, 0.0024041838091861667, 0.024451991466134804],
      [6970, 623079, 279528, 0.0024982165756932753, 0.010170263076733965, -0.027343265945224543],
      [3246, 3026876, 862458, -0.00711177913184978, -0.00016077866131747331, 0.02804893334340576],
    ],
  },
} as const satisfies Record<BoragePreviewQuality, Tier>;

function tierFor(quality: BoragePreviewQuality): Tier {
  if (typeof quality !== "string" || !Object.hasOwn(tiers, quality)) {
    throw new RangeError("Unsupported Borage preview quality");
  }
  return tiers[quality];
}

function staticMidsurface(u: number, v: number): [number, number, number] {
  // The frozen sampler already owns a fresh tuple, and the shell only reads it.
  return sampleBorageLeafBlade(u, v, 1) as [number, number, number];
}

// Reference before the public shell sampler's Float32 store, using its same
// finite difference, normalization order, and taper. This is not a widened
// copy of the emitted buffer: it preserves the authored offset for the proof.
function referenceSurface({ columns, rows }: Tier) {
  const stride = columns + 1, side = 3 * stride * (rows + 1);
  const result = new Float64Array(2 * side);
  const step = 0.0001;
  let i = 0;
  for (let row = 0; row <= rows; row++) {
    const v = row / rows, distance = thickness * (1 - 0.2 * v) * 0.5;
    for (let column = 0; column <= columns; column++, i += 3) {
      const u = column / columns;
      const p = staticMidsurface(u, v);
      const loU = staticMidsurface(Math.max(0, u - step), v);
      const hiU = staticMidsurface(Math.min(1, u + step), v);
      const loV = staticMidsurface(u, Math.max(0, v - step));
      const hiV = staticMidsurface(u, Math.min(1, v + step));
      const ux = hiU[0] - loU[0], uy = hiU[1] - loU[1], uz = hiU[2] - loU[2];
      const vx = hiV[0] - loV[0], vy = hiV[1] - loV[1], vz = hiV[2] - loV[2];
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      const inv = 1 / Math.sqrt(nx * nx + ny * ny + nz * nz);
      const x = nx * inv * distance, y = ny * inv * distance, z = nz * inv * distance;
      result[i] = p[0] + x;
      result[i + 1] = p[1] + y;
      result[i + 2] = p[2] + z;
      result[i + side] = p[0] - x;
      result[i + side + 1] = p[1] - y;
      result[i + side + 2] = p[2] - z;
    }
  }
  return result;
}

type Path = readonly [root: Point, bend: Point, tip: Point];
type Coordinates = Float64Array | Float32Array;

// The measured coordinates and offsets lift exactly onto this binary grid.
// Delay rounding the barycentric sum and each translated point until output.
const coordinateGrid = 2 ** 128;
const integerWeights = BigInt(weightUnits);
const lift = (x: number) => BigInt(x * coordinateGrid);

function seatedPath(
  position: Coordinates,
  index: ParametricShell["index"],
  [face, a, b, dx, dy, dz]: Seat,
  emit: (x: bigint) => number,
): Path {
  const faceOffset = 3 * face;
  const i = 3 * index[faceOffset], j = 3 * index[faceOffset + 1], k = 3 * index[faceOffset + 2];
  const p = BigInt(a), q = BigInt(b), r = integerWeights - p - q;
  const origin = (axis: number) =>
    (p * lift(position[i + axis]) + q * lift(position[j + axis]) + r * lift(position[k + axis])) /
    integerWeights;
  const x = origin(0), y = origin(1), z = origin(2);
  return [
    [emit(x), emit(y), emit(z)],
    [emit(x + lift(dx * bend)), emit(y + lift(dy * bend)), emit(z + lift(dz * bend))],
    [emit(x + lift(dx)), emit(y + lift(dy)), emit(z + lift(dz))],
  ];
}

const referenceCoordinate = (x: bigint) => Number(x) / coordinateGrid;
const emittedCoordinate = (x: bigint) => Math.fround(referenceCoordinate(x));

function barycentric([, a, b]: Seat): Point {
  return [a / weightUnits, b / weightUnits, (weightUnits - a - b) / weightUnits];
}

/** Opt-in detached static blade in legacy authored units; not a V1 parity
 * surface. Both admission endpoints privately use the frozen sampler at 1.
 * Opening 0 is not admitted, and no petiole, weld, placement or motion is
 * constructed. Only the static channels and neutral solid-curve paths leave
 * this module; the generic bridge's morph contract does not.
 */
export function evaluateBorageDetachedBladePreview(quality: BoragePreviewQuality) {
  const tier = tierFor(quality);
  const { columns, rows, seats } = tier;
  const shell = sampleParametricShell(organId, { columns, rows, thickness, sample: staticMidsurface });
  validateParametricShell(shell);
  const { position, normal, color, uv, index, metadata: m } = shell;
  const metadata = {
    meshId: m.meshId,
    organId: m.organId,
    columns: m.columns,
    rows: m.rows,
    periodic: m.periodic,
    thickness: m.thickness,
    stride: m.stride,
    vertices: m.vertices,
    triangles: m.triangles,
    axes: m.axes,
    units: m.units,
    sourceUnitScale: m.sourceUnitScale,
    legacyToSI: m.legacyToSI,
    uncertaintyMeters: m.uncertaintyMeters,
    sourceToLocalColumnMajor: m.sourceToLocalColumnMajor,
    indices: m.indices,
    winding: m.winding,
    normalPolicy: m.normalPolicy,
    uvPolicy: m.uvPolicy,
  };
  const referencePosition = referenceSurface(tier);
  const hairs = seats.map((seat) => ({
    sourceFace: seat[0],
    barycentric: barycentric(seat),
    referencePoints: seatedPath(referencePosition, index, seat, referenceCoordinate),
    points: seatedPath(position, index, seat, emittedCoordinate),
    radii,
  }));
  return { quality, blade: { metadata, position, normal, color, uv, index }, referencePosition, hairs, hairPalette };
}

function samePoint(a: Point, b: Point) {
  return Object.is(a[0], b[0]) && Object.is(a[1], b[1]) && Object.is(a[2], b[2]);
}

function samePath(a: Path, b: Path) {
  return samePoint(a[0], b[0]) && samePoint(a[1], b[1]) && samePoint(a[2], b[2]);
}

/** Validate the authored root bindings after handoff against both position
 * views. This is a correspondence check, not general contact admission.
 */
export function validateBorageDetachedBladeBindings({
  quality, blade: { position, index }, referencePosition, hairs,
}: ReturnType<typeof evaluateBorageDetachedBladePreview>): void {
  const { seats } = tierFor(quality);
  if (hairs.length !== seats.length) {
    throw new RangeError(organId + " hairs: count does not match quality");
  }
  for (let i = 0; i < seats.length; i++) {
    const hair = hairs[i], seat = seats[i];
    if (
      hair.sourceFace !== seat[0] || !samePoint(hair.barycentric, barycentric(seat)) ||
      !samePoint(hair.radii, radii) ||
      !samePath(hair.referencePoints, seatedPath(referencePosition, index, seat, referenceCoordinate)) ||
      !samePath(hair.points, seatedPath(position, index, seat, emittedCoordinate))
    ) {
      throw new RangeError(organId + " hair[" + i + "]: stale source-face binding or path");
    }
  }
}
