import { posix, win32 } from "node:path";

const cacheDirectory = "living-colors";
const cacheVersion = "registry-v1";
// In Unicode mode, this matches unpaired surrogates, not valid surrogate pairs.
const unpairedSurrogate = /[\uD800-\uDFFF]/u;
const windowsDeviceName =
  /^(?:CON|PRN|AUX|NUL|CONIN\$|CONOUT\$|(?:COM|LPT)[1-9¹²³]) *(?:\.|$)/i;

function requirePosixBase(base: string, field: string): string {
  if (
    typeof base !== "string" ||
    !posix.isAbsolute(base) ||
    /^\/+$/u.test(base) ||
    base.includes("\0") ||
    unpairedSurrogate.test(base) ||
    /(?:^|\/)\.{1,2}(?:\/|$)/u.test(base)
  ) {
    throw new TypeError(
      `${field} must be an absolute, non-root POSIX directory path with well-formed Unicode and no dot segments or NUL`,
    );
  }
  return base;
}

function requireWindowsBase(base: string | undefined): string {
  if (typeof base === "string" && !unpairedSurrogate.test(base)) {
    const anchor = win32.parse(base).root;
    const segments = base.slice(anchor.length).split(/[\\/]/);
    if (
      /^[a-z]:[\\/]$/i.test(anchor) &&
      segments.some(Boolean) &&
      !segments.some(
        (part) =>
          /[\u0000-\u001f:<>"|?*]/u.test(part) ||
          /[. ]$/u.test(part) ||
          windowsDeviceName.test(part),
      )
    ) {
      return base;
    }
  }
  throw new TypeError(
    "localAppData (LOCALAPPDATA) must be a fully qualified, non-root Windows directory path " +
      "starting with a drive letter, colon, and separator. Use well-formed Unicode and omit " +
      "dot segments, trailing dots or spaces in components, extra colons, other reserved characters, and device names.",
  );
}

/**
 * @internal Derive the cache path from the caller's platform directories, not
 * from the project root. This does not provision or change an installation,
 * verify drive locality, detect filesystem aliases or junctions, or establish
 * store ownership.
 */
export function resolveLocalCacheRoot({
  platform,
  home,
  xdgCacheHome,
  localAppData,
}: {
  platform: "linux" | "darwin" | "win32";
  home: string;
  xdgCacheHome?: string;
  localAppData?: string;
}): string {
  switch (platform) {
    case "linux":
      return xdgCacheHome === undefined
        ? posix.join(
            requirePosixBase(home, "home"),
            ".cache",
            cacheDirectory,
            cacheVersion,
          )
        : posix.join(
            requirePosixBase(xdgCacheHome, "xdgCacheHome (XDG_CACHE_HOME)"),
            cacheDirectory,
            cacheVersion,
          );
    case "darwin":
      return posix.join(
        requirePosixBase(home, "home"),
        "Library",
        "Caches",
        cacheDirectory,
        cacheVersion,
      );
    case "win32":
      return win32.join(
        requireWindowsBase(localAppData),
        cacheDirectory,
        cacheVersion,
      );
    default:
      throw new TypeError("platform must be linux, darwin, or win32");
  }
}
