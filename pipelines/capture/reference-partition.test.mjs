import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { test } from "node:test";

import {
  freezeReferencePartition,
  verifyFittingInputs,
} from "./reference-partition.mjs";

const version = "lc-capture-partition-preview/1";
const frozenAt = "2026-02-03T04:05:06.789Z";
const later = "2026-02-03T04:05:06.790Z";
const digest = (bytes) => createHash("sha256").update(bytes).digest("hex");
const synthetic = (tag) => digest("CAP-003 synthetic unit test: " + tag);

function reviewFor(row, tag) {
  return {
    state: "reviewed",
    receiptSha256: synthetic(tag + " review"),
    role: row.role,
    use:
      row.role === "development" ? "protected-fitting" : "protected-evaluation",
    contentSha256: row.contentSha256,
    rawSha256s: [...row.rawSha256s],
    captureRecordSha256: row.captureRecordSha256,
  };
}

function inputRow(id, role, stage, tag, rawTags, reviewed) {
  const row = {
    id,
    role,
    specimenId: "synthetic-specimen",
    taxonResolution: "unknown",
    stage,
    contentSha256: synthetic(tag + " content"),
    rawSha256s: rawTags.map(synthetic),
    captureRecordSha256: synthetic(tag + " capture record"),
    grade: "E2",
  };
  return {
    ...row,
    review: reviewed ? reviewFor(row, tag) : { state: "unknown" },
  };
}

function plan() {
  return {
    schemaVersion: version,
    partitionId: "synthetic-partition",
    frozenAt,
    entries: [
      inputRow("ref-2", "held-out", null, "held", ["held raw"], true),
      inputRow(
        "ref-x",
        "development",
        null,
        "withheld",
        ["withheld raw"],
        false,
      ),
      inputRow(
        "ref-10",
        "development",
        0.5,
        "dev",
        ["dev raw a", "dev raw b"],
        true,
      ),
    ],
  };
}

function accepted(input = plan()) {
  const result = freezeReferencePartition(input);
  assert.equal(result.ok, true, JSON.stringify(result.errors));
  return result;
}

function rejected(result, path, code) {
  assert.deepEqual(result, { ok: false, errors: [{ path, code }] });
}

function ledger(...inputContentSha256s) {
  return { fittingStartedAt: later, inputContentSha256s };
}

test("emits a known canonical UTF-8 seal and explicit candidate/omission sets", () => {
  const { canonicalJson, sealed } = accepted();
  const { payload, digest: sealDigest } = sealed;
  assert.equal(Buffer.byteLength(canonicalJson), 2460);
  // Independently computed with an explicitly ordered Python JSON payload.
  assert.equal(
    digest(canonicalJson),
    "2fa6f505bc9b4e7a5f23dc5dddcb7661b9fc0a179d1ff4b25ad4764a634bd600",
  );
  assert.equal(sealDigest, digest(canonicalJson));
  assert.deepEqual(JSON.parse(canonicalJson), payload);
  assert.deepEqual(
    payload.entries.map((row) => row.id),
    ["ref-10", "ref-2", "ref-x"],
  );
  assert.deepEqual(payload.entries[0].rawSha256s, [
    synthetic("dev raw b"),
    synthetic("dev raw a"),
  ]);
  assert.equal(payload.entries[0].taxonResolution, "unknown");
  assert.equal(payload.entries[1].stage, null);
  assert.deepEqual(payload.development, ["ref-10"]);
  assert.deepEqual(payload.heldOut, ["ref-2"]);
  assert.deepEqual(payload.withheld, [
    { id: "ref-x", reasons: ["permission-unknown"] },
  ]);
  assert.equal(payload.entries[0].specimenId, payload.entries[1].specimenId);
  assert.equal(payload.status, "ready-for-independent-review");
  assert.equal(payload.requiresIndependentReview, true);
  assert.equal(payload.releaseAllowed, false);
});

test("sorting preserves inputs and yields the same bytes despite arbitrary input order", () => {
  const input = plan();
  const expected = accepted(input);
  input.entries.reverse();
  input.entries[0].rawSha256s.reverse();
  input.entries[0].review.rawSha256s.reverse();
  const reordered = {
    entries: input.entries,
    frozenAt,
    partitionId: input.partitionId,
    schemaVersion: version,
  };
  const before = structuredClone(reordered);
  assert.deepEqual(accepted(reordered), expected);
  assert.deepEqual(reordered, before);
  input.entries[0].rawSha256s.pop();
  assert.equal(expected.sealed.payload.entries[0].rawSha256s.length, 2);
});

test("pins source, role, conditions, receipt and absence representation", () => {
  const baseline = accepted().sealed.digest;
  const edits = [
    (p) => {
      p.entries[2].contentSha256 = p.entries[2].review.contentSha256 =
        synthetic("changed content");
    },
    (p) => {
      p.entries[2].role = p.entries[2].review.role = "held-out";
      p.entries[2].review.use = "protected-evaluation";
    },
    (p) => {
      p.entries[2].stage = 0.75;
    },
    (p) => {
      p.entries[2].review.receiptSha256 = synthetic("changed reviewer receipt");
    },
    (p) => {
      p.entries[2].captureRecordSha256 =
        p.entries[2].review.captureRecordSha256 = synthetic(
          "changed capture conditions",
        );
    },
    (p) => {
      p.entries[1].review.state = "restricted";
    },
    (p) => {
      p.entries[2].rawSha256s.push(synthetic("additional original"));
      p.entries[2].review.rawSha256s.push(synthetic("additional original"));
    },
  ];
  for (const edit of edits) {
    const input = plan();
    edit(input);
    assert.notEqual(accepted(input).sealed.digest, baseline);
  }
});

test("unknown, restricted, denied and non-media rows are retained but never admitted", () => {
  const input = plan();
  // Adding an unrelated omission must not change candidate membership.
  const without = accepted(input).sealed.payload;
  input.entries.push(
    inputRow(
      "ref-e0",
      "held-out",
      null,
      "illustration",
      ["illustration raw"],
      true,
    ),
    inputRow(
      "ref-e1",
      "development",
      null,
      "description",
      ["description raw"],
      true,
    ),
    inputRow(
      "ref-r",
      "held-out",
      null,
      "restricted",
      ["restricted raw"],
      false,
    ),
    inputRow("ref-d", "development", null, "denied", ["denied raw"], false),
  );
  input.entries[3].grade = "E0";
  input.entries[4].grade = "E1";
  input.entries[5].review.state = "restricted";
  input.entries[6].review.state = "denied";
  const {
    sealed: { payload },
  } = accepted(input);
  assert.deepEqual(payload.development, without.development);
  assert.deepEqual(payload.heldOut, without.heldOut);
  assert.deepEqual(payload.withheld, [
    { id: "ref-d", reasons: ["permission-denied"] },
    { id: "ref-e0", reasons: ["insufficient-media-grade"] },
    { id: "ref-e1", reasons: ["insufficient-media-grade"] },
    { id: "ref-r", reasons: ["permission-restricted"] },
    { id: "ref-x", reasons: ["permission-unknown"] },
  ]);
  assert.equal(payload.entries.length, 7);
});

test("null provenance stays visible and blocks admission even alongside a declared review", () => {
  const input = plan();
  Object.assign(input.entries[0], {
    contentSha256: null,
    rawSha256s: null,
    captureRecordSha256: null,
    specimenId: null,
  });
  const {
    sealed: { payload },
  } = accepted(input);
  assert.deepEqual(payload.heldOut, []);
  assert.deepEqual(payload.withheld[0], {
    id: "ref-2",
    reasons: [
      "missing-content-digest",
      "missing-raw-lineage",
      "missing-capture-record",
    ],
  });
  assert.equal(payload.entries[1].specimenId, null);
  assert.equal(payload.entries[1].rawSha256s, null);
  assert.equal(payload.status, "not-ready");
});

test("two different derivatives can share one original within the same candidate role", () => {
  const input = plan();
  input.entries.push(
    inputRow("ref-3", "development", 1, "dev sibling", ["dev raw a"], true),
  );
  assert.deepEqual(accepted(input).sealed.payload.development, [
    "ref-10",
    "ref-3",
  ]);
});

test("an original can be its own sole source on one side", () => {
  const input = plan();
  const held = input.entries[0];
  held.rawSha256s = [held.contentSha256];
  held.review = reviewFor(held, "original-view");
  assert.deepEqual(accepted(input).sealed.payload.heldOut, ["ref-2"]);
});

test("duplicate IDs receive an error even when the second row is permission-withheld", () => {
  const input = plan();
  input.entries[1].id = input.entries[0].id;
  rejected(freezeReferencePartition(input), "$.entries[1].id", "DUPLICATE_ID");
});

test("duplicate bytes are rejected within a role and across roles, including withheld rows", () => {
  for (const index of [0, 2]) {
    const input = plan();
    input.entries[1].contentSha256 = input.entries[index].contentSha256;
    const duplicateIndex = index === 0 ? 1 : 2;
    rejected(
      freezeReferencePartition(input),
      "$.entries[" + duplicateIndex + "].contentSha256",
      "DUPLICATE_CONTENT",
    );
  }
  const input = plan();
  input.entries[2].contentSha256 = input.entries[2].review.contentSha256 =
    input.entries[0].contentSha256;
  rejected(
    freezeReferencePartition(input),
    "$.entries[2].contentSha256",
    "DUPLICATE_CONTENT",
  );
});

test("different derivative bytes cannot launder a shared original into the held-out side", () => {
  const input = plan();
  input.entries[0].rawSha256s.push(synthetic("dev raw a"));
  input.entries[0].review = reviewFor(input.entries[0], "held");
  rejected(freezeReferencePartition(input), "$.entries", "SHARED_ORIGINAL");
});

test("one side's original content used as the other side's ancestor is detected in either direction", () => {
  for (const [ancestorSide, derivativeSide] of [
    [0, 2],
    [2, 0],
  ]) {
    const input = plan();
    const original = input.entries[ancestorSide];
    original.rawSha256s = [original.contentSha256];
    original.review = reviewFor(original, "original");
    const derivative = input.entries[derivativeSide];
    derivative.rawSha256s.push(original.contentSha256);
    derivative.review = reviewFor(derivative, "review");
    rejected(freezeReferencePartition(input), "$.entries", "SHARED_ORIGINAL");
  }
});

for (const state of ["unknown", "restricted", "denied"]) {
  for (const [directSide, disguisedSide] of [
    [2, 0],
    [0, 2],
  ]) {
    test(
      state +
        " intermediate cannot hide shared ancestry in the " +
        plan().entries[disguisedSide].role +
        " role",
      () => {
        for (const requestedRole of ["development", "held-out"]) {
          const input = plan();
          const direct = input.entries[directSide];
          const disguised = input.entries[disguisedSide];
          const intermediate = input.entries[1];
          direct.rawSha256s = [direct.rawSha256s[0]];
          direct.review = reviewFor(direct, "direct ancestor");
          intermediate.role = requestedRole;
          intermediate.review.state = state;
          intermediate.rawSha256s = [...direct.rawSha256s];
          disguised.rawSha256s = [intermediate.contentSha256];
          disguised.review = reviewFor(disguised, "disguised");
          const result = freezeReferencePartition(input);
          assert.equal(
            result.ok,
            false,
            "A withheld intermediate cannot be an admitted original",
          );
          rejected(
            result,
            "$.entries[" + disguisedSide + "].rawSha256s",
            "NONTERMINAL_ORIGINAL",
          );
        }
      },
    );
  }
}

test("an admitted source row can also be a known intermediate, including within the same role", () => {
  const input = plan();
  const derived = inputRow(
    "ref-3",
    "development",
    0.25,
    "same-role descendant",
    ["dev content"],
    true,
  );
  input.entries.push(derived);
  const result = freezeReferencePartition(input);
  assert.equal(result.ok, false);
  rejected(result, "$.entries[3].rawSha256s", "NONTERMINAL_ORIGINAL");
});

test("reports each admitted row that reuses the same contradictory intermediate", () => {
  const input = plan();
  const intermediate = input.entries[1];
  intermediate.rawSha256s = [synthetic("dev raw a")];
  const held = input.entries[0];
  held.rawSha256s = [intermediate.contentSha256];
  held.review = reviewFor(held, "first descendant");
  input.entries.push(
    inputRow(
      "ref-3",
      "held-out",
      0.25,
      "second descendant",
      ["withheld content"],
      true,
    ),
  );
  const result = freezeReferencePartition(input);
  assert.equal(result.ok, false);
  assert.deepEqual(result.errors, [
    { path: "$.entries[0].rawSha256s", code: "NONTERMINAL_ORIGINAL" },
    { path: "$.entries[3].rawSha256s", code: "NONTERMINAL_ORIGINAL" },
  ]);
});

test("a claimed original cannot also cite other originals for its own bytes, even if withheld", () => {
  const input = plan();
  input.entries[1].rawSha256s.push(input.entries[1].contentSha256);
  const result = freezeReferencePartition(input);
  assert.equal(result.ok, false);
  rejected(result, "$.entries[1].rawSha256s", "CONTRADICTORY_SELF_LINEAGE");
});

test("duplicate content cannot switch a known intermediate to a terminal declaration", () => {
  const input = plan();
  const falseTerminal = inputRow(
    "ref-3",
    "held-out",
    null,
    "withheld",
    [],
    false,
  );
  falseTerminal.rawSha256s = [falseTerminal.contentSha256];
  input.entries.push(falseTerminal);
  rejected(
    freezeReferencePartition(input),
    "$.entries[3].contentSha256",
    "DUPLICATE_CONTENT",
  );
});

test("a singleton self-original can be shared within a role without attesting external source hashes", () => {
  const input = plan();
  const terminal = input.entries[2];
  terminal.rawSha256s = [terminal.contentSha256];
  terminal.review = reviewFor(terminal, "terminal declaration");
  const descendant = inputRow(
    "ref-3",
    "development",
    null,
    "terminal sibling",
    ["dev content", "unlisted raw"],
    true,
  );
  input.entries.push(descendant);
  const {
    sealed: { payload },
  } = accepted(input);
  assert.deepEqual(payload.development, ["ref-10", "ref-3"]);
  assert.deepEqual(payload.heldOut, ["ref-2"]);
  assert.deepEqual(
    payload.entries[2].rawSha256s,
    [terminal.contentSha256, synthetic("unlisted raw")].sort(),
  );
  assert.equal(payload.requiresIndependentReview, true);
  assert.equal(payload.releaseAllowed, false);
});

test("an old receipt with unflattened lineage fails even when its declared digest matches the pin", () => {
  const { sealed } = accepted();
  const [dev, held, intermediate] = sealed.payload.entries;
  intermediate.rawSha256s = [dev.rawSha256s[0]];
  held.rawSha256s = [intermediate.contentSha256];
  held.review.rawSha256s = [...held.rawSha256s];
  sealed.digest = digest(JSON.stringify(sealed.payload));
  const result = verifyFittingInputs(
    sealed,
    sealed.digest,
    ledger(dev.contentSha256),
  );
  assert.equal(result.ok, false);
  rejected(
    result,
    "$.sealed.payload.entries[1].rawSha256s",
    "NONTERMINAL_ORIGINAL",
  );
});

test("a role mismatch cannot imply a protected fitting grant", () => {
  const input = plan();
  input.entries[2].review.role = "held-out";
  rejected(
    freezeReferencePartition(input),
    "$.entries[2].review",
    "REVIEW_SCOPE_MISMATCH",
  );
});

test("a permission scope for protected evaluation does not authorize fitting", () => {
  const input = plan();
  input.entries[2].review.use = "protected-evaluation";
  rejected(
    freezeReferencePartition(input),
    "$.entries[2].review",
    "REVIEW_SCOPE_MISMATCH",
  );
});

for (const key of ["contentSha256", "captureRecordSha256", "rawSha256s"]) {
  test(
    "a review for different " + key + " cannot authorize this exact input",
    () => {
      const input = plan();
      input.entries[2].review[key] =
        key === "rawSha256s"
          ? [synthetic("unrelated original")]
          : synthetic("unrelated digest");
      rejected(
        freezeReferencePartition(input),
        "$.entries[2].review",
        "REVIEW_SOURCE_MISMATCH",
      );
    },
  );
}

for (const [description, edit, path, code] of [
  [
    "unsupported version",
    (p) => {
      p.schemaVersion = "lc-capture-partition-preview/2";
    },
    "$.schemaVersion",
    "UNKNOWN_VERSION",
  ],
  [
    "non-opaque partition ID",
    (p) => {
      p.partitionId = "https://container.invalid/private";
    },
    "$.partitionId",
    "INVALID_ID",
  ],
  [
    "invalid calendar date",
    (p) => {
      p.frozenAt = "2026-02-30T00:00:00.000Z";
    },
    "$.frozenAt",
    "INVALID_TIMESTAMP",
  ],
  [
    "noncanonical timestamp",
    (p) => {
      p.frozenAt = "2026-02-03T04:05:06+00:00";
    },
    "$.frozenAt",
    "INVALID_TIMESTAMP",
  ],
  [
    "missing explicit freeze",
    (p) => {
      delete p.frozenAt;
    },
    "$.frozenAt",
    "MISSING_FIELD",
  ],
  [
    "null list",
    (p) => {
      p.entries = null;
    },
    "$.entries",
    "INVALID_ARRAY",
  ],
  [
    "hole in list",
    (p) => {
      delete p.entries[1];
    },
    "$.entries",
    "INVALID_ARRAY",
  ],
  [
    "null row",
    (p) => {
      p.entries[0] = null;
    },
    "$.entries[0]",
    "INVALID_RECORD",
  ],
  [
    "placeholder row ID",
    (p) => {
      p.entries[0].id = "unknown";
    },
    "$.entries[0].id",
    "INVALID_ID",
  ],
  [
    "placeholder individual",
    (p) => {
      p.entries[0].specimenId = "n-a";
    },
    "$.entries[0].specimenId",
    "INVALID_ID",
  ],
  [
    "unsupported role",
    (p) => {
      p.entries[0].role = "inspiration";
    },
    "$.entries[0].role",
    "INVALID_ROLE",
  ],
  [
    "missing stage key",
    (p) => {
      delete p.entries[0].stage;
    },
    "$.entries[0].stage",
    "MISSING_FIELD",
  ],
  [
    "string stage",
    (p) => {
      p.entries[0].stage = "0.5";
    },
    "$.entries[0].stage",
    "INVALID_STAGE",
  ],
  [
    "nonfinite stage",
    (p) => {
      p.entries[0].stage = NaN;
    },
    "$.entries[0].stage",
    "INVALID_STAGE",
  ],
  [
    "out-of-range stage",
    (p) => {
      p.entries[0].stage = 1.01;
    },
    "$.entries[0].stage",
    "INVALID_STAGE",
  ],
  [
    "invalid resolution",
    (p) => {
      p.entries[0].taxonResolution = "confirmed-by-name";
    },
    "$.entries[0].taxonResolution",
    "INVALID_TAXON_RESOLUTION",
  ],
  [
    "invalid grade",
    (p) => {
      p.entries[0].grade = "E5";
    },
    "$.entries[0].grade",
    "INVALID_GRADE",
  ],
  [
    "uppercase digest",
    (p) => {
      p.entries[0].contentSha256 = p.entries[0].contentSha256.toUpperCase();
    },
    "$.entries[0].contentSha256",
    "INVALID_DIGEST",
  ],
  [
    "empty raw list",
    (p) => {
      p.entries[0].rawSha256s = [];
    },
    "$.entries[0].rawSha256s",
    "EMPTY_LIST",
  ],
  [
    "duplicated ancestor in one row",
    (p) => {
      p.entries[0].rawSha256s.push(p.entries[0].rawSha256s[0]);
    },
    "$.entries[0].rawSha256s[1]",
    "DUPLICATE_DIGEST",
  ],
  [
    "placeholder review digest",
    (p) => {
      p.entries[0].review.receiptSha256 = "0".repeat(64);
    },
    "$.entries[0].review.receiptSha256",
    "INVALID_DIGEST",
  ],
  [
    "missing review digest",
    (p) => {
      delete p.entries[0].review.receiptSha256;
    },
    "$.entries[0].review.receiptSha256",
    "MISSING_FIELD",
  ],
  [
    "fake permission alias",
    (p) => {
      p.entries[0].review = { state: "licensed" };
    },
    "$.entries[0].review.state",
    "INVALID_REVIEW_STATE",
  ],
  [
    "fake use assertion",
    (p) => {
      p.entries[0].review.use = "redistribution";
    },
    "$.entries[0].review.use",
    "INVALID_REVIEW_USE",
  ],
  [
    "null permission",
    (p) => {
      p.entries[0].review = null;
    },
    "$.entries[0].review",
    "INVALID_RECORD",
  ],
]) {
  test("fails closed on " + description, () => {
    const input = plan();
    edit(input);
    rejected(freezeReferencePartition(input), path, code);
  });
}

test("unexpected keys, rejected raw values and permission aliases never appear in diagnostics", () => {
  const secret = "synthetic-private-identifier-not-for-echo";
  const input = plan();
  input.entries[1].review[secret] = ["synthetic path"];
  input.entries[1][secret] = secret;
  // Malformed record paths are fixed/fixed-index only. Repeating yields identical errors.
  rejected(freezeReferencePartition(input), "$.entries[1]", "UNEXPECTED_FIELD");
  rejected(freezeReferencePartition(input), "$.entries[1]", "UNEXPECTED_FIELD");
  delete input.entries[1][secret];
  rejected(
    freezeReferencePartition(input),
    "$.entries[1].review",
    "UNEXPECTED_FIELD",
  );
  delete input.entries[1].review[secret];
  input.entries[0].contentSha256 = secret;
  rejected(
    freezeReferencePartition(input),
    "$.entries[0].contentSha256",
    "INVALID_DIGEST",
  );
});

test("accessor, proxy and exotic record shapes fail without running callbacks", () => {
  const input = plan();
  let callbacks = 0;
  const count = () => {
    callbacks += 1;
    return "unknown";
  };
  Object.defineProperty(input.entries[1].review, "state", {
    get: count,
    enumerable: true,
  });
  rejected(
    freezeReferencePartition(input),
    "$.entries[1].review",
    "INVALID_RECORD",
  );
  input.entries[1].review = new Proxy(
    { state: "unknown" },
    { ownKeys: count, get: count, getPrototypeOf: count },
  );
  rejected(
    freezeReferencePartition(input),
    "$.entries[1].review",
    "INVALID_RECORD",
  );
  input.entries[1].review = Object.create({ state: "unknown" });
  rejected(
    freezeReferencePartition(input),
    "$.entries[1].review",
    "INVALID_RECORD",
  );
  assert.equal(callbacks, 0);
});

test("only a unique declared development subset matches a separately pinned seal", () => {
  const input = plan();
  input.entries.push(
    inputRow(
      "ref-3",
      "development",
      null,
      "second dev",
      ["dev second raw"],
      true,
    ),
  );
  const { sealed } = accepted(input);
  // Real private callers pin independently before fitting, not from the supplied receipt.
  const expectedDigest = sealed.digest;
  const received = JSON.parse(JSON.stringify(sealed));
  assert.deepEqual(
    verifyFittingInputs(
      received,
      expectedDigest,
      ledger(synthetic("dev content")),
    ),
    {
      ok: true,
      result: "ledger-matches-declared-plan",
      requiresIndependentReview: true,
      releaseAllowed: false,
    },
  );
});

test("held-out, withheld, unknown, raw-only and duplicate fitting inputs are rejected", () => {
  const { sealed } = accepted();
  for (const [tag, code] of [
    ["held content", "HELD_OUT_INPUT"],
    ["withheld content", "WITHHELD_INPUT"],
    ["unlisted content", "UNKNOWN_INPUT"],
    ["dev raw a", "UNKNOWN_INPUT"],
  ]) {
    rejected(
      verifyFittingInputs(sealed, sealed.digest, ledger(synthetic(tag))),
      "$.ledger.inputContentSha256s[0]",
      code,
    );
  }
  const dev = synthetic("dev content");
  rejected(
    verifyFittingInputs(sealed, sealed.digest, ledger(dev, dev)),
    "$.ledger.inputContentSha256s[1]",
    "DUPLICATE_DIGEST",
  );
  rejected(
    verifyFittingInputs(sealed, sealed.digest, ledger()),
    "$.ledger.inputContentSha256s",
    "EMPTY_LIST",
  );
});

test("a not-ready receipt cannot be used for fitting even with a valid development row", () => {
  const input = plan();
  input.entries.shift();
  const { sealed } = accepted(input);
  assert.equal(sealed.payload.status, "not-ready");
  rejected(
    verifyFittingInputs(
      sealed,
      sealed.digest,
      ledger(synthetic("dev content")),
    ),
    "$.sealed.payload",
    "PARTITION_NOT_READY",
  );
  assert.equal(
    accepted({ ...plan(), entries: [] }).sealed.payload.status,
    "not-ready",
  );
});

test("fitting must begin strictly after a valid freeze; missing dates and extra fields do not count", () => {
  const { sealed } = accepted();
  const input = ledger(synthetic("dev content"));
  for (const time of [frozenAt, "2026-02-03T04:05:06.788Z"]) {
    rejected(
      verifyFittingInputs(sealed, sealed.digest, {
        ...input,
        fittingStartedAt: time,
      }),
      "$.ledger.fittingStartedAt",
      "FITTING_NOT_AFTER_FREEZE",
    );
  }
  rejected(
    verifyFittingInputs(sealed, sealed.digest, {
      ...input,
      fittingStartedAt: "now",
    }),
    "$.ledger.fittingStartedAt",
    "INVALID_TIMESTAMP",
  );
  rejected(
    verifyFittingInputs(sealed, sealed.digest, {
      inputContentSha256s: input.inputContentSha256s,
    }),
    "$.ledger.fittingStartedAt",
    "MISSING_FIELD",
  );
  rejected(
    verifyFittingInputs(sealed, sealed.digest, {
      ...input,
      untrustedPath: "synthetic path",
    }),
    "$.ledger",
    "UNEXPECTED_FIELD",
  );
  const damaged = structuredClone(sealed);
  delete damaged.payload.frozenAt;
  rejected(
    verifyFittingInputs(damaged, sealed.digest, input),
    "$.sealed.payload.frozenAt",
    "MISSING_FIELD",
  );
});

test("rejects a bad external pin and detects an edited payload even with a fresh embedded digest", () => {
  const { sealed } = accepted();
  const input = ledger(synthetic("dev content"));
  rejected(
    verifyFittingInputs(sealed, undefined, input),
    "$.expectedDigest",
    "INVALID_DIGEST",
  );
  rejected(
    verifyFittingInputs(sealed, synthetic("wrong pin"), input),
    "$.expectedDigest",
    "PIN_MISMATCH",
  );
  const edited = structuredClone(sealed);
  edited.payload.entries[0].stage = 0.75;
  rejected(
    verifyFittingInputs(edited, sealed.digest, input),
    "$.sealed.digest",
    "DIGEST_MISMATCH",
  );
  edited.digest = digest(JSON.stringify(edited.payload));
  rejected(
    verifyFittingInputs(edited, sealed.digest, input),
    "$.expectedDigest",
    "PIN_MISMATCH",
  );
});

test("independently reconstructs membership, order, review-required and release-disabled fields", () => {
  const { sealed } = accepted();
  const input = ledger(synthetic("dev content"));
  for (const edit of [
    (p) => {
      p.development.push("ref-2");
    },
    (p) => {
      p.withheld = [];
    },
    (p) => {
      p.releaseAllowed = true;
    },
    (p) => {
      p.requiresIndependentReview = false;
    },
    (p) => {
      p.entries.reverse();
    },
    (p) => {
      p.entries[0].rawSha256s.reverse();
    },
  ]) {
    const damaged = structuredClone(sealed);
    edit(damaged.payload);
    damaged.digest = digest(JSON.stringify(damaged.payload));
    rejected(
      verifyFittingInputs(damaged, damaged.digest, input),
      "$.sealed.payload",
      "NONCANONICAL_RECEIPT",
    );
  }
});
