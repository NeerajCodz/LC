import test, { type TestContext } from "node:test";
import assert from "node:assert/strict";
import { audit } from "../check.mts";
import { fixture } from "./fixtures.mts";

const roseEntry = "src/rose/sdk-entry.mts";
const rosePath = `packages/species/${roseEntry}`;

function speciesFixture(t: TestContext) {
  const f = fixture();
  t.after(f.cleanup);
  f.unit("species", [roseEntry]);
  return f;
}

function assertSpeciesDenial(f: ReturnType<typeof fixture>, file: string) {
  const result = audit(f.root, f.manifest);
  assert.equal(result.status, "deny", JSON.stringify(result));
  assert(
    result.violations.some(
      (v) => v.code === "nonportable-species" && v.file === file,
    ),
    JSON.stringify(result),
  );
}

test("species can reach public math without scanning an unseeded host sibling", (t) => {
  const f = speciesFixture(t);
  f.exported("math");
  f.external("react");
  f.put(rosePath, `export { value } from "@lc/math";`);
  f.put("packages/species/src/rose/preview.mts", `import "react";`);
  const result = audit(f.root, f.manifest);
  assert.equal(result.status, "allow", JSON.stringify(result));
});

test("species rejects a reachable runtime export from an owned host", (t) => {
  const f = speciesFixture(t);
  const relay = `${f.exported("geometry")}/index.ts`;
  f.exported("react");
  f.put(rosePath, `export { value } from "@lc/geometry";`);
  f.put(relay, `export { value } from "@lc/react";`);
  assertSpeciesDenial(f, relay);
});

test("species rejects a reachable type redirected to an owned host", (t) => {
  const f = speciesFixture(t);
  const relay = `${f.exported("geometry")}/index.ts`;
  const gpu = f.unit("gpu", []);
  f.put(`${gpu}/index.ts`, "export interface Surface { readonly id: number }");
  f.manifest.compilerOptions.paths["@fixture/surface"] = [`./${gpu}/index.ts`];
  f.put(rosePath, `export type { Surface } from "@lc/geometry";`);
  f.put(relay, `export type { Surface } from "@fixture/surface";`);
  assertSpeciesDenial(f, relay);
});

test("species rejects a resolved framework type outside the owned graph", (t) => {
  const f = speciesFixture(t);
  f.external("three");
  f.put(rosePath, `export type { Value } from "three";`);
  assertSpeciesDenial(f, rosePath);
});

test("species rejects reachable JSX without an explicit host import", (t) => {
  const f = speciesFixture(t);
  const view = "packages/species/src/rose/view.tsx";
  f.put(rosePath, `export { view } from "./view.js";`);
  f.put(view, "export const view = <>rose</>;");
  assertSpeciesDenial(f, view);
});

test("species rejects a DOM type reached through an owned ambient declaration", (t) => {
  const f = speciesFixture(t);
  const ambient = "packages/species/ambient";
  f.manifest.compilerOptions.lib.push("dom");
  f.manifest.compilerOptions.types.push(`./${ambient}`);
  f.put(
    `${ambient}/index.d.ts`,
    "declare interface Surface { readonly element: HTMLElement }",
  );
  f.put(rosePath, "export type RoseSurface = Surface;");
  assertSpeciesDenial(f, `${ambient}/index.d.ts`);
});

test("species rejects a resolved DOM global", (t) => {
  const f = speciesFixture(t);
  f.manifest.compilerOptions.lib.push("dom");
  f.put(rosePath, `export const document = globalThis["document"];`);
  assertSpeciesDenial(f, rosePath);
});

test("species rejects a bare Node builtin even with locally supplied typings", (t) => {
  const f = speciesFixture(t);
  const types = "packages/species/src/rose/path.d.ts";
  f.manifest.compilerOptions.paths.path = [`./${types}`];
  f.put(types, "export declare function join(...parts: string[]): string;");
  f.put(rosePath, `export { join } from "path";`);
  assertSpeciesDenial(f, rosePath);
});

test("species does not pass an unresolved node: import with no Node types", (t) => {
  const f = speciesFixture(t);
  f.put(rosePath, `export { join } from "node:path";`);
  const result = audit(f.root, f.manifest);
  assert.equal(result.status, "incomplete", JSON.stringify(result));
  assert(result.problems.some((p) => p.code === "unresolved-import"));
});
