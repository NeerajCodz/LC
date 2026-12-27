/** Read the exact, already-local public inputs. The test never fetches. */
import { execFileSync, spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const revisions = {
  main: {
    sha: "d0d365e56b837539a27552d880d9fbaa3a5e09e8",
    label: "main baseline",
  },
  rose609: {
    sha: "80ebe6ab172f152fc0486e2028834d9051b38ac1",
    label: "public PR #609",
  },
} as const;
const root = fileURLToPath(new URL("../../", import.meta.url));
const options = {
  cwd: root,
  env: {
    ...process.env,
    GIT_NO_LAZY_FETCH: "1",
    GIT_NO_REPLACE_OBJECTS: "1",
    GIT_ALLOW_PROTOCOL: "",
  },
};
const setup =
  "See tests/geometry-adaptive/README.md to provision the exact pins; this test never fetches.";

export function assertPinnedCommits(): void {
  for (const { sha, label } of Object.values(revisions)) {
    const check = spawnSync("git", ["cat-file", "-e", sha + "^{commit}"], {
      ...options,
      stdio: "ignore",
    });
    if (check.error) {
      throw new Error(
        "GEO-006 needs Git to read the local source pins. " + setup,
        {
          cause: check.error,
        },
      );
    }
    if (check.status !== 0) {
      throw new Error(
        "GEO-006 missing local commit " + sha + " (" + label + "). " + setup,
      );
    }
  }
}

export function readPinnedBlob(
  which: keyof typeof revisions,
  path: string,
): Buffer {
  const object = revisions[which].sha + ":" + path;
  try {
    return execFileSync("git", ["show", object], {
      ...options,
      stdio: ["ignore", "pipe", "pipe"],
    });
  } catch (cause) {
    throw new Error(
      "GEO-006 cannot read local pinned source " + object + ". " + setup,
      { cause },
    );
  }
}

export const readWorktreeFile = (path: string) =>
  readFileSync(resolve(root, path));
