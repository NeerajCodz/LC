import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const launcher = fileURLToPath(
  new URL("../../scripts/v2-catalog.mjs", import.meta.url),
);
const rows = [
  {
    slug: "rose",
    name: "Rose",
    scientificName: "Rosa × hybrida",
    family: "Rosaceae",
  },
  {
    slug: "primrose",
    name: "Primrose",
    scientificName: "Primula vulgaris",
    family: "Primulaceae",
  },
  {
    slug: "cherry-blossom",
    name: "Cherry Blossom",
    scientificName: "Prunus serrulata",
    family: "Rosaceae",
  },
];

/** @param {unknown} data */
const snapshot = (data) => Buffer.from(JSON.stringify(data, null, 2) + "\n");

/** @param {Uint8Array} bytes */
const digest = (bytes) => createHash("sha256").update(bytes).digest("hex");

/** @param {import("node:test").TestContext} t */
function fixture(t) {
  const cwd = mkdtempSync(join(tmpdir(), "lc-pinned-catalog-"));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const filename = "authored catalog.json";
  const input = join(cwd, filename);
  const bytes = snapshot(rows);
  const pin = digest(bytes);
  writeFileSync(input, bytes);

  /** @param {string[]} args */
  function launch(args) {
    const env = process.env.SystemRoot
      ? { SystemRoot: process.env.SystemRoot }
      : {};
    const result = spawnSync(process.execPath, [launcher, ...args], {
      cwd,
      env,
      encoding: "utf8",
      timeout: 5_000,
    });
    assert.ifError(result.error);
    return result;
  }

  /** @param {string[]} args @param {string} [sha] @param {string} [location] */
  function pinned(args, sha = pin, location = filename) {
    return launch([...args, "--metadata", location, "--sha256", sha]);
  }

  return { cwd, input, bytes, pin, launch, pinned };
}

/** @typedef {ReturnType<ReturnType<typeof fixture>["launch"]>} Invocation */
/** @param {Invocation} call */
function success(call) {
  assert.equal(call.status, 0, call.stderr);
  assert.equal(call.stderr, "");
  assert.ok(call.stdout.endsWith("\n"));
  return JSON.parse(call.stdout);
}

/** @param {Invocation} call @param {number} exit @param {string} code @param {string} cwd */
function fails(call, exit, code, cwd) {
  assert.equal(call.status, exit, call.stderr);
  assert.equal(call.stdout, "");
  assert.ok(call.stderr.endsWith("\n"));
  const details = JSON.parse(call.stderr);
  assert.equal(details.schemaVersion, 1);
  assert.equal(details.error.code, code);
  assert.equal(typeof details.error.message, "string");
  assert.ok(details.error.message.length > 0);
  assert.ok(
    !call.stderr.includes(cwd),
    "local filename must not reach diagnostic output",
  );
}

test("search returns deterministic authored-only results from all four labels", (t) => {
  const f = fixture(t);
  const run = f.pinned(["search", "  ROSE  ", "--offline", "--json"]);
  assert.deepEqual(success(run), {
    schemaVersion: 1,
    command: "search",
    mode: "catalog",
    source: { kind: "caller-pinned-local-authored-metadata", sha256: f.pin },
    total: 2,
    offset: 0,
    limit: 25,
    entries: [
      {
        kind: "authored",
        slug: "rose",
        name: "Rose",
        authoredScientificLabel: "Rosa × hybrida",
        authoredFamilyLabel: "Rosaceae",
      },
      {
        kind: "authored",
        slug: "primrose",
        name: "Primrose",
        authoredScientificLabel: "Primula vulgaris",
        authoredFamilyLabel: "Primulaceae",
      },
    ],
  });
  assert.equal(f.pinned(["search", "  ROSE  "]).stdout, run.stdout);
  /** @type {[string, string[]][]} */
  const cases = [
    ["CHERRY-BLOSSOM", ["cherry-blossom"]],
    ["Cherry Blossom", ["cherry-blossom"]],
    ["ROSA × HYBRIDA", ["rose"]],
    ["Rosaceae", ["rose", "cherry-blossom"]],
  ];
  for (const [label, wanted] of cases) {
    assert.deepEqual(
      success(f.pinned(["search", label])).entries.map(
        (/** @type {{slug:string}} */ row) => row.slug,
      ),
      wanted,
    );
  }
  assert.deepEqual(readdirSync(f.cwd), ["authored catalog.json"]);
  assert.deepEqual(readFileSync(f.input), f.bytes);
});

test("list filters exact case-insensitive family before paging in source order", (t) => {
  const f = fixture(t);
  const report = success(
    f.pinned([
      "list",
      "--catalog",
      "--family",
      "rOsAcEaE",
      "--offset",
      "1",
      "--limit",
      "1",
    ]),
  );
  assert.equal(report.command, "list");
  assert.equal(report.total, 2);
  assert.equal(report.offset, 1);
  assert.equal(report.limit, 1);
  assert.deepEqual(report.entries, [
    {
      kind: "authored",
      slug: "cherry-blossom",
      name: "Cherry Blossom",
      authoredScientificLabel: "Prunus serrulata",
      authoredFamilyLabel: "Rosaceae",
    },
  ]);
  const pastEnd = success(
    f.pinned(["list", "--catalog", "--offset", "4096", "--limit", "100"]),
  );
  assert.equal(pastEnd.total, 3);
  assert.deepEqual(pastEnd.entries, []);
  const partialFamily = success(
    f.pinned(["list", "--catalog", "--family", "rosa"]),
  );
  assert.equal(partialFamily.total, 0);
});

test("missing metadata, verified empty, and a verified query miss are distinct", (t) => {
  const f = fixture(t);
  fails(
    f.pinned(["list", "--catalog"], f.pin, "does-not-exist.json"),
    1,
    "METADATA_CACHE_MISS",
    f.cwd,
  );
  const miss = success(f.pinned(["search", "iris"]));
  assert.equal(miss.total, 0);
  assert.deepEqual(miss.entries, []);
  const empty = Buffer.from("[]\n");
  writeFileSync(f.input, empty);
  const report = success(f.pinned(["list", "--catalog"], digest(empty)));
  assert.equal(report.total, 0);
  assert.deepEqual(report.entries, []);
});

test("hashes original bytes before interpreting the snapshot", (t) => {
  const f = fixture(t);
  const malformed = Buffer.from("not JSON\n");
  writeFileSync(f.input, malformed);
  fails(f.pinned(["search", "rose"]), 1, "METADATA_INTEGRITY_MISMATCH", f.cwd);
  fails(
    f.pinned(["search", "rose"], digest(malformed)),
    1,
    "METADATA_INVALID",
    f.cwd,
  );
  writeFileSync(f.input, f.bytes);
  const prettyPrintDiffers = Buffer.from(JSON.stringify(rows) + "\n");
  fails(
    f.pinned(["search", "rose"], digest(prettyPrintDiffers)),
    1,
    "METADATA_INTEGRITY_MISMATCH",
    f.cwd,
  );
});

test("refuses re-pinned non-exporter bytes without pretending the cache is empty", (t) => {
  const f = fixture(t);
  const invalid = [
    snapshot({ entries: rows, targetTaxa: 123 }),
    snapshot([null]),
    snapshot([{ ...rows[0], license: "unknown" }]),
    snapshot([{ ...rows[0], slug: "Rose" }]),
    snapshot([{ ...rows[0], slug: "a".repeat(129) }]),
    snapshot([{ ...rows[0], name: "a".repeat(257) }]),
    snapshot([{ ...rows[0], name: " Rose " }]),
    snapshot([{ ...rows[0], family: "Rose\u0007Family" }]),
    snapshot([{ ...rows[0], name: "\ud800" }]),
    snapshot([{ ...rows[0], family: undefined }]),
    snapshot([{ ...rows[0], scientificName: false }]),
    snapshot([rows[0], { ...rows[0], name: "Second rose" }]),
    Buffer.from(
      f.bytes
        .toString()
        .replace('"slug": "rose",', '"slug": "wrong",\n    "slug": "rose",'),
    ),
    Buffer.from(f.bytes.toString().replace(/\n/g, "\r\n")),
    Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), f.bytes]),
    Buffer.concat([
      Buffer.from('["'),
      Buffer.from([0xc3, 0x28]),
      Buffer.from('"]\n'),
    ]),
    Buffer.from(JSON.stringify(rows) + "\n"),
  ];
  for (const bytes of invalid) {
    writeFileSync(f.input, bytes);
    fails(
      f.pinned(["list", "--catalog"], digest(bytes)),
      1,
      "METADATA_INVALID",
      f.cwd,
    );
  }
});

test("admits the exact row cap and rejects excess rows or bytes", (t) => {
  const f = fixture(t);
  const many = Array.from({ length: 4097 }, (_, i) => ({
    ...rows[0],
    slug: "r-" + i,
  }));
  const maximum = snapshot(many.slice(0, 4096));
  writeFileSync(f.input, maximum);
  assert.equal(
    success(f.pinned(["list", "--catalog"], digest(maximum))).total,
    4096,
  );
  const excessRows = snapshot(many);
  assert.ok(excessRows.length < 1024 * 1024);
  writeFileSync(f.input, excessRows);
  fails(
    f.pinned(["list", "--catalog"], digest(excessRows)),
    1,
    "METADATA_INVALID",
    f.cwd,
  );
  const excessBytes = Buffer.alloc(1024 * 1024 + 1, 0x20);
  writeFileSync(f.input, excessBytes);
  fails(
    f.pinned(["list", "--catalog"], digest(excessBytes)),
    1,
    "METADATA_INVALID",
    f.cwd,
  );
});

test("rejects directories without reading them as snapshots", (t) => {
  const f = fixture(t);
  mkdirSync(join(f.cwd, "folder"));
  fails(
    f.pinned(["list", "--catalog"], f.pin, "folder"),
    1,
    "METADATA_UNAVAILABLE",
    f.cwd,
  );
});

test(
  "rejects a leaf symlink without following even an exactly pinned target",
  { skip: process.platform === "win32" },
  (t) => {
    const f = fixture(t);
    symlinkSync(f.input, join(f.cwd, "linked.json"));
    fails(
      f.pinned(["list", "--catalog"], f.pin, "linked.json"),
      1,
      "METADATA_UNAVAILABLE",
      f.cwd,
    );
  },
);

test("help reads nothing and unsupported operations and malformed options fail usage", (t) => {
  const f = fixture(t);
  const help = f.launch(["--help", "--metadata", "missing-file"]);
  assert.equal(help.status, 0, help.stderr);
  assert.match(help.stdout, /^Usage:/);
  assert.equal(help.stderr, "");
  const invalidArgs = [
    ["--help", "--help"],
    ["info", "rose"],
    ["search", "  "],
    ["search", "rose\n"],
    ["search", "x".repeat(257)],
    ["search", "rose", "extra"],
    ["search", "rose", "--catalog"],
    ["search", "rose", "--family", "Rosaceae"],
    ["list", "--installed"],
    ["list", "--cached"],
    ["list", "--catalog", "--taxonomy"],
    ["list", "--catalog", "--registry", "example"],
    ["list"],
    ["list", "--catalog", "--family", "rose\n"],
    ["list", "--catalog", "--limit", "0"],
    ["list", "--catalog", "--limit", "101"],
    ["list", "--catalog", "--limit", "1e1"],
    ["list", "--catalog", "--limit", "1.0"],
    ["list", "--catalog", "--offset", "-0"],
    ["list", "--catalog", "--offset", "4097"],
    ["list", "--catalog", "--sha256", f.pin],
    ["list", "--catalog", "--json", "--json"],
  ];
  for (const badArgs of invalidArgs) {
    fails(f.pinned(badArgs), 2, "USAGE", f.cwd);
  }
  fails(
    f.pinned(["list", "--catalog"], f.pin.toUpperCase()),
    2,
    "USAGE",
    f.cwd,
  );
  for (const path of [
    "https://example.invalid/x",
    "file:///somewhere",
    "//host/volume/file",
    "\\\\host\\share\\file",
    "\\\\?\\C:\\file",
  ]) {
    fails(f.pinned(["list", "--catalog"], f.pin, path), 2, "USAGE", f.cwd);
  }
});

test("no path or pin fallback even when a default-looking cache file exists", (t) => {
  const f = fixture(t);
  const seemingDefault = join(f.cwd, "dist", "taxonomy");
  mkdirSync(seemingDefault, { recursive: true });
  writeFileSync(join(seemingDefault, "catalog.json"), f.bytes);
  fails(f.launch(["list", "--catalog", "--sha256", f.pin]), 2, "USAGE", f.cwd);
  fails(
    f.launch(["list", "--catalog", "--metadata", "authored catalog.json"]),
    2,
    "USAGE",
    f.cwd,
  );
  fails(
    f.pinned(["list", "--catalog"], f.pin, "missing.json"),
    1,
    "METADATA_CACHE_MISS",
    f.cwd,
  );
  assert.deepEqual(readdirSync(f.cwd).sort(), [
    "authored catalog.json",
    "dist",
  ]);
  assert.deepEqual(readdirSync(seemingDefault), ["catalog.json"]);
  assert.deepEqual(readFileSync(join(seemingDefault, "catalog.json")), f.bytes);
});
