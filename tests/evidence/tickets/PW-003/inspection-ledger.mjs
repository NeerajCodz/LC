import { createHash } from "node:crypto";
import { lstatSync, readFileSync } from "node:fs";
import { dirname, isAbsolute, relative, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { parseArgs } from "node:util";

const revision = "6c3604f3b660f96d1cb708fa9261b44c0e8a78d5";
const projects = ["desktop", "mobile"];
const focusFile = "five-new-inspection.spec.ts";
const readinessFile = "inspection-readiness.spec.ts";
const readinessTitle =
  "inspection readiness follows real draws when species and detail are revisited";
const inspectionFiles = new Set([
  "cymes-and-spikes-inspection.spec.ts",
  "five-floral-forms-inspection.spec.ts",
  focusFile,
  "floral-forms-inspection.spec.ts",
  "garden-overview-inspection.spec.ts",
  "gloriosa-inspection.spec.ts",
  readinessFile,
  "next-ten-inspection.spec.ts",
  "specimen-inspection.spec.ts",
  "ten-specimen-inspection.spec.ts",
  "torenia-color-inspection.spec.ts",
]);
const focusCases = new Map(
  ["bat-flower", "jade-vine", "kangaroo-paw", "nigella", "borage"].flatMap(
    (species) =>
      ["specimen", "overview"].map((detail) => [
        `${species}: ${detail} seven-view anatomy review`,
        { species, detail },
      ]),
  ),
);
const namedViews = [
  "Front · full",
  "Side · full",
  "45° · full",
  "Macro · full",
  "Front · bud",
  "Front · half",
  "Side · bud",
];
const statKeys = ["expected", "unexpected", "skipped", "flaky"];
const expectedStatuses = new Set(["passed", "failed", "skipped"]);
const attemptStatuses = new Set([
  ...expectedStatuses,
  "timedOut",
  "interrupted",
]);
const pngSignature = Buffer.from("89504e470d0a1a0a", "hex");

function requireEvidence(condition, message) {
  if (!condition) throw new Error(message);
}

function digest(bytes, algorithm = "sha256") {
  return createHash(algorithm).update(bytes).digest("hex");
}

function readJson(path, label) {
  let bytes;
  try {
    if (lstatSync(path).isFile()) bytes = readFileSync(path);
  } catch {
    // Filesystem errors can contain private paths.
  }
  requireEvidence(bytes, `${label}: missing or unreadable JSON file`);
  let value;
  try {
    value = JSON.parse(bytes.toString("utf8"));
  } catch {
    throw new Error(`${label}: invalid JSON`);
  }
  return { value, sha256: digest(bytes) };
}

function validateContext(context, hasSummary) {
  requireEvidence(
    context?.revision === revision,
    "context: frozen baseline revision is required",
  );
  requireEvidence(
    Array.isArray(context.projects) &&
      context.projects.length > 0 &&
      new Set(context.projects).size === context.projects.length &&
      context.projects.every((project) => projects.includes(project)),
    "context: declare the selected desktop and/or mobile projects",
  );
  const unfiltered = (stage) =>
    stage?.DEV_INSPECTION === "1" &&
    stage.SPECIMENS_TO_INSPECT === null &&
    stage.grep === null;
  requireEvidence(
    unfiltered(context.listing),
    "context: attest listing with DEV_INSPECTION=1 and no species or grep filter",
  );
  requireEvidence(
    hasSummary
      ? unfiltered(context.run) && context.run.server === "development"
      : context.run === null,
    "context: attest an unfiltered DEV_INSPECTION=1 development-server run when supplying a summary; otherwise use run: null",
  );
}

// All frozen inspection declarations are top-level tests under tests/browser.
// Pinned Playwright's ID seed separates the file and case titles with U+001E.
function playwrightId(file, title, project) {
  const seed = `[project=${project}]${file}\x1e${title}`;
  return `${digest(file, "sha1").slice(0, 20)}-${digest(seed, "sha1").slice(0, 20)}`;
}

function caseKey({ project, file, title }) {
  return `${project}\0${file}\0${title}`;
}

function listCases(rows, selectedProjects) {
  requireEvidence(
    Array.isArray(rows),
    "listing: expected the isolated runner case array",
  );
  const cases = new Map();
  const inventories = new Map(
    selectedProjects.map((project) => [project, new Map()]),
  );
  for (const [index, row] of rows.entries()) {
    const label = `listing row ${index + 1}`;
    requireEvidence(
      inventories.has(row?.project) &&
        inspectionFiles.has(row.file) &&
        typeof row.title === "string" &&
        row.title.trim() === row.title &&
        row.title.length > 0 &&
        !/[\u0000-\u001f\u007f]/.test(row.title),
      `${label}: invalid development inspection case`,
    );
    // Project-local listings use their own ID; merged specs can keep the
    // desktop ID even after the runner filters the listing to mobile.
    requireEvidence(
      row.id === playwrightId(row.file, row.title, row.project) ||
        (row.project === "mobile" &&
          row.id === playwrightId(row.file, row.title, "desktop")),
      `${label}: invalid inspection listing ID`,
    );
    requireEvidence(
      row.file !== focusFile || focusCases.has(row.title),
      `${label}: unknown five-new case`,
    );
    requireEvidence(
      row.file !== readinessFile || row.title === readinessTitle,
      `${label}: unknown readiness case`,
    );
    const key = caseKey(row);
    requireEvidence(!cases.has(key), `${label}: duplicate inspection case`);
    const { id, file, title, project } = row;
    const namedReport = `${project}-${String(index + 1).padStart(3, "0")}.json`;
    cases.set(key, { id, file, title, project, namedReport });
    const files = inventories.get(project);
    if (!files.has(file)) files.set(file, new Set());
    files.get(file).add(title);
  }
  for (const [project, files] of inventories) {
    requireEvidence(
      files.size === inspectionFiles.size &&
        files.get(focusFile).size === focusCases.size,
      `listing: incomplete ${project} inspection inventory`,
    );
  }
  if (inventories.size === 2) {
    const desktop = inventories.get("desktop");
    for (const [file, titles] of inventories.get("mobile")) {
      const other = desktop.get(file);
      requireEvidence(
        titles.size === other.size &&
          [...titles].every((title) => other.has(title)),
        "listing: project inventories disagree",
      );
    }
  }
  return cases;
}

function localPath(pointer, directory) {
  if (
    typeof pointer !== "string" ||
    pointer.split(/[\\/]/).some((part) => part === "." || part === "..")
  )
    return null;
  const local = isAbsolute(pointer) ? relative(directory, pointer) : pointer;
  const parts = local.split(/[\\/]/);
  return parts.every(
    (part) => /^[a-z\d_-][a-z\d._·-]*$/i.test(part) && !part.endsWith("."),
  )
    ? parts
    : null;
}

function localAttachment(pointer, directory, caseDirectory, extension) {
  const parts = localPath(pointer, directory);
  if (
    !parts ||
    parts.length < 3 ||
    parts[0] !== caseDirectory ||
    !parts.at(-1).endsWith(extension)
  )
    return null;
  let path = directory;
  try {
    for (const [index, part] of parts.entries()) {
      path = resolve(path, part);
      const stat = lstatSync(path);
      if (!(index === parts.length - 1 ? stat.isFile() : stat.isDirectory()))
        return null;
    }
    return readFileSync(path);
  } catch {
    return null;
  }
}

function attachmentBytes(attachment, directory, caseDirectory, extension) {
  if (attachment.path !== undefined) {
    return attachment.body === undefined
      ? localAttachment(attachment.path, directory, caseDirectory, extension)
      : null;
  }
  const { body } = attachment;
  return typeof body === "string" &&
    body.length % 4 === 0 &&
    /^[A-Za-z0-9+/]+={0,2}$/.test(body)
    ? Buffer.from(body, "base64")
    : null;
}

// Recognize a retained PNG container, without decompressing or auditing pixels.
function isPng(bytes) {
  if (
    !bytes ||
    bytes.length < 45 ||
    !bytes.subarray(0, 8).equals(pngSignature) ||
    bytes.readUInt32BE(8) !== 13 ||
    bytes.toString("ascii", 12, 16) !== "IHDR" ||
    bytes.readUInt32BE(16) === 0 ||
    bytes.readUInt32BE(20) === 0
  )
    return false;
  let hasImageData = false;
  for (let offset = 33; offset + 12 <= bytes.length;) {
    const length = bytes.readUInt32BE(offset);
    const end = offset + 12 + length;
    if (end > bytes.length) return false;
    const type = bytes.toString("ascii", offset + 4, offset + 8);
    if (type === "IEND")
      return length === 0 && end === bytes.length && hasImageData;
    if (type === "IDAT" && length > 0) hasImageData = true;
    offset = end;
  }
  return false;
}

function jsonObject(bytes) {
  if (!bytes) return false;
  try {
    const value = JSON.parse(bytes.toString("utf8"));
    return value !== null && typeof value === "object" && !Array.isArray(value);
  } catch {
    return false;
  }
}

function emptyAttachments() {
  return {
    pngAttachments: 0,
    boardAttachments: 0,
    coverageAttachments: 0,
    readinessAttachments: 0,
    profileAttachments: 0,
  };
}

function isBoard(file, name, detail) {
  switch (file) {
    case focusFile:
      return name === `${detail}-seven-view`;
    case "cymes-and-spikes-inspection.spec.ts":
    case "five-floral-forms-inspection.spec.ts":
    case "gloriosa-inspection.spec.ts":
      return name === "specimen-seven-view" || name === "overview-seven-view";
    case "garden-overview-inspection.spec.ts":
      return name === "overview-seven-view";
    case "specimen-inspection.spec.ts":
      return name === "seven-view-inspection";
    case "floral-forms-inspection.spec.ts":
    case "next-ten-inspection.spec.ts":
    case "ten-specimen-inspection.spec.ts":
      return name === "seven-view";
    default:
      return false;
  }
}

function jsonCategory(file, name) {
  if (file === readinessFile && name === "inspection-draw-readiness")
    return "readinessAttachments";
  if (file === "cymes-and-spikes-inspection.spec.ts") {
    if (name === "inspection-native-profile") return "profileAttachments";
    if (name === "torenia-bud-seam-pixels") return "coverageAttachments";
  }
  if (
    file === "torenia-color-inspection.spec.ts" &&
    name === "torenia-upper-fan-color-measurements"
  )
    return "coverageAttachments";
  return null;
}

function retainedAttachments(attachments, testCase, directory, reportName) {
  const counts = emptyAttachments();
  const detail = focusCases.get(testCase.title)?.detail;
  const views = new Set();
  const caseDirectory = reportName.slice(0, -".json".length);
  for (const attachment of attachments) {
    if (typeof attachment?.name !== "string") continue;
    if (attachment.contentType === "image/png") {
      if (!isPng(attachmentBytes(attachment, directory, caseDirectory, ".png")))
        continue;
      counts.pngAttachments++;
      if (isBoard(testCase.file, attachment.name, detail))
        counts.boardAttachments++;
      if (testCase.file === focusFile) {
        const slot = namedViews.findIndex(
          (view, index) => attachment.name === `${detail}-${index + 1}-${view}`,
        );
        if (slot >= 0) views.add(namedViews[slot]);
      }
    } else if (attachment.contentType === "application/json") {
      const category = jsonCategory(testCase.file, attachment.name);
      if (
        category &&
        jsonObject(
          attachmentBytes(attachment, directory, caseDirectory, ".json"),
        )
      )
        counts[category]++;
    }
  }
  return {
    ...counts,
    ...(testCase.file === focusFile && {
      views: namedViews.filter((view) => views.has(view)),
    }),
  };
}

function isolatedSpec(suites, label) {
  const pending = [suites];
  let spec;
  while (pending.length) {
    const group = pending.pop();
    requireEvidence(Array.isArray(group), `${label}: invalid report suites`);
    for (const suite of group) {
      requireEvidence(
        suite && typeof suite === "object",
        `${label}: invalid report suite`,
      );
      if (suite.suites !== undefined) pending.push(suite.suites);
      if (suite.specs === undefined) continue;
      requireEvidence(
        Array.isArray(suite.specs),
        `${label}: invalid report specs`,
      );
      for (const entry of suite.specs) {
        requireEvidence(
          !spec && Array.isArray(entry?.tests) && entry.tests.length === 1,
          `${label}: expected one reported test`,
        );
        spec = entry;
      }
    }
  }
  requireEvidence(spec, `${label}: expected one reported test`);
  return spec;
}

function reportOutcome(attempts, expectedStatus) {
  const finished = attempts.filter(
    ({ status }) => status !== "interrupted" && status !== "skipped",
  );
  if (!finished.length) return "skipped";
  if (finished.every(({ status }) => status === expectedStatus))
    return "expected";
  if (
    finished.some(({ status }) => status === expectedStatus) ||
    (expectedStatus === "skipped" &&
      attempts.some(({ status }) => status === "skipped"))
  )
    return "flaky";
  return "unexpected";
}

function readResult(row, directory, testCase) {
  const name = testCase.namedReport;
  const pointer = localPath(row.report, directory);
  requireEvidence(
    pointer?.length === 1 && pointer[0] === name,
    `${name}: report must be the matching file beside the summary`,
  );
  const { value: report, sha256 } = readJson(resolve(directory, name), name);
  const spec = isolatedSpec(report?.suites, name);
  const test = spec.tests[0];
  requireEvidence(
    spec.file === testCase.file &&
      spec.title === testCase.title &&
      test?.projectName === testCase.project &&
      test.projectId === testCase.project &&
      spec.id === playwrightId(testCase.file, testCase.title, testCase.project),
    `${name}: report identity does not match the listed case`,
  );
  requireEvidence(
    Array.isArray(test.results) &&
      Array.isArray(report.errors) &&
      expectedStatuses.has(test.expectedStatus) &&
      typeof report.config?.failOnFlakyTests === "boolean",
    `${name}: invalid report outcome metadata`,
  );
  const attempts = test.results.map((attempt, retry) => {
    requireEvidence(
      attempt?.retry === retry &&
        attemptStatuses.has(attempt.status) &&
        Number.isInteger(attempt.workerIndex) &&
        attempt.workerIndex >= -1 &&
        Array.isArray(attempt.attachments),
      `${name}: invalid attempt`,
    );
    return { retry, status: attempt.status, workerIndex: attempt.workerIndex };
  });
  const outcome = reportOutcome(attempts, test.expectedStatus);
  requireEvidence(
    test.status === outcome &&
      statKeys.every((key) => report.stats?.[key] === Number(key === outcome)),
    `${name}: report stats disagree with the isolated outcome`,
  );
  const errorExit =
    outcome === "unexpected" ||
    report.errors.length > 0 ||
    (outcome === "flaky" && report.config.failOnFlakyTests);
  const aborted = row.exit === null || row.exit === 130;
  requireEvidence(
    aborted || row.exit === Number(errorExit),
    `${name}: exit does not match the report outcome`,
  );
  requireEvidence(
    aborted ||
      row.exit !== 0 ||
      !attempts.some(({ status }) => status === "interrupted"),
    `${name}: interrupted attempt with successful exit`,
  );
  const finished = attempts.some(
    ({ status, workerIndex }) => status !== "interrupted" && workerIndex >= 0,
  );
  const disposition = aborted
    ? "not-run"
    : outcome === "skipped" && test.expectedStatus === "skipped"
      ? "skip"
      : !finished
        ? "not-run"
        : outcome === "skipped"
          ? "skip"
          : outcome === "flaky"
            ? "flaky"
            : errorExit || test.expectedStatus !== "passed"
              ? "fail"
              : "pass";
  for (const [index, attempt] of attempts.entries()) {
    attempt.attachments = retainedAttachments(
      test.results[index].attachments,
      testCase,
      directory,
      name,
    );
  }
  return {
    disposition,
    report: {
      name,
      sha256,
      exit: row.exit,
      outcome,
      errors: report.errors.length,
      expectedStatus: test.expectedStatus,
      attempts,
    },
  };
}

function addAttachments(target, source) {
  for (const key of Object.keys(target)) target[key] += source[key];
}

function summarizeCase({ id, file, title, project }, result) {
  const { disposition = "not-run", report = null } = result ?? {};
  const attempts = report?.attempts ?? [];
  const counts = emptyAttachments();
  for (const attempt of attempts) addAttachments(counts, attempt.attachments);
  const capture = {
    status: counts.pngAttachments
      ? "retained"
      : disposition === "not-run"
        ? "not-run"
        : disposition === "skip"
          ? "skipped"
          : "no-pixels",
    ...counts,
  };
  const focus = file === focusFile ? focusCases.get(title) : null;
  return {
    id,
    file,
    title,
    project,
    disposition,
    report,
    capture,
    ...(focus && {
      sevenView: {
        ...focus,
        retainedViews: namedViews.filter((view) =>
          attempts.some(({ attachments }) => attachments.views.includes(view)),
        ),
        completeAttachmentSet: attempts.some(
          ({ attachments }) =>
            attachments.views.length === namedViews.length &&
            attachments.boardAttachments > 0,
        ),
      },
    }),
  };
}

/** Reconcile only explicit local snapshots; operator context is not inferred from the report. */
export function inspectionLedger({ listingPath, contextPath, summaryPath }) {
  const context = readJson(contextPath, "context");
  validateContext(context.value, summaryPath !== undefined);
  const listing = readJson(listingPath, "listing");
  const listedCases = listCases(listing.value, context.value.projects);
  const results = new Map();
  const summary =
    summaryPath === undefined ? null : readJson(summaryPath, "summary");
  if (summary) {
    requireEvidence(
      Array.isArray(summary.value),
      "summary: expected the isolated runner result array",
    );
    const directory = dirname(resolve(summaryPath));
    for (const [index, row] of summary.value.entries()) {
      const label = `summary row ${index + 1}`;
      requireEvidence(
        typeof row?.title === "string" &&
          typeof row.file === "string" &&
          projects.includes(row.project),
        `${label}: invalid identity`,
      );
      const key = caseKey(row);
      const testCase = listedCases.get(key);
      requireEvidence(
        testCase && testCase.id === row.id,
        `${label}: identity does not match the listing`,
      );
      requireEvidence(!results.has(key), `${label}: duplicate result`);
      results.set(key, readResult(row, directory, testCase));
    }
  }
  const cases = [...listedCases].map(([key, testCase]) =>
    summarizeCase(testCase, results.get(key)),
  );
  const projectCounts = Object.fromEntries(
    context.value.projects.map((project) => [
      project,
      {
        listed: 0,
        pass: 0,
        fail: 0,
        skip: 0,
        flaky: 0,
        "not-run": 0,
        readiness: "not-run",
        captureCases: { retained: 0, "no-pixels": 0, skipped: 0, "not-run": 0 },
        attachments: emptyAttachments(),
      },
    ]),
  );
  for (const testCase of cases) {
    const count = projectCounts[testCase.project];
    count.listed++;
    count[testCase.disposition]++;
    count.captureCases[testCase.capture.status]++;
    addAttachments(count.attachments, testCase.capture);
    if (testCase.file === readinessFile) count.readiness = testCase.disposition;
  }
  return {
    schemaVersion: 1,
    scope: "PW-003 development inspection",
    revision,
    status: cases.some(({ disposition }) => disposition === "not-run")
      ? "not-complete"
      : "complete",
    operatorContext: {
      listing: { DEV_INSPECTION: "1", SPECIMENS_TO_INSPECT: null, grep: null },
      run: summary
        ? {
            DEV_INSPECTION: "1",
            SPECIMENS_TO_INSPECT: null,
            grep: null,
            server: "development",
          }
        : null,
    },
    inputs: {
      contextSha256: context.sha256,
      listingSha256: listing.sha256,
      summarySha256: summary?.sha256 ?? null,
    },
    projects: projectCounts,
    sevenNamedViews: [...namedViews],
    captureBasis:
      "no-pixels means no retained PNG attachment, not an observation of blank rendering",
    section72: {
      pixelInspection: "not-performed",
      fidelityScorecard: "not-reviewed",
      namedViewsDoNotEstablish:
        "whole-plant framing, anatomical visibility or actual bloom percentages",
      additionalEvidenceNotEstablished: [
        "whole-plant back and overhead views",
        "flower underside and dedicated reproductive-organ macro",
        "upper and lower leaf surfaces and stem attachments",
        "25% and 75% bloom; the named half tile is not a verified staged series",
        "representative wind and interaction states",
        "all-tier contact sheets with identical camera, lighting, tone mapping and scale",
        "raw linear and display-converted render pairs with metadata",
      ],
    },
    cases,
  };
}

function main(args) {
  let values;
  try {
    ({ values } = parseArgs({
      args,
      options: {
        listing: { type: "string" },
        context: { type: "string" },
        summary: { type: "string" },
      },
    }));
  } catch {
    // Do not echo raw arguments in parser diagnostics.
  }
  if (!values?.listing || !values.context || values.summary === "") {
    console.error(
      "Usage: node inspection-ledger.mjs --listing <case-list.json> --context <operator-context.json> [--summary <summary.json>]",
    );
    process.exitCode = 1;
    return;
  }
  try {
    const ledger = inspectionLedger({
      listingPath: values.listing,
      contextPath: values.context,
      summaryPath: values.summary,
    });
    process.stdout.write(`${JSON.stringify(ledger, null, 2)}\n`);
    process.exitCode = ledger.status === "not-complete" ? 2 : 0;
  } catch (error) {
    console.error(`PW-003: ${error.message}`);
    process.exitCode = 1;
  }
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(resolve(process.argv[1])).href
) {
  main(process.argv.slice(2));
}
