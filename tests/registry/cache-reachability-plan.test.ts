import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import {
  lstat,
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  realpath,
  rename,
  rm,
  symlink,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, sep } from "node:path";
import test, { type TestContext } from "node:test";
import { planCacheReachability } from "../../packages/registry/src/cache-reachability-plan.js";
import { createLocalObjectStore } from "../../packages/registry/src/local-object-store.js";

const markerName = ".registry-object-store";
const objectsName = "objects-v1";
const emptyPlan = {
  installedDigests: [],
  pinnedMasterDigests: [],
  maxEntries: 20,
};

async function tempParent(t: TestContext) {
  const parent = await mkdtemp(
    join(await realpath(tmpdir()), "lc-registry-reachability-"),
  );
  t.after(() => rm(parent, { recursive: true, force: true }));
  return parent;
}

type Fixture = {
  parent: string;
  root: string;
  objects: string;
  digests: string[];
};

async function createFixture(t: TestContext): Promise<Fixture> {
  const parent = await tempParent(t);
  const root = join(parent, "store");
  const objects = join(root, objectsName);
  const store = await createLocalObjectStore({ root, maxObjectBytes: 16 });
  const digests: string[] = [];
  for (const text of ["delta", "beta", "gamma", "alpha"]) {
    const bytes = Buffer.from(text);
    const sha256 = createHash("sha256").update(bytes).digest("hex");
    await store.put({ sha256, byteLength: bytes.length }, bytes);
    digests.push(sha256);
  }
  return { parent, root, objects, digests: digests.sort() };
}

async function snapshot(root: string, objects: string) {
  const rootEntries = (await readdir(root)).sort();
  const objectEntries = (await readdir(objects)).sort();
  const files = [
    join(root, markerName),
    ...objectEntries.map((digest) => join(objects, digest)),
  ];
  const identities = await Promise.all(
    [root, objects, ...files].map(async (path) => {
      const { dev, ino, mode, mtimeNs, ctimeNs } = await lstat(path, {
        bigint: true,
      });
      return { dev, ino, mode, mtimeNs, ctimeNs };
    }),
  );
  const bytes = await Promise.all(files.map((path) => readFile(path)));
  return { rootEntries, objectEntries, identities, bytes };
}

async function linkOrSkip(
  t: TestContext,
  target: string,
  path: string,
  type: "dir" | "file",
) {
  try {
    await symlink(
      target,
      path,
      type === "dir" && process.platform === "win32" ? "junction" : type,
    );
    return true;
  } catch (error) {
    const { code } = error as NodeJS.ErrnoException;
    if (
      code &&
      ["EACCES", "EPERM", "ENOSYS", "ENOTSUP", "EOPNOTSUPP"].includes(code)
    ) {
      t.skip(`host cannot create a ${type} link (${code})`);
      return false;
    }
    throw error;
  }
}

test("plans a sorted union of disjoint, duplicate roots without modifying store files", async (t) => {
  const { root, objects, digests } = await createFixture(t);
  const [first, second, third, fourth] = digests;
  const before = await snapshot(root, objects);

  assert.deepEqual(
    await planCacheReachability({
      ...emptyPlan,
      root,
      installedDigests: [fourth, first, fourth],
      pinnedMasterDigests: [third, third],
    }),
    { retained: [first, third, fourth], unreachable: [second] },
  );
  assert.deepEqual(await planCacheReachability({ ...emptyPlan, root }), {
    retained: [],
    unreachable: digests,
  });
  assert.deepEqual(await snapshot(root, objects), before);
});

test("refuses unowned, missing, non-directory, and aliased roots without claiming them", async (t) => {
  const { parent, root, objects } = await createFixture(t);
  const unowned = join(parent, "unowned");
  const missing = join(parent, "missing");
  const sentinel = join(unowned, "project-sentinel");
  const bytes = Buffer.from("not an object store");
  await mkdir(unowned);
  await writeFile(sentinel, bytes);
  const before = await snapshot(root, objects);

  for (const invalidRoot of [
    unowned,
    missing,
    sentinel,
    `${parent}${sep}.${sep}store`,
  ]) {
    await assert.rejects(
      planCacheReachability({ ...emptyPlan, root: invalidRoot }),
    );
  }
  assert.deepEqual((await readdir(parent)).sort(), ["store", "unowned"]);
  assert.deepEqual(await readdir(unowned), ["project-sentinel"]);
  assert.deepEqual(await readFile(sentinel), bytes);
  assert.deepEqual(await snapshot(root, objects), before);
});

test("refuses a missing retained digest from either source and rejects invalid keys", async (t) => {
  const { root, objects, digests } = await createFixture(t);
  const [digest] = digests;
  const absent = "0".repeat(64);
  const before = await snapshot(root, objects);
  for (const roots of [
    { installedDigests: [absent], pinnedMasterDigests: [digest] },
    { installedDigests: [digest], pinnedMasterDigests: [absent] },
    { installedDigests: [`./${digest}`] },
    { pinnedMasterDigests: [digest.toUpperCase()] },
  ]) {
    await assert.rejects(
      planCacheReachability({ ...emptyPlan, root, ...roots }),
    );
  }
  assert.deepEqual(await snapshot(root, objects), before);
});

test("refuses an over-budget inventory even when only one entry is unreachable", async (t) => {
  const { root, objects, digests } = await createFixture(t);
  const before = await snapshot(root, objects);
  await assert.rejects(
    planCacheReachability({
      ...emptyPlan,
      root,
      installedDigests: digests.slice(1),
      maxEntries: digests.length - 1,
    }),
  );
  assert.deepEqual(await snapshot(root, objects), before);
});

test("refuses unknown markers, entries, and object layouts", async (t) => {
  const cases: Record<string, (fixture: Fixture) => Promise<unknown>> = {
    "unknown marker version": ({ root }) =>
      writeFile(join(root, markerName), "lc-registry-object-store:v2\n"),
    "unknown root entry": ({ root }) => mkdir(join(root, "unknown")),
    "missing objects directory": ({ parent, objects }) =>
      rename(objects, join(parent, "displaced-objects")),
    "in-flight stage": ({ objects }) => mkdir(join(objects, ".stage-active")),
    "uppercase object key": ({ objects }) =>
      writeFile(join(objects, "A".repeat(64)), "unsafe entry"),
    "digest path is a directory": ({ objects }) =>
      mkdir(join(objects, "0".repeat(64))),
  };
  for (const [name, damage] of Object.entries(cases)) {
    await t.test(name, async (subtest) => {
      const fixture = await createFixture(subtest);
      await damage(fixture);
      await assert.rejects(
        planCacheReachability({ ...emptyPlan, root: fixture.root }),
      );
    });
  }
});

test("refuses linked roots, ancestors, and object directories where supported", async (t) => {
  const { parent, root, objects, digests } = await createFixture(t);
  const container = join(parent, "container");
  const targetRoot = join(container, "store");
  const ancestorLink = join(parent, "ancestor-link");
  await mkdir(container);
  await rename(root, targetRoot);
  if (!(await linkOrSkip(t, targetRoot, root, "dir"))) return;
  assert.deepEqual((await readdir(objects)).sort(), digests);
  await assert.rejects(planCacheReachability({ ...emptyPlan, root }));
  if (!(await linkOrSkip(t, container, ancestorLink, "dir"))) return;
  await assert.rejects(
    planCacheReachability({ ...emptyPlan, root: join(ancestorLink, "store") }),
  );

  const targetObjects = join(parent, "outside-objects");
  const ownedObjects = join(targetRoot, objectsName);
  await rename(ownedObjects, targetObjects);
  if (!(await linkOrSkip(t, targetObjects, ownedObjects, "dir"))) return;
  const sentinel = join(targetObjects, digests[0]);
  const bytes = await readFile(sentinel);
  await assert.rejects(
    planCacheReachability({ ...emptyPlan, root: targetRoot }),
  );
  assert.deepEqual((await readdir(targetObjects)).sort(), digests);
  assert.deepEqual(await readFile(sentinel), bytes);
});

test("refuses marker and digest symlinks without modifying out-of-tree files where supported", async (t) => {
  const { parent, root, objects, digests } = await createFixture(t);
  const marker = join(root, markerName);
  const outsideMarker = join(parent, "outside-marker");
  await rename(marker, outsideMarker);
  if (!(await linkOrSkip(t, outsideMarker, marker, "file"))) return;
  const markerBytes = await readFile(outsideMarker);
  await assert.rejects(planCacheReachability({ ...emptyPlan, root }));
  assert.deepEqual(await readFile(outsideMarker), markerBytes);

  const objectRoot = join(parent, "other-store");
  await createLocalObjectStore({ root: objectRoot, maxObjectBytes: 16 });
  const sentinel = join(parent, "project-sentinel");
  const digest = digests[0];
  await rename(join(objects, digest), sentinel);
  const bytes = await readFile(sentinel);
  const object = join(objectRoot, objectsName, digest);
  if (!(await linkOrSkip(t, sentinel, object, "file"))) return;
  await assert.rejects(
    planCacheReachability({ ...emptyPlan, root: objectRoot }),
  );
  assert.deepEqual(await readFile(sentinel), bytes);
});
