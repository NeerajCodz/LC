import assert from "node:assert/strict";
import test from "node:test";
import { resolveLocalCacheRoot } from "../../packages/registry/src/local-cache-root.js";

test("Linux uses an explicit XDG cache base or falls back to the supplied home", () => {
  const input = { platform: "linux", home: "/home/ada" } as const;
  assert.equal(
    resolveLocalCacheRoot({
      ...input,
      xdgCacheHome: "/var/cache/Ada Lovelace/",
    }),
    "/var/cache/Ada Lovelace/living-colors/registry-v1",
  );
  assert.equal(
    resolveLocalCacheRoot(input),
    "/home/ada/.cache/living-colors/registry-v1",
  );
});

test("macOS uses the supplied home's Library/Caches and preserves spaces", () => {
  assert.equal(
    resolveLocalCacheRoot({
      platform: "darwin",
      home: "/Users/Ada Lovelace",
      xdgCacheHome: "/var/cache/other",
    }),
    "/Users/Ada Lovelace/Library/Caches/living-colors/registry-v1",
  );
});

test("Windows uses the explicit local drive and native separators", () => {
  const input = { platform: "win32", home: "C:\\Users\\ada" } as const;
  const expected = "D:\\Ada Lovelace\\Local\\living-colors\\registry-v1";
  assert.equal(
    resolveLocalCacheRoot({
      ...input,
      localAppData: "D:\\Ada Lovelace\\Local\\",
    }),
    expected,
  );
  assert.equal(
    resolveLocalCacheRoot({ ...input, localAppData: "D:/Ada Lovelace/Local" }),
    expected,
  );
});

test("Linux refuses a supplied but invalid XDG base rather than using home", () => {
  for (const xdgCacheHome of [
    "",
    "var/cache",
    "/var/./cache",
    "/var/../cache",
    "/var/ca\0che",
    "/var/cache/\uD800",
    "/var/cache/\uDC00",
  ]) {
    assert.throws(
      () =>
        resolveLocalCacheRoot({
          platform: "linux",
          home: "/home/ada",
          xdgCacheHome,
        }),
      JSON.stringify(xdgCacheHome),
    );
  }
});

test("Linux and macOS refuse malformed supplied home paths", () => {
  for (const platform of ["linux", "darwin"] as const) {
    for (const home of [
      "",
      "users/ada",
      "/users/./ada",
      "/users/../ada",
      "/users/a\0da",
      "/users/\uD800",
      "/users/\uDC00",
    ]) {
      assert.throws(
        () => resolveLocalCacheRoot({ platform, home }),
        `${platform}: ${JSON.stringify(home)}`,
      );
    }
  }
});

test("Windows refuses missing and non-local or malformed LOCALAPPDATA", () => {
  const input = { platform: "win32", home: "C:\\Users\\ada" } as const;
  assert.throws(() => resolveLocalCacheRoot(input));

  for (const localAppData of [
    "",
    "AppData\\Local",
    "C:AppData\\Local",
    "\\Users\\ada\\AppData\\Local",
    "\\\\server\\share\\Local",
    "\\\\?\\C:\\Users\\ada\\Local",
    "\\\\.\\C:\\Users\\ada\\Local",
    "C:\\Users\\ada\\Local:stream",
    "C:\\Users\\.\\ada\\Local",
    "C:/Users/../Local",
    "C:\\Users\\a\0da\\Local",
    "C:\\Users\\\uD800\\Local",
    "C:\\Users\\\uDC00\\Local",
  ]) {
    assert.throws(
      () => resolveLocalCacheRoot({ ...input, localAppData }),
      JSON.stringify(localAppData),
    );
  }
});

test("an unsupported platform is refused rather than given a fallback", () => {
  type Platform = Parameters<typeof resolveLocalCacheRoot>[0]["platform"];
  assert.throws(() =>
    resolveLocalCacheRoot({
      platform: "freebsd" as Platform,
      home: "/home/ada",
      xdgCacheHome: "/var/cache/ada",
      localAppData: "C:\\Users\\ada\\AppData\\Local",
    }),
  );
});

test("valid Unicode, including a literal replacement character, is preserved", () => {
  const name = "Ada \uFFFD \u{1F338}";
  assert.equal(
    resolveLocalCacheRoot({ platform: "linux", home: `/home/${name}` }),
    `/home/${name}/.cache/living-colors/registry-v1`,
  );
  assert.equal(
    resolveLocalCacheRoot({
      platform: "win32",
      home: "C:\\Users\\ada",
      localAppData: `D:\\${name}\\Local`,
    }),
    `D:\\${name}\\Local\\living-colors\\registry-v1`,
  );
});
