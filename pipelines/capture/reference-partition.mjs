import { createHash } from "node:crypto";
import { isArrayBuffer, isProxy, isUint8Array } from "node:util/types";

const VERSION = "lc-capture-partition-preview/1";
const PLAN_KEYS = ["schemaVersion", "partitionId", "frozenAt", "entries"];
const ENTRY_KEYS = [
  "id",
  "role",
  "specimenId",
  "taxonResolution",
  "stage",
  "contentSha256",
  "rawSha256s",
  "captureRecordSha256",
  "grade",
  "review",
];
const REVIEW_KEYS = [
  "state",
  "receiptSha256",
  "role",
  "use",
  "contentSha256",
  "rawSha256s",
  "captureRecordSha256",
];
const PAYLOAD_KEYS = [
  ...PLAN_KEYS,
  "development",
  "heldOut",
  "withheld",
  "status",
  "requiresIndependentReview",
  "releaseAllowed",
];
const ROLE_USE = new Map([
  ["development", "protected-fitting"],
  ["held-out", "protected-evaluation"],
]);
const PLACEHOLDER_IDS = new Set([
  "unknown",
  "unavailable",
  "unset",
  "undefined",
  "null",
  "none",
  "na",
  "n-a",
  "not-applicable",
  "not-recorded",
  "pending",
  "missing",
  "tbd",
  "todo",
  "placeholder",
  "redacted",
]);
const REVIEW_REQUIRED = {
  requiresIndependentReview: true,
  releaseAllowed: false,
};

const invalid = (errors, path, code) => errors.push({ path, code });
const fail = (errors) => ({ ok: false, errors });
const sum = (json) => createHash("sha256").update(json, "utf8").digest("hex");

function plainRecord(value) {
  if (
    typeof value !== "object" ||
    value === null ||
    isProxy(value) ||
    Object.getPrototypeOf(value) !== Object.prototype
  )
    return null;
  const keys = Reflect.ownKeys(value);
  const properties = [];
  for (const key of keys) {
    const descriptor = Object.getOwnPropertyDescriptor(value, key);
    if (
      typeof key !== "string" ||
      !descriptor.enumerable ||
      !Object.hasOwn(descriptor, "value")
    )
      return null;
    properties.push([key, descriptor.value]);
  }
  return Object.fromEntries(properties);
}

function isPlainArray(value) {
  return (
    !isProxy(value) &&
    Array.isArray(value) &&
    Object.getPrototypeOf(value) === Array.prototype
  );
}

function plainArray(value) {
  if (
    !isPlainArray(value) ||
    Reflect.ownKeys(value).length !== value.length + 1
  )
    return null;
  const copy = [];
  for (let i = 0; i < value.length; i += 1) {
    const descriptor = Object.getOwnPropertyDescriptor(value, i);
    if (!descriptor?.enumerable || !Object.hasOwn(descriptor, "value"))
      return null;
    copy.push(descriptor.value);
  }
  return copy;
}

function readRecord(value, path, errors) {
  const record = plainRecord(value);
  if (record === null) invalid(errors, path, "INVALID_RECORD");
  return record;
}

function exactFields(record, keys, path, errors) {
  if (Object.keys(record).some((key) => !keys.includes(key))) {
    // The unexpected key might itself contain private metadata.
    invalid(errors, path, "UNEXPECTED_FIELD");
    return false;
  }
  const missing = keys.filter((key) => !Object.hasOwn(record, key));
  for (const key of missing) invalid(errors, path + "." + key, "MISSING_FIELD");
  return missing.length === 0;
}

function requireValue(condition, path, code, errors) {
  if (!condition) invalid(errors, path, code);
}

const opaqueId = (value) =>
  typeof value === "string" &&
  value.length <= 64 &&
  /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/u.test(value) &&
  !PLACEHOLDER_IDS.has(value);

const validDigest = (value) =>
  typeof value === "string" &&
  value.length === 64 &&
  /^[0-9a-f]{64}$/u.test(value) &&
  !/^([0-9a-f])\1{63}$/u.test(value);

function exactUtc(value) {
  if (
    typeof value !== "string" ||
    !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/u.test(value)
  )
    return false;
  const millis = Date.parse(value);
  return Number.isFinite(millis) && new Date(millis).toISOString() === value;
}

function digestList(value, path, errors) {
  const copy = plainArray(value);
  if (copy === null) {
    invalid(errors, path, "INVALID_ARRAY");
    return null;
  }
  if (copy.length === 0) invalid(errors, path, "EMPTY_LIST");
  const seen = new Set();
  copy.forEach((item, i) => {
    const at = path + "[" + i + "]";
    if (!validDigest(item)) invalid(errors, at, "INVALID_DIGEST");
    else if (seen.has(item)) invalid(errors, at, "DUPLICATE_DIGEST");
    else seen.add(item);
  });
  return copy;
}

function readReview(value, path, errors) {
  const review = readRecord(value, path, errors);
  if (
    !review ||
    !exactFields(
      review,
      review.state === "reviewed" ? REVIEW_KEYS : ["state"],
      path,
      errors,
    )
  )
    return null;
  if (["unknown", "restricted", "denied"].includes(review.state))
    return { state: review.state };
  if (review.state !== "reviewed") {
    invalid(errors, path + ".state", "INVALID_REVIEW_STATE");
    return null;
  }
  const start = errors.length;
  const {
    state,
    receiptSha256,
    role,
    use,
    contentSha256,
    captureRecordSha256,
  } = review;
  requireValue(ROLE_USE.has(role), path + ".role", "INVALID_ROLE", errors);
  requireValue(
    use === "protected-fitting" || use === "protected-evaluation",
    path + ".use",
    "INVALID_REVIEW_USE",
    errors,
  );
  for (const [key, digest] of Object.entries({
    receiptSha256,
    contentSha256,
    captureRecordSha256,
  })) {
    requireValue(
      validDigest(digest),
      path + "." + key,
      "INVALID_DIGEST",
      errors,
    );
  }
  const ancestry = digestList(review.rawSha256s, path + ".rawSha256s", errors);
  if (errors.length !== start) return null;
  return {
    state,
    receiptSha256,
    role,
    use,
    contentSha256,
    rawSha256s: ancestry.sort(),
    captureRecordSha256,
  };
}

function readEntry(value, path, errors) {
  const entry = readRecord(value, path, errors);
  if (!entry || !exactFields(entry, ENTRY_KEYS, path, errors)) return null;
  const start = errors.length;
  const {
    id,
    role,
    specimenId,
    taxonResolution,
    stage,
    contentSha256,
    captureRecordSha256,
    grade,
  } = entry;
  requireValue(opaqueId(id), path + ".id", "INVALID_ID", errors);
  requireValue(ROLE_USE.has(role), path + ".role", "INVALID_ROLE", errors);
  requireValue(
    specimenId === null || opaqueId(specimenId),
    path + ".specimenId",
    "INVALID_ID",
    errors,
  );
  requireValue(
    ["unknown", "unresolved", "resolved"].includes(taxonResolution),
    path + ".taxonResolution",
    "INVALID_TAXON_RESOLUTION",
    errors,
  );
  requireValue(
    stage === null || (Number.isFinite(stage) && stage >= 0 && stage <= 1),
    path + ".stage",
    "INVALID_STAGE",
    errors,
  );
  requireValue(
    contentSha256 === null || validDigest(contentSha256),
    path + ".contentSha256",
    "INVALID_DIGEST",
    errors,
  );
  requireValue(
    captureRecordSha256 === null || validDigest(captureRecordSha256),
    path + ".captureRecordSha256",
    "INVALID_DIGEST",
    errors,
  );
  requireValue(
    ["E0", "E1", "E2", "E3", "E4"].includes(grade),
    path + ".grade",
    "INVALID_GRADE",
    errors,
  );
  const rawSha256s =
    entry.rawSha256s === null
      ? null
      : digestList(entry.rawSha256s, path + ".rawSha256s", errors);
  const review = readReview(entry.review, path + ".review", errors);
  if (errors.length !== start) return null;
  rawSha256s?.sort();
  if (review.state === "reviewed") {
    if (review.role !== role || review.use !== ROLE_USE.get(role)) {
      invalid(errors, path + ".review", "REVIEW_SCOPE_MISMATCH");
    } else if (
      (contentSha256 !== null && review.contentSha256 !== contentSha256) ||
      (captureRecordSha256 !== null &&
        review.captureRecordSha256 !== captureRecordSha256) ||
      (rawSha256s !== null &&
        (rawSha256s.length !== review.rawSha256s.length ||
          rawSha256s.some((hash, i) => hash !== review.rawSha256s[i])))
    ) {
      invalid(errors, path + ".review", "REVIEW_SOURCE_MISMATCH");
    }
  }
  if (errors.length !== start) return null;
  return {
    id,
    role,
    specimenId,
    taxonResolution,
    stage: stage === 0 ? 0 : stage,
    contentSha256,
    rawSha256s,
    captureRecordSha256,
    grade,
    review,
  };
}

function omissionReasons(row) {
  const reasons = [];
  if (row.review.state !== "reviewed")
    reasons.push("permission-" + row.review.state);
  if (row.grade === "E0" || row.grade === "E1")
    reasons.push("insufficient-media-grade");
  if (row.contentSha256 === null) reasons.push("missing-content-digest");
  if (row.rawSha256s === null) reasons.push("missing-raw-lineage");
  if (row.captureRecordSha256 === null) reasons.push("missing-capture-record");
  return reasons;
}

function buildPayload(input, path, errors) {
  const { schemaVersion, partitionId, frozenAt } = input;
  requireValue(
    schemaVersion === VERSION,
    path + ".schemaVersion",
    "UNKNOWN_VERSION",
    errors,
  );
  requireValue(
    opaqueId(partitionId),
    path + ".partitionId",
    "INVALID_ID",
    errors,
  );
  requireValue(
    exactUtc(frozenAt),
    path + ".frozenAt",
    "INVALID_TIMESTAMP",
    errors,
  );
  const sourceEntries = plainArray(input.entries);
  if (sourceEntries === null) {
    invalid(errors, path + ".entries", "INVALID_ARRAY");
    return null;
  }
  const entries = sourceEntries.map((value, i) =>
    readEntry(value, path + ".entries[" + i + "]", errors),
  );
  if (errors.length !== 0) return null;

  const ids = new Set();
  const rawByContent = new Map();
  const specimenByCaptureRecord = new Map();
  entries.forEach((row, i) => {
    const at = path + ".entries[" + i + "]";
    if (ids.has(row.id)) invalid(errors, at + ".id", "DUPLICATE_ID");
    ids.add(row.id);
    // CAP-001 records describe one physical individual per visit.
    if (row.captureRecordSha256 !== null && row.specimenId !== null) {
      const knownSpecimen = specimenByCaptureRecord.get(row.captureRecordSha256);
      if (knownSpecimen === undefined)
        specimenByCaptureRecord.set(row.captureRecordSha256, row.specimenId);
      else if (knownSpecimen !== row.specimenId)
        invalid(errors, at + ".specimenId", "CAPTURE_RECORD_SPECIMEN_MISMATCH");
    }
    if (row.contentSha256 !== null) {
      if (rawByContent.has(row.contentSha256))
        invalid(errors, at + ".contentSha256", "DUPLICATE_CONTENT");
      rawByContent.set(row.contentSha256, row.rawSha256s);
      if (
        row.rawSha256s?.length > 1 &&
        row.rawSha256s.includes(row.contentSha256)
      )
        invalid(errors, at + ".rawSha256s", "CONTRADICTORY_SELF_LINEAGE");
    }
  });
  if (errors.length !== 0) return null;

  // Omitted rows still disprove a claim that their known derivative bytes are original.
  // Do not expand or repair ancestry: the submitted flattened list is bound to the review.
  entries.forEach((row, i) => {
    if (omissionReasons(row).length !== 0) return;
    if (
      row.rawSha256s.some((hash) => {
        const knownLineage = rawByContent.get(hash);
        return (
          knownLineage != null &&
          (knownLineage.length !== 1 || knownLineage[0] !== hash)
        );
      })
    ) {
      invalid(
        errors,
        path + ".entries[" + i + "].rawSha256s",
        "NONTERMINAL_ORIGINAL",
      );
    }
  });
  if (errors.length !== 0) return null;

  const development = [];
  const heldOut = [];
  const withheld = [];
  const developmentSources = new Set();
  const heldOutSources = new Set();
  entries.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  for (const row of entries) {
    const reasons = omissionReasons(row);
    if (reasons.length !== 0) {
      withheld.push({ id: row.id, reasons });
      continue;
    }
    const developmentRole = row.role === "development";
    (developmentRole ? development : heldOut).push(row.id);
    const sources = developmentRole ? developmentSources : heldOutSources;
    sources.add(row.contentSha256);
    for (const original of row.rawSha256s) sources.add(original);
  }
  for (const hash of developmentSources) {
    if (heldOutSources.has(hash)) {
      invalid(errors, path + ".entries", "SHARED_ORIGINAL");
      return null;
    }
  }

  const status =
    development.length > 0 && heldOut.length > 0
      ? "ready-for-independent-review"
      : "not-ready";
  return {
    schemaVersion,
    partitionId,
    frozenAt,
    entries,
    development,
    heldOut,
    withheld,
    status,
    ...REVIEW_REQUIRED,
  };
}

/** Seal a parsed plan without accessing evidence bytes or verifying permission. */
export function freezeReferencePartition(value) {
  const errors = [];
  const input = readRecord(value, "$", errors);
  if (!input || !exactFields(input, PLAN_KEYS, "$", errors))
    return fail(errors);
  const payload = buildPayload(input, "$", errors);
  if (!payload) return fail(errors);
  const canonicalJson = JSON.stringify(payload);
  return {
    ok: true,
    sealed: { payload, digest: sum(canonicalJson) },
    canonicalJson,
  };
}

// Rebuild known output fields rather than hashing a supplied object or trusting its allowlist.
function sameCanonical(expected, value) {
  if (expected === null || typeof expected !== "object")
    return Object.is(expected, value);
  if (Array.isArray(expected)) {
    const copy = plainArray(value);
    return (
      copy !== null &&
      copy.length === expected.length &&
      expected.every((item, i) => sameCanonical(item, copy[i]))
    );
  }
  const copy = plainRecord(value);
  const keys = Object.keys(expected);
  return (
    copy !== null &&
    Object.keys(copy).length === keys.length &&
    keys.every(
      (key) =>
        Object.hasOwn(copy, key) && sameCanonical(expected[key], copy[key]),
    )
  );
}

function readFittingSeal(sealed, expectedDigest, errors) {
  requireValue(
    validDigest(expectedDigest),
    "$.expectedDigest",
    "INVALID_DIGEST",
    errors,
  );
  const envelope = readRecord(sealed, "$.sealed", errors);
  let supplied = null;
  if (
    envelope &&
    exactFields(envelope, ["payload", "digest"], "$.sealed", errors)
  ) {
    requireValue(
      validDigest(envelope.digest),
      "$.sealed.digest",
      "INVALID_DIGEST",
      errors,
    );
    supplied = readRecord(envelope.payload, "$.sealed.payload", errors);
    if (supplied)
      exactFields(supplied, PAYLOAD_KEYS, "$.sealed.payload", errors);
  }
  return { envelope, supplied };
}

function verifyFittingSeal(
  { envelope, supplied },
  expectedDigest,
  fittingStartedAt,
  errors,
) {
  const payload = buildPayload(supplied, "$.sealed.payload", errors);
  if (!payload) return null;
  if (!sameCanonical(payload, supplied)) {
    invalid(errors, "$.sealed.payload", "NONCANONICAL_RECEIPT");
    return null;
  }
  const computed = sum(JSON.stringify(payload));
  if (envelope.digest !== computed)
    invalid(errors, "$.sealed.digest", "DIGEST_MISMATCH");
  else if (expectedDigest !== computed)
    invalid(errors, "$.expectedDigest", "PIN_MISMATCH");
  else if (payload.status !== "ready-for-independent-review")
    invalid(errors, "$.sealed.payload", "PARTITION_NOT_READY");
  else if (Date.parse(fittingStartedAt) <= Date.parse(payload.frozenAt)) {
    invalid(errors, "$.ledger.fittingStartedAt", "FITTING_NOT_AFTER_FREEZE");
  }
  if (errors.length !== 0) return null;
  return payload;
}

function matchFittingDigests(payload, used, inputPath, errors) {
  const labels = new Map();
  const developmentIds = new Set(payload.development);
  const heldOutIds = new Set(payload.heldOut);
  for (const row of payload.entries) {
    if (row.contentSha256 !== null) {
      labels.set(
        row.contentSha256,
        developmentIds.has(row.id)
          ? null
          : heldOutIds.has(row.id)
            ? "HELD_OUT_INPUT"
            : "WITHHELD_INPUT",
      );
    }
  }
  used.forEach((hash, i) => {
    if (labels.get(hash) === null) return;
    invalid(
      errors,
      inputPath + "[" + i + "]",
      labels.get(hash) ?? "UNKNOWN_INPUT",
    );
  });
}

/** Check a declared ledger against a digest pinned outside the fitting worker's receipt. */
export function verifyFittingInputs(sealed, expectedDigest, ledger) {
  const errors = [];
  const seal = readFittingSeal(sealed, expectedDigest, errors);
  const declaration = readRecord(ledger, "$.ledger", errors);
  let used = null;
  if (
    declaration &&
    exactFields(
      declaration,
      ["fittingStartedAt", "inputContentSha256s"],
      "$.ledger",
      errors,
    )
  ) {
    requireValue(
      exactUtc(declaration.fittingStartedAt),
      "$.ledger.fittingStartedAt",
      "INVALID_TIMESTAMP",
      errors,
    );
    used = digestList(
      declaration.inputContentSha256s,
      DECLARED_DIGESTS,
      errors,
    );
  }
  if (errors.length !== 0) return fail(errors);

  const payload = verifyFittingSeal(
    seal,
    expectedDigest,
    declaration.fittingStartedAt,
    errors,
  );
  if (!payload) return fail(errors);
  matchFittingDigests(payload, used, DECLARED_DIGESTS, errors);
  return errors.length === 0
    ? { ok: true, result: "ledger-matches-declared-plan", ...REVIEW_REQUIRED }
    : fail(errors);
}

const typedArrayPrototype = Object.getPrototypeOf(Uint8Array.prototype);
const viewBuffer = Object.getOwnPropertyDescriptor(
  typedArrayPrototype,
  "buffer",
).get;
const viewOffset = Object.getOwnPropertyDescriptor(
  typedArrayPrototype,
  "byteOffset",
).get;
const viewLength = Object.getOwnPropertyDescriptor(
  typedArrayPrototype,
  "byteLength",
).get;
const bufferResizable = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  "resizable",
)?.get;
const INPUT_BYTES = "$.ledger.inputBytes";
const DECLARED_DIGESTS = "$.ledger.inputContentSha256s";
// Offline preview work bounds, not capture, publication or rights rules.
const MAX_BYTE_INPUTS = 256;
const MAX_VIEW_BYTES = 16 * 1024 * 1024;
const MAX_TOTAL_BYTES = 64 * 1024 * 1024;

function fixedByteView(input) {
  if (!isUint8Array(input)) return null;
  const buffer = viewBuffer.call(input);
  // Only a fixed ordinary ArrayBuffer can be hashed here. Do not read a
  // caller's view properties or copy its backing storage.
  if (!isArrayBuffer(buffer) || bufferResizable?.call(buffer)) return null;
  try {
    return new Uint8Array(
      buffer,
      viewOffset.call(input),
      viewLength.call(input),
    );
  } catch {
    // Constructing a view on a detached buffer throws even for length zero.
    return null;
  }
}

/** Bind a trusted observer's supplied byte views, not the completeness of its observations. */
export function verifyFittingByteInputs(sealed, expectedDigest, ledger) {
  const errors = [];
  const supplied = readRecord(ledger, "$.ledger", errors);
  if (
    !supplied ||
    !exactFields(
      supplied,
      ["fittingStartedAt", "inputBytes"],
      "$.ledger",
      errors,
    )
  )
    return fail(errors);
  if (!exactUtc(supplied.fittingStartedAt)) {
    invalid(errors, "$.ledger.fittingStartedAt", "INVALID_TIMESTAMP");
    return fail(errors);
  }

  const seal = readFittingSeal(sealed, expectedDigest, errors);
  if (errors.length !== 0) return fail(errors);
  const payload = verifyFittingSeal(
    seal,
    expectedDigest,
    supplied.fittingStartedAt,
    errors,
  );
  if (!payload) return fail(errors);

  const source = supplied.inputBytes;
  if (isPlainArray(source) && source.length > MAX_BYTE_INPUTS) {
    invalid(errors, INPUT_BYTES, "BYTE_INPUT_COUNT_LIMIT");
    return fail(errors);
  }
  const inputs = plainArray(source);
  if (inputs === null) {
    invalid(errors, INPUT_BYTES, "INVALID_ARRAY");
    return fail(errors);
  }

  const views = [];
  let total = 0;
  for (const [i, input] of inputs.entries()) {
    const path = INPUT_BYTES + "[" + i + "]";
    const view = fixedByteView(input);
    if (view === null) {
      invalid(errors, path, "INVALID_BYTE_VIEW");
      return fail(errors);
    }
    const length = viewLength.call(view);
    if (length > MAX_VIEW_BYTES) {
      invalid(errors, path, "BYTE_VIEW_SIZE_LIMIT");
      return fail(errors);
    }
    total += length; // Each view is hashed, even where supplied ranges overlap.
    if (total > MAX_TOTAL_BYTES) {
      invalid(errors, path, "BYTE_INPUT_TOTAL_LIMIT");
      return fail(errors);
    }
    views.push(view);
  }

  const used = digestList(
    views.map((view) => createHash("sha256").update(view).digest("hex")),
    INPUT_BYTES,
    errors,
  );
  if (errors.length !== 0) return fail(errors);
  matchFittingDigests(payload, used, INPUT_BYTES, errors);
  return errors.length === 0
    ? {
        ok: true,
        result: "supplied-bytes-match-declared-plan",
        ...REVIEW_REQUIRED,
      }
    : fail(errors);
}
