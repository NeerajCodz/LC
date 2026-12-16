import assert from "node:assert/strict";
import { constants } from "node:fs";
import { test } from "node:test";
import {
  buildDoctorReport,
  inspectCandidate,
  parseDoctorArgs,
} from "../../packages/cli/src/commands/doctor.mjs";

function run({
  path = "/tools:/tools/:/extra",
  platform = "linux",
  files = new Map(),
  locations = {},
} = {}) {
  const calls = [];
  const report = buildDoctorReport(
    {
      nodeVersion: "22.12.0",
      platform,
      path,
      probe(candidate) {
        calls.push(candidate);
        return files.get(candidate) ?? "absent";
      },
    },
    locations,
  );
  return { report, calls };
}

test("reports the exact running Node version and only unverified candidates", () => {
  const { report, calls } = run({
    files: new Map([
      ["/tools/blender", "candidate"],
      ["/extra/gltfpack", "candidate"],
      ["/tools/toktx", "not-executable"],
    ]),
  });

  assert.deepEqual(report.node, { state: "observed", version: "22.12.0" });
  assert.deepEqual(
    report.tools.map(({ id, role, state, version, source }) => ({
      id,
      role,
      state,
      version,
      source,
    })),
    [
      {
        id: "blender",
        role: "authoring-candidate",
        state: "detected-unverified",
        version: null,
        source: "path",
      },
      {
        id: "gltfpack",
        role: "encoder-candidate",
        state: "detected-unverified",
        version: null,
        source: "path",
      },
      {
        id: "toktx",
        role: "encoder-candidate",
        state: "missing",
        version: null,
        source: null,
      },
    ],
  );
  assert.equal(report.tools[2].reason, "not-executable-in-search");
  assert.equal(report.backend.state, "not-probed");
  assert.equal(report.gpu.state, "not-probed");
  assert.deepEqual(calls, [
    "/tools/blender",
    "/tools/gltfpack",
    "/extra/gltfpack",
    "/tools/toktx",
    "/extra/toktx",
  ]);
});

test("explicit location takes precedence and its path never appears in JSON", () => {
  const explicit = "/home/sensitive-owner/project/Blender";
  const { report, calls } = run({
    files: new Map([[explicit, "candidate"]]),
    locations: { blender: explicit },
  });
  assert.equal(report.tools[0].source, "explicit");
  assert.equal(report.tools[0].state, "detected-unverified");
  assert.equal(calls.filter((candidate) => candidate === explicit).length, 1);
  assert.ok(!calls.includes("/tools/blender"));
  assert.doesNotMatch(
    JSON.stringify(report),
    /sensitive-owner|\/tools|\/extra/,
  );
});

test("an absent explicit location may fall back to PATH without duplicate probes", () => {
  const { report, calls } = run({
    locations: { blender: "/tools/blender" },
    files: new Map([["/extra/blender", "candidate"]]),
  });
  assert.equal(report.tools[0].source, "path");
  assert.equal(
    calls.filter((candidate) => candidate === "/tools/blender").length,
    1,
  );
});

test("separates inaccessible and failed inspection from a known scoped miss", () => {
  const { report } = run({
    files: new Map([
      ["/tools/blender", "access-denied"],
      ["/tools/gltfpack", "inspection-failed"],
    ]),
  });
  assert.deepEqual(
    report.tools.map(({ state, reason }) => [state, reason]),
    [
      ["inconclusive", "candidate-access-denied"],
      ["inconclusive", "candidate-inspection-failed"],
      ["missing", "no-candidate-in-search"],
    ],
  );
});

test("omits unsafe PATH entries and never falls back to the current directory", () => {
  const { report, calls } = run({
    path: "relative::.:/unsafe/../tools://host/share:/ok:/name\n/control",
  });
  assert.deepEqual(calls, ["/ok/blender", "/ok/gltfpack", "/ok/toktx"]);
  assert.equal(report.search.pathDirectories, 1);
  assert.equal(report.search.skippedEntries, 6);

  const noPath = run({ path: "" });
  assert.deepEqual(noPath.calls, []);
  assert.equal(noPath.report.tools[0].reason, "no-candidate-in-search");
});

test("bounds the number of scanned directories without calling an incomplete lookup missing", () => {
  const directories = Array.from({ length: 500 }, (_, i) => "/tool" + i);
  const { report, calls } = run({
    path: directories.join(":"),
    files: new Map([["/tool63/blender", "candidate"]]),
  });
  assert.equal(report.search.pathDirectories, 64);
  assert.ok(report.search.truncated);
  assert.equal(report.tools[0].state, "detected-unverified");
  assert.equal(report.tools[1].state, "inconclusive");
  assert.equal(report.tools[1].reason, "search-truncated");
  assert.equal(calls.length, 3 * 64);
  assert.ok(!calls.some((candidate) => candidate.startsWith("/tool64/")));
});

test("bounds PATH characters and never probes a truncated or unreasonably long entry", () => {
  const { report, calls } = run({
    path: "/ok:/" + "a".repeat(50_000) + ":/not-reached",
  });
  assert.deepEqual(calls, ["/ok/blender", "/ok/gltfpack", "/ok/toktx"]);
  assert.ok(report.search.truncated);
  assert.ok(report.tools.every(({ state }) => state === "inconclusive"));

  const oversized = run({ path: "/" + "a".repeat(5_000) + ":/ok" });
  assert.deepEqual(oversized.calls, calls);
  assert.ok(oversized.report.search.truncated);
});

test("on Windows probes only drive-rooted absolute .exe candidates", () => {
  const { report, calls } = run({
    platform: "win32",
    path: "tools;C:drive-relative;\\root-relative;\\\\host\\share;C:\\X\\..\\Tools;C:\\AUX;C:\\Tools;C:/Tools/",
    files: new Map([["C:\\Tools\\blender.exe", "candidate"]]),
  });
  assert.deepEqual(calls, [
    "C:\\Tools\\blender.exe",
    "C:\\Tools\\gltfpack.exe",
    "C:\\Tools\\toktx.exe",
  ]);
  assert.equal(report.tools[0].state, "detected-unverified");
  assert.equal(report.search.pathDirectories, 1);
  assert.equal(report.search.skippedEntries, 6);
});

test("leaves exact-local-path options deterministic and rejects unsafe values", () => {
  assert.deepEqual(
    parseDoctorArgs(["--json", "--blender", "C:/Tools/Blender.EXE"], "win32"),
    { help: false, locations: { blender: "C:\\Tools\\Blender.EXE" } },
  );
  assert.deepEqual(parseDoctorArgs(["--help"], "linux"), {
    help: true,
    locations: {},
  });
  const untrusted = "/relative/../sensitive-owner";
  assert.throws(
    () => parseDoctorArgs(["--blender", untrusted], "linux"),
    (error) =>
      /absolute/.test(error.message) && !error.message.includes(untrusted),
  );
  assert.throws(
    () => parseDoctorArgs(["--toktx", "C:\\tools\\toktx.cmd"], "win32"),
    /\.exe/,
  );
  assert.throws(() => parseDoctorArgs(["--blender"], "linux"), /absolute/);
  assert.throws(
    () =>
      parseDoctorArgs(["--blender", "/tool", "--blender", "/tool2"], "linux"),
    /repeat/,
  );
  assert.throws(
    () => parseDoctorArgs(["unpublished-secret-argument"], "linux"),
    (error) => /unknown/i.test(error.message) && !/secret/.test(error.message),
  );
  assert.throws(
    () =>
      run({ platform: "win32", locations: { toktx: "\\\\share\\toktx.exe" } }),
    /absolute/,
  );
});

function fsProbe({ mode = 0o755, isFile = true, statError, accessError } = {}) {
  const calls = [];
  function fail(code) {
    throw Object.assign(new Error("not part of the report"), { code });
  }
  return {
    calls,
    fs: {
      statSync(path) {
        calls.push(["stat", path]);
        if (statError) fail(statError);
        return { isFile: () => isFile, mode };
      },
      accessSync(path, mask) {
        calls.push(["access", path, mask]);
        if (accessError) fail(accessError);
      },
    },
  };
}

test("metadata-only host probe requires a file and current-user Unix execute access", () => {
  const candidate = "/test/blender";
  const regular = fsProbe();
  assert.equal(inspectCandidate(candidate, "linux", regular.fs), "candidate");
  assert.deepEqual(regular.calls, [
    ["stat", candidate],
    ["access", candidate, constants.X_OK],
  ]);

  for (const nonExecutable of [
    fsProbe({ mode: 0o644 }),
    fsProbe({ isFile: false }),
  ]) {
    assert.equal(
      inspectCandidate(candidate, "linux", nonExecutable.fs),
      "not-executable",
    );
    assert.deepEqual(nonExecutable.calls, [["stat", candidate]]);
  }
  assert.equal(
    inspectCandidate(candidate, "linux", fsProbe({ accessError: "EACCES" }).fs),
    "not-executable",
  );
});

test("Windows never tests Unix execute bits, and I/O errors do not masquerade as misses", () => {
  const candidate = "C:\\test\\blender.exe";
  const regular = fsProbe({ mode: 0o644 });
  assert.equal(inspectCandidate(candidate, "win32", regular.fs), "candidate");
  assert.deepEqual(regular.calls, [["stat", candidate]]);
  for (const [error, result] of [
    ["ENOENT", "absent"],
    ["ENOTDIR", "absent"],
    ["EACCES", "access-denied"],
    ["EPERM", "access-denied"],
    ["EIO", "inspection-failed"],
  ]) {
    assert.equal(
      inspectCandidate(candidate, "win32", fsProbe({ statError: error }).fs),
      result,
    );
  }
  assert.equal(
    inspectCandidate(
      "/test/blender",
      "linux",
      fsProbe({ accessError: "EIO" }).fs,
    ),
    "inspection-failed",
  );
});

test("identical injected observations yield byte-identical output", () => {
  const flags = { files: new Map([["/tools/toktx", "candidate"]]) };
  assert.equal(
    JSON.stringify(run(flags).report),
    JSON.stringify(run(flags).report),
  );
});
