import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import test from "node:test";
import {
  installedList,
  matrix,
  observeBrowser,
  versionsAgree,
} from "./capture.mjs";

test("lock, packages and observed CLI must all agree", () => {
  const version = "1.65.0-alpha-2026-10-08";
  assert.equal(
    versionsAgree(
      version,
      version,
      [version, version, version],
      `Version ${version}`,
    ),
    true,
  );
  assert.equal(
    versionsAgree(
      version,
      version,
      [version, "other", version],
      `Version ${version}`,
    ),
    false,
  );
  assert.equal(
    versionsAgree(version, version, [version, version, version], null),
    false,
  );
});

test("installed-list parsing keeps builds or listed versions, never host paths or references", () => {
  const names = new Set(["chromium-headless-shell", "webkit"]);
  const grouped = String.raw`Playwright version: 1.65.0-alpha-2026-10-08
  Browsers:
    C:\Users\private\chromium_headless_shell-1234
    /home/private/webkit-2373
  References:
    /home/private/webkit-9999`;
  assert.deepEqual(
    installedList({ status: 0, stdout: grouped }, names).entries,
    [
      {
        name: "chromium-headless-shell",
        listedBuild: "1234",
        listedVersion: null,
      },
      { name: "webkit", listedBuild: "2373", listedVersion: null },
    ],
  );
  const legacy =
    "  browser: webkit version 26.4\r\n    Install location: /home/private/webkit-2373\r\n";
  assert.deepEqual(
    installedList({ status: 0, stdout: legacy }, names).entries,
    [{ name: "webkit", listedBuild: null, listedVersion: "26.4" }],
  );
  assert.equal(
    installedList({ status: 1, stdout: grouped }, names).status,
    "not-run",
  );
});

test("bare probes preserve the registry build and distinguish launch outcomes", () => {
  const dir = mkdtempSync(join(tmpdir(), "pw-inventory-"));
  try {
    const entryPath = join(dir, "fixture.cjs");
    writeFileSync(
      entryPath,
      `
      exports.chromium = { launch: async options => {
        if (!options.headless) throw new Error('Not headless');
        if ('channel' in options) {
          if (options.channel !== 'chrome') throw new Error('Unexpected channel');
          return { version: () => '150.0.0.1', close: async () => {} };
        }
        return { version: () => '149.0.0.2', close: async () => { throw new Error(__filename); } };
      } };
      exports.webkit = { launch: async () => { throw new Error("Executable doesn't exist at " + __filename); } };
      exports.timeout = { launch: async () => { throw Object.assign(new Error(__filename), { name: 'TimeoutError' }); } };
    `,
    );
    const entry = {
      name: "chromium-headless-shell",
      revision: "1234",
      browserVersion: "149.0.0.1",
    };
    assert.match(
      observeBrowser(dir, entryPath, "chromium", null, entry, false).reason,
      /differs from the lock/,
    );
    const missing = observeBrowser(
      dir,
      entryPath,
      "webkit",
      null,
      { name: "webkit", revision: "2373" },
      true,
    );
    assert.equal(missing.status, "not-run");
    assert.match(missing.reason, /absent/);
    const timeout = observeBrowser(
      dir,
      entryPath,
      "timeout",
      null,
      entry,
      true,
    );
    assert.equal(timeout.status, "not-run");
    assert.match(timeout.reason, /timed out/);
    const failedClose = observeBrowser(
      dir,
      entryPath,
      "chromium",
      null,
      entry,
      true,
    );
    assert.equal(failedClose.status, "not-run");
    assert.equal(failedClose.registry.revision, "1234");
    assert.equal(JSON.stringify([missing, failedClose]).includes(dir), false);
    const chrome = observeBrowser(
      dir,
      entryPath,
      "chromium",
      "chrome",
      null,
      true,
    );
    assert.equal(chrome.registry, null);
    assert.deepEqual(chrome.binaryVersion, {
      status: "observed",
      version: "150.0.0.1",
    });
    writeFileSync(
      entryPath,
      `exports.chromium = { launch: async options => {
      if (!options.headless || 'channel' in options) throw new Error('Unexpected options');
      return { version: () => '149.0.0.2', close: async () => {} };
    } };`,
    );
    const shell = observeBrowser(dir, entryPath, "chromium", null, entry, true);
    assert.equal(shell.registry.browserVersion, "149.0.0.1");
    assert.deepEqual(shell.binaryVersion, {
      status: "observed",
      version: "149.0.0.2",
    });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("matrix preserves both devices, channel and CI reuse without claiming a run", () => {
  const devices = {
    "Desktop Chrome": { defaultBrowserType: "chromium" },
    "iPhone 13": { defaultBrowserType: "webkit", isMobile: true },
  };
  const missing = { status: "not-run" };
  const result = matrix(devices, "chrome", "true", missing, missing);
  assert.deepEqual(
    result.projects.map((p) => p.name),
    ["desktop", "mobile"],
  );
  assert.equal(result.projects[0].channel, "chrome");
  assert.equal(result.projects[1].deviceProfile.defaultBrowserType, "webkit");
  assert.equal(result.baseURL, "http://localhost:1607");
  assert.equal(result.webServer.reuseExistingServer.observed, false);
  assert.equal(
    matrix(devices, null, "", missing, missing).webServer.reuseExistingServer
      .observed,
    true,
  );
  assert.deepEqual(JSON.parse(JSON.stringify(result)), result);
});

test("CLI rejects incomplete invocation without emitting receipts", () => {
  const result = spawnSync(
    process.execPath,
    [fileURLToPath(new URL("./capture.mjs", import.meta.url))],
    { encoding: "utf8" },
  );
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /Usage:/);
  assert.equal(result.stdout, "");
});
