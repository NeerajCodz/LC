import { Matrix3, Matrix4, Vector3 } from "three";

type StaticDrawSample = Readonly<{
  meshId: string;
  bloom: number;
  index: Uint16Array | Uint32Array;
  position: Float32Array;
  normal: Float32Array;
  closedPosition?: Float32Array;
  closedNormal?: Float32Array;
}>;

type AffineFrame = Readonly<{
  matrix: Matrix4;
  basis: Matrix3;
  reflected: boolean;
}>;

type SampledDraw = {
  position: Float32Array;
  normal: Float32Array;
  sourceVertex: Uint32Array;
  reflected: boolean;
};

/** Snapshot caller-controlled coefficients before validating geometry inputs. */
export function captureNeutralAffineFrame(
  transform: Matrix4 | undefined,
  meshId: string,
  bloom: number,
): AffineFrame | undefined {
  if (transform === undefined) return undefined;

  function fail(reason: string): never {
    throw new RangeError(`${meshId} bloom ${bloom} transform: ${reason}`);
  }

  if (!(transform instanceof Matrix4)) fail("expected a finite Matrix4");
  const input = transform.elements;
  if (!Array.isArray(input) || input.length !== 16) fail("expected a finite Matrix4");
  const matrix = new Matrix4();
  const e = matrix.elements;
  for (let i = 0; i < 16; i++) {
    const coefficient = input[i]!;
    if (!Number.isFinite(coefficient)) fail("expected a finite Matrix4");
    e[i] = coefficient;
  }
  if (e[3] !== 0 || e[7] !== 0 || e[11] !== 0 || e[15] !== 1)
    fail("expected an affine Matrix4");

  // Use the same cofactor order as Matrix3.invert; translation is irrelevant.
  const det =
    e[0] * (e[10] * e[5] - e[6] * e[9]) +
    e[1] * (e[6] * e[8] - e[10] * e[4]) +
    e[2] * (e[9] * e[4] - e[5] * e[8]);
  if (!Number.isFinite(det) || det === 0)
    fail("expected a nonsingular linear part");
  const basis = new Matrix3().getNormalMatrix(matrix);
  if (!basis.elements.every(Number.isFinite)) fail("non-finite inverse transpose");
  return { matrix, basis, reflected: det < 0 };
}

function edge(out: Vector3, position: Float32Array, a: number, b: number) {
  return out.set(
    position[b]! - position[a]!,
    position[b + 1]! - position[a + 1]!,
    position[b + 2]! - position[a + 2]!,
  );
}

/** Sample a validated neutral source into owned, nonindexed draw channels. */
export function sampleNeutralStaticDraw(
  input: StaticDrawSample & Readonly<{ transform?: Matrix4 }>,
): SampledDraw {
  const frame = captureNeutralAffineFrame(input.transform, input.meshId, input.bloom);
  return sampleCapturedNeutralStaticDraw(input, frame);
}

export function sampleCapturedNeutralStaticDraw(
  {
    meshId,
    bloom,
    index,
    position,
    normal,
    closedPosition,
    closedNormal,
  }: StaticDrawSample,
  frame: AffineFrame | undefined,
): SampledDraw {
  function fail(field: string, reason: string): never {
    throw new RangeError(`${meshId} bloom ${bloom} ${field}: ${reason}`);
  }

  const matrix = frame?.matrix;
  const basis = frame?.basis;
  const reflected = frame?.reflected ?? false;
  const sourcePosition = bloom === 0 ? closedPosition ?? position : position;
  const sourceNormal = bloom === 0 ? closedNormal ?? normal : normal;
  const interior = bloom > 0 && bloom < 1;
  const targetPosition = interior ? closedPosition : undefined;
  const targetNormal = interior ? closedNormal : undefined;
  const closedWeight = 1 - bloom;

  const sourceVertex = new Uint32Array(index.length);
  const drawPosition = new Float32Array(3 * index.length);
  const sample = new Vector3();
  const target = new Vector3();
  const ab = new Vector3();
  const ac = new Vector3();

  function blend(open: Vector3, closed: Vector3) {
    return open.multiplyScalar(bloom).addScaledVector(closed, closedWeight);
  }

  // Round transformed endpoints before sampling, as when Three reads the
  // stored open and closed attributes. Keep only the final expanded channels.
  function packEndpoint(out: Vector3, field: string, vertex: number) {
    out.set(Math.fround(out.x), Math.fround(out.y), Math.fround(out.z));
    if (!Number.isFinite(out.x) || !Number.isFinite(out.y) || !Number.isFinite(out.z))
      fail(`${field}[${vertex}]`, "non-finite transformed Float32 tuple");
  }

  function readPosition(out: Vector3, input: Float32Array, vertex: number, field: string) {
    out.fromArray(input, 3 * vertex);
    if (matrix) packEndpoint(out.applyMatrix4(matrix), field, vertex);
  }

  for (let i = 0; i < index.length; i += 3) {
    const a = index[i]!;
    const b = index[i + 1]!;
    const c = index[i + 2]!;
    sourceVertex[i] = a;
    sourceVertex[i + 1] = reflected ? c : b;
    sourceVertex[i + 2] = reflected ? b : c;
    const lane = 3 * i;
    for (let j = 0; j < 3; j++) {
      const vertex = sourceVertex[i + j]!;
      readPosition(sample, sourcePosition, vertex, "position");
      if (targetPosition) {
        readPosition(target, targetPosition, vertex, "target position");
        blend(sample, target);
      }
      sample.toArray(drawPosition, lane + 3 * j);
    }

    // Form the signed source reference from edges in Number precision. A
    // reflection's B/C swap is already present in the independently stored draw.
    edge(ab, sourcePosition, 3 * a, 3 * b);
    edge(ac, sourcePosition, 3 * a, 3 * c);
    if (targetPosition) {
      blend(ab, edge(target, targetPosition, 3 * a, 3 * b));
      blend(ac, edge(target, targetPosition, 3 * a, 3 * c));
    }
    sample.crossVectors(ab, ac);
    if (basis) sample.applyMatrix3(basis);
    edge(ab, drawPosition, lane, lane + 3);
    edge(ac, drawPosition, lane, lane + 6);
    const agreement = sample.dot(ab.cross(ac));
    if (!(agreement > 0) || !Number.isFinite(agreement))
      fail(`triangle[${i / 3}]`, "Float32 face lost area or winding");
  }

  function readNormal(out: Vector3, input: Float32Array, vertex: number, field: string) {
    out.fromArray(input, 3 * vertex);
    if (basis) {
      packEndpoint(out.applyMatrix3(basis), field, vertex);
      if (out.x === 0 && out.y === 0 && out.z === 0)
        fail(`${field}[${vertex}]`, "zero transformed normal");
    }
  }

  const drawNormal = new Float32Array(drawPosition.length);
  for (let i = 0; i < sourceVertex.length; i++) {
    const vertex = sourceVertex[i]!;
    const lane = 3 * i;
    readNormal(sample, sourceNormal, vertex, "normal");
    if (targetNormal) {
      readNormal(target, targetNormal, vertex, "target normal");
      blend(sample, target);
    }
    // Retain the inverse-transpose magnitudes until after interpolation.
    const length = Math.hypot(sample.x, sample.y, sample.z);
    if (!Number.isFinite(length) || length === 0)
      fail(`normal[${i}]`, "undefined sample direction");
    sample.set(sample.x / length, sample.y / length, sample.z / length).toArray(drawNormal, lane);

    if (basis) {
      const sourceLane = 3 * vertex;
      ab.fromArray(sourceNormal, sourceLane);
      if (targetNormal) blend(ab, target.fromArray(targetNormal, sourceLane));
      ab.applyMatrix3(basis);
      const agreement = sample.fromArray(drawNormal, lane).dot(ab);
      if (!(agreement > 0) || !Number.isFinite(agreement))
        fail(`normal[${i}]`, "Float32 sample lost normal direction");
    }
  }

  return { position: drawPosition, normal: drawNormal, sourceVertex, reflected };
}
