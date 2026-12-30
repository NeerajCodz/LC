import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import {
  mkdirSync,
  mkdtempSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, sep } from "node:path";
import { test } from "node:test";
import { inspectionLedger } from "./inspection-ledger.mjs";

const focusFile = "five-new-inspection.spec.ts";
const readinessFile = "inspection-readiness.spec.ts";
const readinessTitle =
  "inspection readiness follows real draws when species and detail are revisited";
const views = [
  "Front · full",
  "Side · full",
  "45° · full",
  "Macro · full",
  "Front · bud",
  "Front · half",
  "Side · bud",
];
// A fixture container, not a specimen capture. No pixel result is inferred from it.
const png =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jP0sAAAAASUVORK5CYII=";
const declarations = new Map([
  [
    "cymes-and-spikes-inspection.spec.ts",
    [
      "inspection starts at the device tier before manual overrides",
      "torenia: targeted specimen anatomy inspection",
    ],
  ],
  [
    "five-floral-forms-inspection.spec.ts",
    ["gazania: five floral forms specimen seven-view anatomy review"],
  ],
  [
    focusFile,
    ["bat-flower", "jade-vine", "kangaroo-paw", "nigella", "borage"].flatMap(
      (species) =>
        ["specimen", "overview"].map(
          (detail) => `${species}: ${detail} seven-view anatomy review`,
        ),
    ),
  ],
  [
    "floral-forms-inspection.spec.ts",
    ["rose: source-informed seven-view review"],
  ],
  [
    "garden-overview-inspection.spec.ts",
    ["rose: garden overview seven-view review"],
  ],
  [
    "gloriosa-inspection.spec.ts",
    ["gloriosa: specimen seven-view anatomy review"],
  ],
  [readinessFile, [readinessTitle]],
  ["next-ten-inspection.spec.ts", ["rose: source-informed seven-view review"]],
  ["specimen-inspection.spec.ts", ["rose: botanical seven-view inspection"]],
  [
    "ten-specimen-inspection.spec.ts",
    ["rose: source-informed seven-view review"],
  ],
  [
    "torenia-color-inspection.spec.ts",
    [
      "Torenia's single-floret upper fan renders a custom tint and restores its botanical palette on the retained canvas",
    ],
  ],
]);

const shaPrefix = (text) =>
  createHash("sha1").update(text).digest("hex").slice(0, 20);
const testId = (file, title, project) =>
  `${shaPrefix(file)}-${shaPrefix(`[project=${project}]${file}\x1e${title}`)}`;

function listing(projects) {
  return [...declarations].flatMap(([file, titles]) =>
    titles.flatMap((title) =>
      projects.map((project) => ({
        id: testId(file, title, projects.length === 1 ? project : "desktop"),
        file,
        title,
        project,
      })),
    ),
  );
}

function fixture(t, projects = ["desktop", "mobile"]) {
  const root = mkdtempSync(join(tmpdir(), "pw003-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const rows = listing(projects);
  const attestation = {
    DEV_INSPECTION: "1",
    SPECIMENS_TO_INSPECT: null,
    grep: null,
  };
  const context = {
    revision: "6c3604f3b660f96d1cb708fa9261b44c0e8a78d5",
    projects,
    listing: attestation,
    run: null,
  };
  const run = { ...attestation, server: "development" };
  function write(name, data) {
    const path = join(root, name);
    writeFileSync(path, JSON.stringify(data));
    return path;
  }
  function ledger(
    results,
    operatorContext = { ...context, ...(results !== undefined && { run }) },
    list = rows,
  ) {
    return inspectionLedger({
      listingPath: write("listing.json", list),
      contextPath: write("context.json", operatorContext),
      summaryPath:
        results === undefined ? undefined : write("summary.json", results),
    });
  }
  function locate(file, project, title = declarations.get(file)[0]) {
    return rows.find(
      (row) =>
        row.project === project && row.file === file && row.title === title,
    );
  }
  function reportLabelFor(row) {
    return `${row.project}-${String(rows.indexOf(row) + 1).padStart(3, "0")}`;
  }
  function record(
    row,
    {
      status = "expected",
      expectedStatus = "passed",
      exit = 0,
      results = [{ status: "passed" }],
      errors = [],
      id = testId(row.file, row.title, row.project),
      reportedProject = row.project,
      stats,
    } = {},
  ) {
    const json = {
      config: { failOnFlakyTests: false, rootDir: "private-playwright-root" },
      suites: [
        {
          title: row.file,
          file: row.file,
          specs: [
            {
              id,
              file: row.file,
              title: row.title,
              tests: [
                {
                  projectId: reportedProject,
                  projectName: reportedProject,
                  expectedStatus,
                  status,
                  results: results.map((result, retry) => ({
                    retry,
                    workerIndex: 0,
                    attachments: [],
                    ...result,
                  })),
                },
              ],
            },
          ],
        },
      ],
      stats: stats ?? {
        expected: 0,
        unexpected: 0,
        skipped: 0,
        flaky: 0,
        [status]: 1,
      },
      errors,
    };
    return { ...row, exit, report: write(`${reportLabelFor(row)}.json`, json) };
  }
  return { root, rows, context, run, ledger, locate, reportLabelFor, record };
}

function jsonBody(name, value) {
  return {
    name,
    contentType: "application/json",
    body: Buffer.from(JSON.stringify(value)).toString("base64"),
  };
}

function imageBody(name, body = png) {
  return { name, contentType: "image/png", body };
}

function imageFile(fixture, row, name) {
  const path = join(
    fixture.root,
    fixture.reportLabelFor(row),
    "case",
    "attachments",
    `${name.replaceAll(" ", "-")}-abc.png`,
  );
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, Buffer.from(png, "base64"));
  return { name, contentType: "image/png", path };
}

function namedTiles(detail = "specimen") {
  return views.map((name, index) =>
    imageBody(`${detail}-${index + 1}-${name}`),
  );
}

function outputCase(ledger, { file, title, project }) {
  return ledger.cases.find(
    (row) =>
      row.project === project && row.title === title && row.file === file,
  );
}

test("a passed readiness test is not a retained screenshot and missing cases stay not-run", (t) => {
  const f = fixture(t);
  const readiness = f.locate(readinessFile, "mobile");
  const readyRun = f.record(readiness, {
    results: [
      {
        status: "passed",
        attachments: [
          jsonBody("inspection-draw-readiness", {
            cohorts: [{ phase: 1, ids: [1] }],
            records: [],
          }),
        ],
      },
    ],
  });
  const ledger = f.ledger([readyRun]);
  assert.equal(ledger.status, "not-complete");
  assert.equal(ledger.projects.mobile.readiness, "pass");
  assert.deepEqual(outputCase(ledger, readiness).capture, {
    status: "no-pixels",
    pngAttachments: 0,
    boardAttachments: 0,
    coverageAttachments: 0,
    readinessAttachments: 1,
    profileAttachments: 0,
  });
  assert.equal(
    outputCase(ledger, f.locate(focusFile, "mobile")).capture.status,
    "not-run",
  );
  assert.equal(ledger.projects.desktop.readiness, "not-run");
  assert.equal(ledger.section72.pixelInspection, "not-performed");
  assert.equal(ledger.section72.fidelityScorecard, "not-reviewed");
});

test("complete accounting and green automation cannot manufacture pixel evidence", (t) => {
  const f = fixture(t, ["mobile"]);
  const ledger = f.ledger(f.rows.map((row) => f.record(row)));
  const mobile = ledger.projects.mobile;
  assert.equal(ledger.status, "complete");
  assert.equal(mobile.readiness, "pass");
  assert.equal(mobile.captureCases["no-pixels"], mobile.listed);
  assert.equal(mobile.attachments.pngAttachments, 0);
  assert.equal(
    outputCase(ledger, f.locate(focusFile, "mobile")).sevenView
      .completeAttachmentSet,
    false,
  );
});

test("the first frozen inspection case keeps its authentic project-local IDs", (t) => {
  const file = "cymes-and-spikes-inspection.spec.ts";
  const title = "inspection starts at the device tier before manual overrides";
  for (const [project, id] of [
    ["desktop", "69076ba502658440f647-a0c32d4ac3752a300337"],
    ["mobile", "69076ba502658440f647-d69b18e1556000908651"],
  ]) {
    const f = fixture(t, [project]);
    const row = f.locate(file, project, title);
    row.id = id;
    const snapshot = f.ledger();
    assert.equal(outputCase(snapshot, row).disposition, "not-run");
    assert.equal(outputCase(snapshot, row).id, id);
    const ledger = f.ledger([f.record(row, { id })]);
    assert.equal(outputCase(ledger, row).disposition, "pass");
  }
});

test("the merged desktop listing ID reconciles to a real project-local mobile ID and named evidence", (t) => {
  const f = fixture(t);
  const desktop = f.locate(focusFile, "desktop");
  const mobile = f.locate(focusFile, "mobile");
  const coverage = f.locate(
    "cymes-and-spikes-inspection.spec.ts",
    "mobile",
    "torenia: targeted specimen anatomy inspection",
  );
  const color = f.locate("torenia-color-inspection.spec.ts", "mobile");
  const ledger = f.ledger([
    f.record(mobile, {
      results: [
        {
          status: "passed",
          attachments: [...namedTiles(), imageFile(f, mobile, "specimen-seven-view")],
        },
      ],
    }),
    f.record(coverage, {
      results: [
        {
          status: "passed",
          attachments: [
            jsonBody("torenia-bud-seam-pixels", { tissueFraction: 0.12 }),
          ],
        },
      ],
    }),
    f.record(color, {
      results: [
        {
          status: "passed",
          attachments: [
            {
              name: "torenia-upper-fan-color-measurements",
              contentType: "application/json",
              body: "////",
            },
          ],
        },
      ],
    }),
    f.record(desktop),
  ]);
  const captured = outputCase(ledger, mobile);
  assert.equal(captured.disposition, "pass");
  assert.equal(captured.id, desktop.id);
  assert.deepEqual(captured.sevenView, {
    species: "bat-flower",
    detail: "specimen",
    retainedViews: views,
    completeAttachmentSet: true,
  });
  assert.equal(outputCase(ledger, desktop).capture.status, "no-pixels");
  assert.equal(outputCase(ledger, coverage).capture.status, "no-pixels");
  assert.deepEqual(ledger.projects.mobile.attachments, {
    pngAttachments: 8,
    boardAttachments: 1,
    coverageAttachments: 1,
    readinessAttachments: 0,
    profileAttachments: 0,
  });
  assert.match(
    ledger.section72.additionalEvidenceNotEstablished.join(" "),
    /back and overhead.*underside.*leaf surfaces.*25% and 75%.*wind.*contact sheets.*raw linear/,
  );
  assert.doesNotMatch(
    JSON.stringify(ledger),
    /private-playwright-root|iVBORw0KGgo|specimen-seven-view-abc|tissueFraction/,
  );

  const wrongId = f.record(mobile, { id: mobile.id });
  assert.throws(() => f.ledger([wrongId]), /report identity does not match/);
});

test("does not combine retries into a complete seven-view attachment set", (t) => {
  const f = fixture(t, ["desktop"]);
  const row = f.locate(focusFile, "desktop");
  const tiles = namedTiles();
  const result = f.record(row, {
    status: "flaky",
    results: [
      { status: "failed", attachments: tiles.slice(0, 4) },
      {
        status: "passed",
        attachments: [...tiles.slice(4), imageFile(f, row, "specimen-seven-view")],
      },
    ],
  });
  const captured = outputCase(f.ledger([result]), row);
  assert.equal(captured.disposition, "flaky");
  assert.deepEqual(captured.sevenView.retainedViews, views);
  assert.equal(captured.sevenView.completeAttachmentSet, false);
  assert.equal(captured.capture.pngAttachments, 8);
});

test("retains a named PNG whose Playwright attachment filename contains a middle dot", (t) => {
  const f = fixture(t, ["mobile"]);
  const row = f.locate(focusFile, "mobile");
  const result = f.record(row, {
    results: [
      {
        status: "passed",
        attachments: [imageFile(f, row, "specimen-1-Front · full")],
      },
    ],
  });
  const captured = outputCase(f.ledger([result]), row);
  assert.equal(captured.capture.status, "retained");
  assert.equal(captured.capture.pngAttachments, 1);
  assert.deepEqual(captured.sevenView.retainedViews, ["Front · full"]);
});

test("ignores missing, escaped, linked and corrupt attachment payloads", (t) => {
  const f = fixture(t, ["desktop"]);
  const row = f.locate(focusFile, "desktop");
  const board = imageFile(f, row, "specimen-seven-view");
  const caseDirectory = join(f.root, f.reportLabelFor(row));
  const external = join(f.root, "unrelated-output");
  mkdirSync(external);
  writeFileSync(join(external, "foreign.png"), Buffer.from(png, "base64"));
  symlinkSync(external, join(caseDirectory, "linked"), "junction");
  const result = f.record(row, {
    results: [
      {
        status: "passed",
        attachments: [
          { ...board, path: join(external, "foreign.png") },
          { ...board, path: join(caseDirectory, "linked", "foreign.png") },
          {
            ...board,
            path: `${caseDirectory}${sep}..${sep}unrelated-output${sep}foreign.png`,
          },
          { ...board, path: join(dirname(board.path), "missing.png") },
          { ...board, body: png },
          imageBody("specimen-1-Front · full", png.slice(0, -16)),
          imageBody("specimen-2-Side · full", "bm90LWEtcG5n"),
          imageBody("specimen-3-45° · full", "bad;data"),
        ],
      },
    ],
  });
  const captured = outputCase(f.ledger([result]), row);
  assert.equal(captured.disposition, "pass");
  assert.equal(captured.capture.status, "no-pixels");
  assert.equal(captured.capture.boardAttachments, 0);
  assert.deepEqual(captured.sevenView.retainedViews, []);
});

test("requires express operator context for both listing and execution", (t) => {
  const f = fixture(t, ["mobile"]);
  assert.equal(f.ledger().projects.mobile["not-run"], f.rows.length);
  assert.throws(
    () =>
      f.ledger(undefined, {
        ...f.context,
        listing: { DEV_INSPECTION: "1", grep: null },
      }),
    /attest listing/,
  );
  assert.throws(
    () =>
      f.ledger(undefined, {
        ...f.context,
        listing: { ...f.context.listing, SPECIMENS_TO_INSPECT: "bat-flower" },
      }),
    /attest listing/,
  );
  assert.throws(
    () =>
      f.ledger(undefined, {
        ...f.context,
        listing: { ...f.context.listing, grep: "inspection" },
      }),
    /attest listing/,
  );
  assert.throws(() => f.ledger([], f.context), /attest.*run/);
  assert.throws(
    () =>
      f.ledger([], { ...f.context, run: { ...f.run, server: "production" } }),
    /development-server/,
  );
  assert.throws(
    () =>
      f.ledger([], { ...f.context, run: { ...f.run, DEV_INSPECTION: "0" } }),
    /attest.*run/,
  );
  assert.throws(
    () => f.ledger(undefined, { ...f.context, projects: ["desktop"] }),
    /invalid development inspection case/,
  );
  assert.throws(
    () =>
      f.ledger(
        undefined,
        f.context,
        f.rows.filter((row) => row !== f.locate(focusFile, "mobile")),
      ),
    /incomplete mobile inspection inventory/,
  );
});

test("keeps unstarted and interrupted reports distinct from pass and rejects inconsistent input", (t) => {
  const f = fixture(t, ["desktop"]);
  const readiness = f.locate(readinessFile, "desktop");
  const row = f.locate(focusFile, "desktop");
  const unstarted = f.record(readiness, {
    status: "skipped",
    exit: 1,
    results: [],
    errors: [{ message: "private-server-error" }],
  });
  const interrupted = f.record(row, {
    status: "skipped",
    exit: 130,
    results: [{ status: "interrupted" }],
  });
  const ledger = f.ledger([unstarted, interrupted]);
  assert.equal(outputCase(ledger, readiness).disposition, "not-run");
  assert.equal(outputCase(ledger, row).capture.status, "not-run");
  assert.doesNotMatch(JSON.stringify(ledger), /private-server-error/);
  assert.throws(() => f.ledger([unstarted, unstarted]), /duplicate result/);
  assert.throws(
    () => f.ledger([{ ...unstarted, id: row.id }]),
    /identity does not match the listing/,
  );
  assert.throws(
    () =>
      f.ledger([
        {
          ...unstarted,
          report: join(
            f.root,
            "unrelated",
            `${f.reportLabelFor(readiness)}.json`,
          ),
        },
      ]),
    /matching file beside the summary/,
  );
  const wrongStats = f.record(row, {
    stats: { expected: 1, unexpected: 1, skipped: 0, flaky: 0 },
  });
  assert.throws(() => f.ledger([wrongStats]), /report stats disagree/);
});
