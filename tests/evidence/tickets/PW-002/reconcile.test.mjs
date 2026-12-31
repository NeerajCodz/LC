import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, sep } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { reconcile } from "./reconcile.mjs";

function reporterId(file, title, project) {
  const hash = (value) =>
    createHash("sha1").update(value).digest("hex").slice(0, 20);
  return `${hash(file)}-${hash(`[project=${project}]${file}\x1e${title}`)}`;
}

function browserCase(name, project = "desktop", listedProject = project) {
  const file = "experience.spec.ts";
  const title = `experience: ${name}`;
  return { id: reporterId(file, title, listedProject), file, title, project };
}

function playwrightReport(
  testCase,
  outputDir,
  {
    status = "expected",
    expectedStatus = "passed",
    attempts = ["passed"],
    attachments = [],
    errors = [],
    failOnFlakyTests = false,
    workerIndex = 0,
  } = {},
) {
  return {
    config: {
      failOnFlakyTests,
      rootDir: "/private/source-root",
      projects: [
        {
          id: testCase.project,
          name: testCase.project,
          outputDir: outputDir.split(sep).join("/"),
        },
      ],
    },
    suites: [
      {
        title: testCase.file,
        file: testCase.file,
        line: 0,
        column: 0,
        specs: [
          {
            id: reporterId(testCase.file, testCase.title, testCase.project),
            title: testCase.title,
            file: testCase.file,
            tests: [
              {
                projectId: testCase.project,
                projectName: testCase.project,
                status,
                expectedStatus,
                results: attempts.map((outcome, retry) => ({
                  status: outcome,
                  retry,
                  workerIndex,
                  attachments: retry === 0 ? attachments : [],
                  stderr: [{ text: "private-standard-error" }],
                })),
              },
            ],
          },
        ],
      },
    ],
    stats: { expected: 0, unexpected: 0, flaky: 0, skipped: 0, [status]: 1 },
    errors,
  };
}

function fixture(t, listing) {
  const dir = mkdtempSync(join(tmpdir(), "pw002-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const listingPath = write("listing.json", listing);
  function write(name, data) {
    const location = join(dir, name);
    writeFileSync(location, JSON.stringify(data));
    return location;
  }
  function report(testCase, label, options) {
    return playwrightReport(testCase, join(dir, label), options);
  }
  function record(testCase, number, options, exit = 0) {
    const label = `${testCase.project}-${String(number).padStart(3, "0")}`;
    const location = write(`${label}.json`, report(testCase, label, options));
    return { ...testCase, report: location, exit };
  }
  return {
    dir,
    listingPath,
    write,
    report,
    record,
    ledger: (rows) => reconcile(listingPath, write("summary.json", rows)),
  };
}

test("partial CLI ledger joins listed identities, ignores reports absent from the summary and exposes only trace references", (t) => {
  const first = browserCase("first");
  const second = browserCase("second");
  const mobile = browserCase("mobile", "mobile");
  const f = fixture(t, [first, second, mobile]);
  f.record(first, 1); // A report can be written before the runner updates summary.json.
  const secondResult = f.record(
    second,
    2,
    {
      status: "unexpected",
      attempts: ["failed"],
      attachments: [
        {
          name: "trace",
          contentType: "application/zip",
          path: join(f.dir, "desktop-002", "case", "trace.zip"),
        },
        {
          name: "trace",
          contentType: "application/zip",
          path: join(f.dir, "private-trace.zip"),
        },
        {
          name: "screenshot",
          contentType: "image/png",
          path: join(f.dir, "private-screenshot.png"),
          body: "private-image-bytes",
        },
      ],
    },
    1,
  );
  const before = readFileSync(secondResult.report, "utf8");
  const summaryPath = f.write("summary.json", [secondResult]);
  const cli = fileURLToPath(new URL("./reconcile.mjs", import.meta.url));
  const result = spawnSync(
    process.execPath,
    [cli, "--listing", f.listingPath, "--summary", summaryPath],
    { encoding: "utf8" },
  );
  assert.equal(result.status, 2, result.stderr);
  const ledger = JSON.parse(result.stdout);
  assert.equal(ledger.status, "not-complete");
  assert.deepEqual(
    ledger.cases.map(({ id, disposition }) => [id, disposition]),
    [
      [first.id, "not-run"],
      [second.id, "fail"],
      [mobile.id, "not-run"],
    ],
  );
  assert.equal(ledger.cases[0].initial, null);
  assert.equal(ledger.cases[1].initial.report, "desktop-002.json");
  assert.deepEqual(ledger.cases[1].initial.attempts[0].traces, [
    { path: "desktop-002/case/trace.zip" },
    { path: null },
  ]);
  assert.equal(ledger.projects.desktop.fail, 1);
  assert.equal(ledger.projects.mobile["not-run"], 1);
  assert.doesNotMatch(result.stdout, /private-|rootDir|screenshot/);
  assert.ok(!result.stdout.includes(JSON.stringify(f.dir).slice(1, -1)));
  assert.equal(readFileSync(secondResult.report, "utf8"), before);
});

test("combined listing reconciles both project reports with the same merged listing ID", (t) => {
  const desktop = browserCase("shared");
  const mobile = browserCase("shared", "mobile", "desktop");
  const f = fixture(t, [desktop, mobile]);
  const ledger = f.ledger([
    f.record(mobile, 2, { status: "unexpected", attempts: ["failed"] }, 1),
    f.record(desktop, 1),
  ]);
  assert.equal(ledger.status, "complete");
  assert.deepEqual(
    ledger.cases.map(({ id, project, disposition, initial }) => [
      id,
      project,
      disposition,
      initial.report,
    ]),
    [
      [desktop.id, "desktop", "pass", "desktop-001.json"],
      [desktop.id, "mobile", "fail", "mobile-002.json"],
    ],
  );
  assert.equal(ledger.projects.desktop.pass, 1);
  assert.equal(ledger.projects.mobile.fail, 1);
});

test("a mobile-only ledger accepts a merged listing ID as well as a native mobile listing ID", (t) => {
  const merged = browserCase("shared", "mobile", "desktop");
  const native = browserCase("shared", "mobile");
  const f = fixture(t, [merged]);
  assert.equal(f.ledger([f.record(merged, 1)]).cases[0].disposition, "pass");
  f.write("listing.json", [native]);
  assert.equal(f.ledger([f.record(native, 1)]).cases[0].disposition, "pass");
});

test("complete accounting retains failures, skips and flaky attempts alongside passes", (t) => {
  const expectedFailure = browserCase("expected-failure");
  const failed = browserCase("failed");
  const skipped = browserCase("skipped", "mobile");
  const flaky = browserCase("flaky", "mobile");
  const f = fixture(t, [expectedFailure, failed, skipped, flaky]);
  const results = [
    f.record(
      flaky,
      2,
      {
        status: "flaky",
        attempts: ["failed", "passed"],
        failOnFlakyTests: true,
      },
      1,
    ),
    f.record(skipped, 1, {
      status: "skipped",
      expectedStatus: "skipped",
      attempts: ["skipped"],
      workerIndex: -1,
    }),
    f.record(failed, 2, { status: "unexpected", attempts: ["timedOut"] }, 1),
    f.record(expectedFailure, 1, {
      expectedStatus: "failed",
      attempts: ["failed"],
    }),
  ];
  const ledger = f.ledger(results);
  assert.equal(ledger.status, "complete");
  assert.deepEqual(
    ledger.cases.map(({ disposition }) => disposition),
    ["pass", "fail", "skip", "flaky"],
  );
  assert.deepEqual(
    ledger.cases[3].initial.attempts.map(({ retry, status }) => [
      retry,
      status,
    ]),
    [
      [0, "failed"],
      [1, "passed"],
    ],
  );
  assert.deepEqual(
    ledger.cases.map(({ initial }) => initial.exit),
    [0, 1, 0, 1],
  );
});

test("reported cases without a started or completed attempt remain not-run", (t) => {
  const blocked = browserCase("blocked");
  const interrupted = browserCase("interrupted");
  const f = fixture(t, [blocked, interrupted]);
  const ledger = f.ledger([
    f.record(
      blocked,
      1,
      {
        status: "skipped",
        attempts: [],
        errors: [{ message: "private-server-error" }],
      },
      1,
    ),
    f.record(
      interrupted,
      2,
      { status: "skipped", attempts: ["interrupted"] },
      130,
    ),
  ]);
  assert.equal(ledger.status, "not-complete");
  assert.deepEqual(
    ledger.cases.map(({ disposition }) => disposition),
    ["not-run", "not-run"],
  );
  assert.equal(ledger.cases[0].initial.reportErrors, 1);
  assert.equal(ledger.cases[1].initial.exit, 130);
});

test("rejects duplicate case tuples, foreign IDs and duplicate or unavailable report names", (t) => {
  const first = browserCase("first");
  const second = browserCase("second");
  const f = fixture(t, [first, second]);
  const firstResult = f.record(first, 1);
  const secondResult = f.record(second, 2);
  assert.throws(
    () => f.ledger([firstResult, firstResult]),
    /duplicate initial result/,
  );
  assert.throws(
    () => f.ledger([{ ...firstResult, id: "foreign" }]),
    /foreign case ID/,
  );
  assert.throws(
    () =>
      f.ledger([firstResult, { ...secondResult, report: firstResult.report }]),
    /duplicate report name/,
  );
  assert.throws(
    () => f.ledger([{ ...firstResult, report: undefined }]),
    /missing named report/,
  );
  assert.throws(
    () =>
      f.ledger([{ ...firstResult, report: join(f.dir, "desktop-003.json") }]),
    /missing or unreadable JSON file/,
  );
  assert.throws(
    () =>
      f.ledger([
        {
          ...firstResult,
          report: join(f.dir, "elsewhere", "desktop-001.json"),
        },
      ]),
    /beside the summary/,
  );
  f.write("listing.json", [first, first]);
  assert.throws(() => f.ledger([]), /duplicate case identity/);
  f.write("listing.json", [first, { ...first, id: second.id }]);
  assert.throws(() => f.ledger([]), /duplicate case identity/);
  f.write("listing.json", []);
  assert.throws(() => f.ledger([]), /nonempty case array/);
});

test("combined listing rejects crossed summary and isolated report identities", (t) => {
  const desktop = browserCase("shared");
  const mobile = browserCase("shared", "mobile", "desktop");
  const native = browserCase("shared", "mobile");
  const f = fixture(t, [desktop, mobile]);
  const result = f.record(mobile, 2);
  assert.throws(
    () => f.ledger([{ ...result, id: native.id }]),
    /foreign case ID/,
  );
  assert.throws(
    () => f.ledger([{ ...result, file: "other.spec.ts" }]),
    /summary identity/,
  );
  assert.throws(
    () => f.ledger([{ ...result, project: "desktop" }]),
    /matching project file/,
  );

  const report = f.report(mobile, "mobile-002");
  const {
    specs: [spec],
  } = report.suites[0];
  spec.id = desktop.id;
  f.write("mobile-002.json", report);
  assert.throws(() => f.ledger([result]), /report identity/);
  spec.id = native.id;
  spec.tests[0].projectId = "desktop";
  f.write("mobile-002.json", report);
  assert.throws(() => f.ledger([result]), /report identity/);

  const forged = { ...mobile, id: browserCase("other").id };
  f.write("listing.json", [desktop, forged]);
  assert.throws(() => f.ledger([f.record(forged, 2)]), /report identity/);

  const reversed = { ...desktop, id: native.id };
  f.write("listing.json", [reversed]);
  assert.throws(() => f.ledger([f.record(reversed, 1)]), /report identity/);
});

test("rejects a same-case diagnostic failure copied over the initial report", (t) => {
  const first = browserCase("first");
  const f = fixture(t, [first]);
  const failure = { status: "unexpected", attempts: ["failed"] };
  const result = f.record(first, 1, failure, 1);
  assert.equal(f.ledger([result]).cases[0].disposition, "fail");

  const diagnostic = playwrightReport(
    first,
    join(f.dir, "diagnostic", "desktop-001"),
    failure,
  );
  f.write("desktop-001.json", diagnostic);
  assert.throws(() => f.ledger([result]), /matching isolated outputDir/);
});

test("only the unique exact case project can bind the official output directory", (t) => {
  const first = browserCase("first");
  const f = fixture(t, [first]);
  const result = f.record(first, 1);
  const report = f.report(first, "desktop-001");
  const [project] = report.config.projects;
  const other = { ...project, id: "mobile", name: "mobile" };
  const wrongOutput = { ...project, outputDir: "desktop-001" };

  report.config.projects = [other, project];
  f.write("desktop-001.json", report);
  assert.equal(f.ledger([result]).cases[0].disposition, "pass");

  for (const projects of [
    undefined,
    [other, wrongOutput],
    [{ ...project, id: "mobile" }],
    [{ ...project, name: "mobile" }],
    [project, project],
    [{ ...project, outputDir: `${project.outputDir}/../desktop-001` }],
  ]) {
    report.config.projects = projects;
    f.write("desktop-001.json", report);
    assert.throws(() => f.ledger([result]), /matching isolated outputDir/);
  }
});

test("rejects summary or report divergence even with a passing summary exit", (t) => {
  const first = browserCase("first");
  const f = fixture(t, [first]);
  const result = f.record(first, 1);
  assert.throws(
    () => f.ledger([{ ...result, title: "another title" }]),
    /summary identity/,
  );
  for (const patch of [
    { file: "other.spec.ts" },
    { file: "../experience.spec.ts" },
    { title: "other" },
    { project: "mobile" },
  ]) {
    f.write("desktop-001.json", f.report({ ...first, ...patch }, "desktop-001"));
    assert.throws(() => f.ledger([result]), /report identity/);
  }
  const report = f.report(first, "desktop-001");
  f.write("desktop-001.json", {
    ...report,
    suites: [...report.suites, ...report.suites],
  });
  assert.throws(() => f.ledger([result]), /exactly one reported case/);
  f.write("desktop-001.json", {
    ...report,
    stats: { ...report.stats, unexpected: 1 },
  });
  assert.throws(() => f.ledger([result]), /stats disagree/);
  f.write(
    "desktop-001.json",
    f.report(first, "desktop-001", { attempts: ["failed"] }),
  );
  assert.throws(() => f.ledger([result]), /stats disagree/);
  f.write(
    "desktop-001.json",
    f.report(first, "desktop-001", { status: "unexpected", attempts: ["failed"] }),
  );
  assert.throws(() => f.ledger([result]), /exit does not match/);
  f.write(
    "desktop-001.json",
    f.report(first, "desktop-001", {
      status: "flaky",
      attempts: ["failed", "passed"],
    }),
  );
  assert.equal(f.ledger([result]).cases[0].disposition, "flaky");
  assert.throws(
    () => f.ledger([{ ...result, exit: 1 }]),
    /exit does not match/,
  );
});
