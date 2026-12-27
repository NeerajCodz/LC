import { createHash } from "node:crypto";
import { lstatSync, readFileSync } from "node:fs";
import { basename, dirname, isAbsolute, relative, resolve, sep } from "node:path";
import { pathToFileURL } from "node:url";
import { parseArgs } from "node:util";

const projects = new Set(["desktop", "mobile"]);
const statKeys = ["expected", "unexpected", "skipped", "flaky"];
const expectedStatuses = new Set(["passed", "failed", "skipped"]);
const attemptStatuses = new Set([...expectedStatuses, "timedOut", "interrupted"]);

function requireEvidence(condition, message) {
  if (!condition) throw new Error(message);
}

function readJson(path, label) {
  let bytes;
  try {
    if (lstatSync(path).isFile()) bytes = readFileSync(path);
  } catch {
    // Do not propagate Node errors containing the private input path.
  }
  requireEvidence(bytes, `${label}: missing or unreadable JSON file`);
  let value;
  try {
    value = JSON.parse(bytes.toString("utf8"));
  } catch {
    throw new Error(`${label}: invalid JSON`);
  }
  return { value, sha256: createHash("sha256").update(bytes).digest("hex") };
}

function safeRelativePath(path) {
  return path.split("/").every((part) =>
    /^[a-z0-9._-]+$/i.test(part) && part !== "." && part !== "..",
  );
}

function listedCase(row, index) {
  requireEvidence(
    typeof row?.id === "string" && /^[a-z0-9_-]+$/i.test(row.id) &&
      typeof row.file === "string" && safeRelativePath(row.file) &&
      !row.file.includes("inspection") &&
      typeof row.title === "string" && row.title.trim().length > 0 &&
      projects.has(row.project),
    `listing row ${index + 1}: invalid production case`,
  );
  return { id: row.id, file: row.file, title: row.title, project: row.project };
}

function namedReport(pointer, directory, project, label) {
  requireEvidence(typeof pointer === "string", `${label}: missing named report`);
  const name = basename(pointer);
  requireEvidence(
    /^(desktop|mobile)-[0-9]{3,}\.json$/.test(name) &&
      name.startsWith(`${project}-`) &&
      (pointer === name || (isAbsolute(pointer) && relative(directory, pointer) === name)),
    `${label}: named report must be a matching project file beside the summary`,
  );
  return name;
}

function isolatedSpec(suites, name) {
  const pending = [suites];
  let spec;
  while (pending.length) {
    const group = pending.pop();
    requireEvidence(Array.isArray(group), `${name}: invalid report suites`);
    for (const suite of group) {
      requireEvidence(suite && typeof suite === "object", `${name}: invalid report suite`);
      if (suite.specs !== undefined) {
        requireEvidence(Array.isArray(suite.specs), `${name}: invalid report specs`);
        for (const entry of suite.specs) {
          requireEvidence(
            !spec && Array.isArray(entry?.tests) && entry.tests.length === 1,
            `${name}: expected exactly one reported case`,
          );
          spec = entry;
        }
      }
      if (suite.suites !== undefined) pending.push(suite.suites);
    }
  }
  requireEvidence(spec, `${name}: expected exactly one reported case`);
  return spec;
}

function reportedOutcome(attempts, expectedStatus) {
  let expected = false;
  let unexpected = false;
  let skipped = false;
  for (const { status } of attempts) {
    if (status === "interrupted") continue;
    if (status === "skipped") skipped ||= expectedStatus === "skipped";
    else if (status === expectedStatus) expected = true;
    else unexpected = true;
  }
  if (!expected && !unexpected) return "skipped";
  if (!unexpected) return "expected";
  return expected || skipped ? "flaky" : "unexpected";
}

function traceReference(path, directory, caseDirectory) {
  if (typeof path !== "string") return null;
  const local = isAbsolute(path) ? relative(directory, path) : path;
  const portable = local.split(sep).join("/");
  return portable.startsWith(`${caseDirectory}/`) && safeRelativePath(portable)
    ? portable
    : null;
}

function attemptMetadata(results, directory, name) {
  requireEvidence(Array.isArray(results), `${name}: invalid attempts`);
  const caseDirectory = name.slice(0, -".json".length);
  return results.map((result, index) => {
    requireEvidence(
      result?.retry === index && attemptStatuses.has(result.status) &&
        Number.isInteger(result.workerIndex) && result.workerIndex >= -1 &&
        Array.isArray(result.attachments),
      `${name}: invalid attempt`,
    );
    const traces = [];
    for (const attachment of result.attachments) {
      if (attachment?.name === "trace" && attachment.contentType === "application/zip") {
        traces.push({ path: traceReference(attachment.path, directory, caseDirectory) });
      }
    }
    return { retry: result.retry, status: result.status, workerIndex: result.workerIndex, traces };
  });
}

function initialResult(testCase, exit, directory, name) {
  const { value: report, sha256 } = readJson(resolve(directory, name), name);
  const spec = isolatedSpec(report?.suites, name);
  const test = spec.tests[0];
  requireEvidence(
    spec.id === testCase.id && spec.file === testCase.file &&
      spec.title === testCase.title && test?.projectName === testCase.project,
    `${name}: report identity does not match the listed case`,
  );
  requireEvidence(
    expectedStatuses.has(test.expectedStatus) && Array.isArray(report.errors) &&
      typeof report.config?.failOnFlakyTests === "boolean",
    `${name}: invalid report outcome metadata`,
  );
  const attempts = attemptMetadata(test.results, directory, name);
  const status = reportedOutcome(attempts, test.expectedStatus);
  const stats = Object.fromEntries(statKeys.map((key) => [key, report.stats?.[key]]));
  requireEvidence(
    test.status === status && statKeys.every((key) => stats[key] === Number(key === status)),
    `${name}: report stats disagree with the isolated test outcome`,
  );

  const reportErrors = report.errors.length;
  const errorExit = status === "unexpected" || reportErrors > 0 ||
    (status === "flaky" && report.config.failOnFlakyTests);
  // The CLI returns 130 on interruption. spawnSync returns null on a signal;
  // either can follow a written report, but neither establishes completion.
  const aborted = exit === 130 || exit === null;
  requireEvidence(aborted || exit === Number(errorExit), `${name}: exit does not match report outcome`);
  requireEvidence(
    aborted || exit === 1 || !attempts.some(({ status }) => status === "interrupted"),
    `${name}: a successful exit cannot include an interrupted attempt`,
  );
  const finished = attempts.some(({ status, workerIndex }) =>
    status !== "interrupted" &&
    (workerIndex >= 0 || (status === "skipped" && test.expectedStatus === "skipped")),
  );
  const disposition = aborted || !finished ? "not-run" :
    status === "skipped" ? "skip" :
    status === "flaky" ? "flaky" :
    errorExit ? "fail" : "pass";
  return {
    disposition,
    initial: { exit, report: name, sha256, stats, reportErrors, expectedStatus: test.expectedStatus, attempts },
  };
}

export function reconcile(listingPath, summaryPath) {
  const listing = readJson(listingPath, "listing");
  const summary = readJson(summaryPath, "summary");
  requireEvidence(Array.isArray(listing.value) && listing.value.length > 0, "listing: expected a nonempty case array");
  requireEvidence(Array.isArray(summary.value), "summary: expected a result array");
  const cases = new Map();
  const counts = {};
  for (const [index, row] of listing.value.entries()) {
    const testCase = listedCase(row, index);
    requireEvidence(!cases.has(testCase.id), `listing row ${index + 1}: duplicate case ID`);
    cases.set(testCase.id, { ...testCase, disposition: "not-run", initial: null });
    (counts[testCase.project] ??= { listed: 0, pass: 0, fail: 0, skip: 0, flaky: 0, "not-run": 0 }).listed++;
  }

  const directory = dirname(resolve(summaryPath));
  const names = new Set();
  for (const [index, row] of summary.value.entries()) {
    const label = `summary row ${index + 1}`;
    const testCase = cases.get(row?.id);
    requireEvidence(testCase, `${label}: foreign case ID`);
    requireEvidence(!testCase.initial, `${label}: duplicate initial result`);
    requireEvidence(
      row.file === testCase.file && row.title === testCase.title && row.project === testCase.project,
      `${label}: summary identity does not match the listed case`,
    );
    const name = namedReport(row.report, directory, testCase.project, label);
    requireEvidence(!names.has(name), `${label}: duplicate report name`);
    names.add(name);
    Object.assign(testCase, initialResult(testCase, row.exit, directory, name));
  }

  for (const testCase of cases.values()) counts[testCase.project][testCase.disposition]++;
  let status = "complete";
  for (const count of Object.values(counts)) {
    count.status = count["not-run"] ? "not-complete" : "complete";
    if (count.status === "not-complete") status = "not-complete";
  }
  return {
    schemaVersion: 1,
    status,
    listingSha256: listing.sha256,
    summarySha256: summary.sha256,
    projects: counts,
    cases: [...cases.values()],
  };
}

function main(args) {
  let values;
  try {
    ({ values } = parseArgs({ args, options: { listing: { type: "string" }, summary: { type: "string" } } }));
  } catch {
    // The parser's diagnostics can contain raw command-line arguments.
  }
  if (!values?.listing || !values.summary) {
    console.error("Usage: node reconcile.mjs --listing <case-list.json> --summary <summary.json>");
    process.exitCode = 1;
    return;
  }
  try {
    const ledger = reconcile(values.listing, values.summary);
    process.stdout.write(`${JSON.stringify(ledger, null, 2)}\n`);
    process.exitCode = ledger.status === "not-complete" ? 2 : 0;
  } catch (error) {
    console.error(`PW-002: ${error.message}`);
    process.exitCode = 1;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main(process.argv.slice(2));
}
