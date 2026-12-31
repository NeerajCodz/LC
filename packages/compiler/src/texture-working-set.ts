export type TextureByteCount = number | "unknown";

export type TextureResidentFormat =
  | "rgba8"
  | "rgba16f"
  | "block-4x4-8-byte"
  | "block-4x4-16-byte"
  | "unknown-transcode";

export interface TextureCopyDeclaration {
  readonly count: number | "unknown";
  // Declare the payload of one copy; it need not use the resident format or mip chain.
  readonly bytesPerCopy: TextureByteCount;
}

export type TextureTranscodeDeclaration =
  | { readonly status: "not-required" | "unresolved"; readonly target: null }
  | { readonly status: "supported" | "unsupported"; readonly target: string };

export interface TextureWorkingSetInput {
  readonly width: number;
  readonly height: number;
  // A number includes level zero; "full" continues through 1 × 1.
  readonly mipLevels: number | "full";
  // Caller-declared encoding of the serialized payload, not the GPU format.
  readonly encoding: string;
  readonly encodedBytes: TextureByteCount;
  // The layout to estimate, independent of the declared target's support status.
  readonly residentFormat: TextureResidentFormat;
  readonly transcode: TextureTranscodeDeclaration;
  // Groups describe simultaneously live copies, separated by payload size.
  readonly stagingCopies: readonly TextureCopyDeclaration[];
  readonly decodeCopies: readonly TextureCopyDeclaration[];
}

export interface TextureMipEstimate {
  readonly level: number;
  readonly width: number;
  readonly height: number;
  readonly estimatedBytes: TextureByteCount;
}

export interface TextureCopyEstimate extends TextureCopyDeclaration {
  readonly estimatedBytes: TextureByteCount;
}

export interface TextureCopyStageEstimate {
  readonly groups: readonly TextureCopyEstimate[];
  readonly count: number | "unknown";
  readonly estimatedBytes: TextureByteCount;
}

export interface TextureWorkingSetEstimate {
  readonly encoding: string;
  readonly encodedBytes: TextureByteCount;
  readonly residentFormat: TextureResidentFormat;
  readonly transcode: TextureTranscodeDeclaration;
  readonly levels: readonly TextureMipEstimate[];
  // This estimates the declared layout, even when the target is unsupported.
  readonly estimatedResidentBytes: TextureByteCount;
  readonly staging: TextureCopyStageEstimate;
  readonly decode: TextureCopyStageEstimate;
  readonly actualResidency: "not-measured";
}

// Bounds the input and traversal, not the quality tier or any device's capability.
const MAX_DIMENSION = 65_536;
const MAX_COPY_GROUPS = 1_024;

const residentLayouts = {
  rgba8: { unitSize: 1, bytesPerUnit: 4 },
  rgba16f: { unitSize: 1, bytesPerUnit: 8 },
  "block-4x4-8-byte": { unitSize: 4, bytesPerUnit: 8 },
  "block-4x4-16-byte": { unitSize: 4, bytesPerUnit: 16 },
  "unknown-transcode": null,
} as const satisfies Record<
  TextureResidentFormat,
  { unitSize: number; bytesPerUnit: number } | null
>;

function requireInteger(
  value: number,
  min: number,
  max: number,
  field: string,
): void {
  if (!Number.isSafeInteger(value) || value < min || value > max) {
    throw new RangeError(
      `${field} must be an integer from ${min} through ${max}`,
    );
  }
}

function checkedBytes(value: number, field: string): number {
  requireInteger(value, 0, Number.MAX_SAFE_INTEGER, field);
  return value;
}

function estimateCopyGroup(
  declaration: TextureCopyDeclaration | undefined,
  field: string,
): TextureCopyEstimate {
  if (
    declaration === null ||
    typeof declaration !== "object" ||
    Array.isArray(declaration)
  ) {
    throw new RangeError(`${field} must be a copy declaration`);
  }
  const { count, bytesPerCopy } = declaration;
  if (count !== "unknown")
    requireInteger(count, 0, Number.MAX_SAFE_INTEGER, `${field}.count`);
  if (bytesPerCopy !== "unknown")
    checkedBytes(bytesPerCopy, `${field}.bytesPerCopy`);

  const estimatedBytes =
    count === 0 || bytesPerCopy === 0
      ? 0
      : count === "unknown" || bytesPerCopy === "unknown"
        ? "unknown"
        : checkedBytes(count * bytesPerCopy, `${field} estimate`);
  return { count, bytesPerCopy, estimatedBytes };
}

function estimateCopies(
  declarations: readonly TextureCopyDeclaration[],
  field: string,
): TextureCopyStageEstimate {
  if (!Array.isArray(declarations) || declarations.length > MAX_COPY_GROUPS) {
    throw new RangeError(
      `${field} must be an array of at most ${MAX_COPY_GROUPS} copy declarations`,
    );
  }

  const groups: TextureCopyEstimate[] = [];
  const countField = `${field} count`;
  const estimateField = `${field} estimate`;
  let knownCount = 0;
  let knownBytes = 0;
  let hasUnknownCount = false;
  let hasUnknownBytes = false;
  for (let index = 0; index < declarations.length; index += 1) {
    const group = estimateCopyGroup(declarations[index], `${field}[${index}]`);
    groups.push(group);

    // Keep checking known subtotals even after an unknown group.
    if (group.count === "unknown") hasUnknownCount = true;
    else knownCount = checkedBytes(knownCount + group.count, countField);
    if (group.estimatedBytes === "unknown") hasUnknownBytes = true;
    else
      knownBytes = checkedBytes(
        knownBytes + group.estimatedBytes,
        estimateField,
      );
  }
  return {
    groups,
    count: hasUnknownCount ? "unknown" : knownCount,
    estimatedBytes: hasUnknownBytes ? "unknown" : knownBytes,
  };
}

function normalizeTranscode(
  declaration: TextureTranscodeDeclaration,
): TextureTranscodeDeclaration {
  if (
    declaration === null ||
    typeof declaration !== "object" ||
    Array.isArray(declaration)
  ) {
    throw new RangeError("transcode must be a declaration");
  }

  const { status, target } = declaration;
  switch (status) {
    case "not-required":
    case "unresolved":
      if (target !== null) {
        throw new RangeError(`transcode.target must be null for ${status}`);
      }
      return { status, target };
    case "supported":
    case "unsupported":
      if (typeof target !== "string" || target.trim().length === 0) {
        throw new RangeError(
          `transcode.target must be a nonempty label for ${status}`,
        );
      }
      return { status, target };
    default:
      throw new RangeError("unsupported transcode.status");
  }
}

/** Estimates one texture's payloads, excluding driver allocation, alignment and cache effects. */
export function estimateTextureWorkingSet(
  input: TextureWorkingSetInput,
): TextureWorkingSetEstimate {
  const { width, height, mipLevels, encoding, encodedBytes, residentFormat } =
    input;
  requireInteger(width, 1, MAX_DIMENSION, "width");
  requireInteger(height, 1, MAX_DIMENSION, "height");
  if (typeof encoding !== "string" || encoding.trim().length === 0) {
    throw new RangeError("encoding must be a nonempty declared label");
  }
  if (encodedBytes !== "unknown") checkedBytes(encodedBytes, "encodedBytes");
  if (
    typeof residentFormat !== "string" ||
    !Object.hasOwn(residentLayouts, residentFormat)
  ) {
    throw new RangeError(
      "unsupported residentFormat; use unknown-transcode when unresolved",
    );
  }

  // One level for each bit of the larger dimension, including the final 1 × 1.
  const fullLevels = 32 - Math.clz32(Math.max(width, height));
  const levelCount = mipLevels === "full" ? fullLevels : mipLevels;
  requireInteger(levelCount, 1, fullLevels, "mipLevels");

  const transcode = normalizeTranscode(input.transcode);
  const staging = estimateCopies(input.stagingCopies, "stagingCopies");
  const decode = estimateCopies(input.decodeCopies, "decodeCopies");
  const layout = residentLayouts[residentFormat];
  const levels: TextureMipEstimate[] = [];
  let residentBytes = 0;
  for (
    let level = 0, mipWidth = width, mipHeight = height;
    level < levelCount;
    level += 1
  ) {
    let estimatedBytes: TextureByteCount = "unknown";
    if (layout !== null) {
      // A positive dimension always occupies at least one texel or complete block.
      const unitsWide = Math.ceil(mipWidth / layout.unitSize);
      const unitsHigh = Math.ceil(mipHeight / layout.unitSize);
      estimatedBytes = checkedBytes(
        unitsWide * unitsHigh * layout.bytesPerUnit,
        "mip estimate",
      );
      residentBytes = checkedBytes(
        residentBytes + estimatedBytes,
        "resident estimate",
      );
    }
    levels.push({ level, width: mipWidth, height: mipHeight, estimatedBytes });
    mipWidth = Math.max(1, Math.floor(mipWidth / 2));
    mipHeight = Math.max(1, Math.floor(mipHeight / 2));
  }

  return {
    encoding,
    encodedBytes,
    residentFormat,
    transcode,
    levels,
    estimatedResidentBytes: layout === null ? "unknown" : residentBytes,
    staging,
    decode,
    actualResidency: "not-measured",
  };
}
