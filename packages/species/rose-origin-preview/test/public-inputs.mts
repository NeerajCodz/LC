/** Offline, fail-closed setup for exact public Rose inputs. No fetch or install. */
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  chmodSync,
  closeSync,
  constants,
  lstatSync,
  mkdirSync,
  openSync,
  readFileSync,
  readdirSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { dirname, isAbsolute, posix, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

export const publicBase = "b4fe287079f7e68c0b46d20aff09350c1c73fee9";
export const publicInputs = Object.freeze([
  Object.freeze({
    commit: "80ebe6ab172f152fc0486e2028834d9051b38ac1",
    path: "packages/species/rose-head-layout-preview",
    tree: "8a61b9961fbcf922ff720a80fbe0e3fd3711c0d9",
  }),
  Object.freeze({
    commit: "9b2d0cf736823638fbdde56f858f511928ec69ce",
    path: "packages/species/rose-stem-preview",
    tree: "10236b4f0ef98c48592063ab2ffd5ba090f91c81",
  }),
  Object.freeze({
    commit: "99ded23db97254ce07a0bc1f7d800f035794682a",
    path: "packages/species/rose-calyx-preview",
    tree: "682f62723e72b34ef5f8486690cd2af7aab7d86f",
  }),
] as const);
const own = "packages/species/rose-origin-preview/";
const noticePath = "THIRD_PARTY_NOTICES.md";
const noticeBlob = "6dd97fadc440de27e53d71ee02924678a79b650d";
type Node = {
  path: string;
  mode: "040000" | "100644";
  kind: "tree" | "blob";
  sha: string;
  bytes: Buffer;
};
type Plan = { path: string; nodes: Node[] };
const rootHere = resolve(
  dirname(fileURLToPath(import.meta.url)),
  "../../../..",
);
function git(root: string, ...args: string[]): Buffer {
  return execFileSync("git", ["--no-replace-objects", ...args], {
    cwd: root,
    maxBuffer: 16 * 1024 * 1024,
    stdio: ["ignore", "pipe", "pipe"],
    env: { ...process.env, GIT_NO_LAZY_FETCH: "1", GIT_TERMINAL_PROMPT: "0" },
  });
}
const text = (root: string, ...args: string[]) =>
  git(root, ...args)
    .toString("utf8")
    .trim();
function object(
  root: string,
  kind: "blob" | "tree" | "commit",
  sha: string,
): Buffer {
  assert.match(sha, /^[0-9a-f]{40}$/, "exact SHA-1 object required");
  let bytes: Buffer;
  try {
    bytes = git(root, "cat-file", kind, sha);
  } catch {
    throw new Error(
      `missing exact public ${kind} ${sha}; fetch the documented pin explicitly before setup`,
    );
  }
  assert.equal(
    createHash("sha1")
      .update(`${kind} ${bytes.length}\0`)
      .update(bytes)
      .digest("hex"),
    sha,
    `immutable ${kind} SHA mismatch`,
  );
  return bytes;
}
function canonical(path: string) {
  assert.ok(
    path.length > 0 &&
      !isAbsolute(path) &&
      posix.normalize(path) === path &&
      !path.includes("\\"),
    "canonical relative path required",
  );
  assert.ok(
    path
      .split("/")
      .every(
        (part) =>
          /^[A-Za-z0-9_.-]+$/.test(part) && ![".", "..", ".git"].includes(part),
      ),
    `noncanonical path ${path}`,
  );
  return path;
}
function stat(path: string) {
  try {
    return lstatSync(path);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return undefined;
    throw error;
  }
}
function safePath(root: string, path: string, allowMissing: boolean) {
  canonical(path);
  let current = root;
  for (const part of path.split("/")) {
    current = resolve(current, part);
    assert.ok(current.startsWith(root + sep), "path escapes repository");
    const entry = stat(current);
    if (!entry) {
      assert.ok(allowMissing, `missing required path ${path}`);
      continue;
    }
    assert.ok(!entry.isSymbolicLink(), `symlink refused at ${path}`);
    if (current !== resolve(root, path))
      assert.ok(entry.isDirectory(), `non-directory ancestor of ${path}`);
  }
  return current;
}
function checkRoot(root: string) {
  root = resolve(root);
  assert.equal(
    realpathSync(root),
    root,
    "repository root must be canonical without symlinks",
  );
  assert.equal(
    resolve(text(root, "rev-parse", "--show-toplevel")),
    root,
    "setup target must be its repository/worktree root",
  );
  object(root, "commit", publicBase);
  assert.equal(
    text(root, "rev-parse", `${publicBase}^{tree}`),
    "941be4d93bce81ea7466761b67803a9dc0abb083",
  );
  git(root, "merge-base", "--is-ancestor", publicBase, "HEAD");
  for (const args of [
    ["diff", "--name-only", publicBase, "HEAD"],
    ["diff", "--name-only", "HEAD"],
  ]) {
    for (const file of text(root, ...args)
      .split("\n")
      .filter(Boolean))
      assert.ok(
        file.startsWith(own),
        `tracked change outside origin scope: ${file}`,
      );
  }
  return root;
}
function readPlan(
  root: string,
  commit: string,
  path: string,
  tree: string,
): Plan {
  canonical(path);
  object(root, "commit", commit);
  assert.equal(
    text(root, "rev-parse", `${commit}:${path}`),
    tree,
    `wrong public subtree ${path}`,
  );
  object(root, "tree", tree);
  const paths = new Set<string>();
  const nodes = git(root, "ls-tree", "-r", "-t", "-z", tree)
    .toString("utf8")
    .split("\0")
    .filter(Boolean)
    .map((record) => {
      const match = /^(040000|100644) (tree|blob) ([0-9a-f]{40})\t(.+)$/.exec(
        record,
      );
      assert.ok(match, `non-regular mode/type in ${path}`);
      const [, mode, kind, sha, file] = match;
      canonical(file);
      assert.equal(
        mode,
        kind === "tree" ? "040000" : "100644",
        "invalid regular mode",
      );
      assert.ok(!paths.has(file), `duplicate path ${file}`);
      paths.add(file);
      return {
        path: file,
        mode: mode as Node["mode"],
        kind: kind as Node["kind"],
        sha,
        bytes: object(root, kind as Node["kind"], sha),
      };
    });
  assert.ok(
    nodes.some((node) => node.kind === "blob"),
    `empty subtree ${path}`,
  );
  return { path, nodes };
}
function plans(root: string) {
  const result = publicInputs.map((input) =>
    readPlan(root, input.commit, input.path, input.tree),
  );
  const notice = result[2].nodes.find((node) => node.path === noticePath);
  assert.ok(
    notice && notice.kind === "blob",
    "missing required Three.js r185 notice in immutable public subtree",
  );
  assert.equal(notice.sha, noticeBlob, "wrong immutable Three.js r185 notice");
  return result;
}
function inventory(root: string, path: string): string[] {
  const base = safePath(root, path, false);
  assert.ok(stat(base)?.isDirectory(), `not a directory: ${path}`);
  const entries: string[] = [];
  const walk = (dir: string, prefix: string) => {
    for (const name of readdirSync(dir)) {
      const relative = prefix + name;
      canonical(relative);
      const file = resolve(dir, name),
        entry = lstatSync(file);
      assert.ok(
        !entry.isSymbolicLink(),
        `symlink refused: ${path}/${relative}`,
      );
      assert.ok(
        entry.isDirectory() || entry.isFile(),
        `non-regular file: ${path}/${relative}`,
      );
      entries.push(relative);
      if (entry.isDirectory()) walk(file, relative + "/");
    }
  };
  walk(base, "");
  return entries.sort();
}
function verifyPlan(root: string, plan: Plan) {
  assert.equal(
    text(root, "ls-files", "--stage", "--", plan.path),
    "",
    `dependency must remain untracked: ${plan.path}`,
  );
  const actual = inventory(root, plan.path),
    expected = plan.nodes.map((node) => node.path).sort();
  for (const file of expected)
    assert.ok(
      actual.includes(file),
      `missing required path ${plan.path}/${file}`,
    );
  assert.deepEqual(actual, expected, `unexpected inventory in ${plan.path}`);
  for (const node of plan.nodes) {
    const file = safePath(root, `${plan.path}/${node.path}`, false),
      entry = lstatSync(file);
    if (node.kind === "tree") {
      assert.ok(entry.isDirectory(), `wrong tree mode ${node.path}`);
      continue;
    }
    assert.ok(entry.isFile(), `non-regular blob ${node.path}`);
    assert.equal(
      entry.mode & 0o7777,
      0o644,
      `wrong regular file mode ${node.path}`,
    );
    const bytes = readFileSync(file);
    assert.equal(
      createHash("sha1")
        .update(`blob ${bytes.length}\0`)
        .update(bytes)
        .digest("hex"),
      node.sha,
      `blob byte drift ${plan.path}/${node.path}`,
    );
    assert.ok(bytes.equals(node.bytes), `exact bytes differ ${node.path}`);
  }
}
export function verifyPublicBase(root: string = rootHere) {
  root = checkRoot(root);
  const base604 = "160cad2096777bc6b31041a3693b259814c11b2e";
  object(root, "commit", base604);
  git(root, "merge-base", "--is-ancestor", base604, publicBase);
  assert.equal(
    text(root, "rev-parse", `${base604}^{tree}`),
    "c0063cc87b994f7c97b281d0391da3401dcd2523",
  );
  assert.equal(
    text(
      root,
      "rev-parse",
      `${publicBase}:packages/geometry/src/rose/legacy-shell-preview`,
    ),
    "4fddd8f6b556cef97ceb941cb54330e9c8089d41",
  );
  const runtime = "packages/geometry/src/rose/legacy-shell-preview/index.ts";
  const expected = object(
    root,
    "blob",
    "0d5b82540705f27f29581d294acf59d5868e69c1",
  );
  assert.equal(
    text(root, "rev-parse", `${publicBase}:${runtime}`),
    "0d5b82540705f27f29581d294acf59d5868e69c1",
  );
  assert.ok(
    readFileSync(safePath(root, runtime, false)).equals(expected),
    "committed #612 runtime drift",
  );
  return root;
}
export function verifyPublicInputs(root: string = rootHere) {
  root = verifyPublicBase(root);
  for (const plan of plans(root)) verifyPlan(root, plan);
  return publicInputs.map((input) => ({
    path: input.path,
    commit: input.commit,
    tree: input.tree,
  }));
}
export function materializePublicInputs(root: string = rootHere) {
  root = verifyPublicBase(root);
  const checked = plans(root);
  // Complete immutable preflight before creating any dependency destination.
  for (const plan of checked) {
    assert.equal(
      text(root, "ls-files", "--stage", "--", plan.path),
      "",
      `dependency path is tracked: ${plan.path}`,
    );
    const target = safePath(root, plan.path, true);
    assert.ok(
      !stat(target),
      `destination must be absent; exists: ${plan.path}`,
    );
  }
  const created: string[] = [];
  try {
    for (const plan of checked) {
      const target = safePath(root, plan.path, true);
      mkdirSync(dirname(target), { recursive: true });
      safePath(root, plan.path, true);
      mkdirSync(target);
      created.push(target);
      for (const node of plan.nodes) {
        const relative = `${plan.path}/${node.path}`,
          file = safePath(root, relative, true);
        if (node.kind === "tree") {
          mkdirSync(file);
          continue;
        }
        const fd = openSync(
          file,
          constants.O_WRONLY |
            constants.O_CREAT |
            constants.O_EXCL |
            constants.O_NOFOLLOW,
          0o644,
        );
        try {
          writeFileSync(fd, node.bytes);
        } finally {
          closeSync(fd);
        }
        chmodSync(file, 0o644);
      }
      verifyPlan(root, plan);
    }
    return verifyPublicInputs(root);
  } catch (error) {
    for (const path of created.reverse())
      rmSync(path, { recursive: true, force: true });
    throw error;
  }
}
if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  const command = process.argv[2];
  assert.ok(
    command === "materialize" || command === "verify",
    "usage: node --experimental-strip-types public-inputs.mts materialize|verify",
  );
  const result =
    command === "materialize"
      ? materializePublicInputs()
      : verifyPublicInputs();
  console.log(
    `${command}: verified ${result.length} exact public subtrees, including the complete Three.js r185 notice; no network performed.`,
  );
}
