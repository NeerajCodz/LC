import test, { type TestContext } from "node:test";
import assert from "node:assert/strict";
import { audit } from "../check.mts";
import { fixture } from "./fixtures.mts";

const roseEntry = "src/rose/sdk-entry.mts";
const rosePath = `packages/species/${roseEntry}`;
const roseDirectory = "packages/species/src/rose";
const bridgePath = `${roseDirectory}/bridge.mjs`;

function speciesFixture(t: TestContext) {
  const f = fixture();
  t.after(f.cleanup);
  f.unit("species", [roseEntry]);
  return f;
}

function esmFixture(t: TestContext, source: string, module = "bridge.mjs") {
  const f = speciesFixture(t);
  Object.assign(f.manifest.compilerOptions, { allowJs: true });
  f.put(rosePath, `export { value } from "./${module}";`);
  f.put(`${roseDirectory}/${module}`, source);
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

test("species can follow an opted-in chain of portable ESM implementations", (t) => {
  const f = esmFixture(
    t,
    `import { step } from "./numeric.mjs"; export const value = step ** 2;`,
  );
  const numericPath = `${roseDirectory}/numeric.mjs`;
  f.put(numericPath, "export const step = 2;");
  const result = audit(f.root, f.manifest);
  assert.equal(result.status, "allow", JSON.stringify(result));
  assert.deepEqual(result.edges, [
    {
      from: rosePath,
      to: bridgePath,
      specifier: "./bridge.mjs",
      typeOnly: false,
    },
    {
      from: bridgePath,
      to: numericPath,
      specifier: "./numeric.mjs",
      typeOnly: false,
    },
  ]);
});

test("species cannot audit an .mjs implementation without opting in", (t) => {
  const f = speciesFixture(t);
  f.put(rosePath, `export { value } from "./bridge.mjs";`);
  f.put(bridgePath, "export const value = 1;");
  const result = audit(f.root, f.manifest);
  assert.equal(result.status, "incomplete", JSON.stringify(result));
});

test("the ESM opt-in does not admit a reachable .js implementation", (t) => {
  const f = esmFixture(t, "export const value = 1;", "bridge.js");
  const result = audit(f.root, f.manifest);
  assert.equal(result.status, "incomplete", JSON.stringify(result));
  assert(
    result.problems.some(
      (p) =>
        p.code === "unsupported-source" &&
        p.file === `${roseDirectory}/bridge.js`,
    ),
    JSON.stringify(result),
  );
});

test("an adjacent .d.mts cannot hide a host import in an .mjs implementation", (t) => {
  const f = esmFixture(t, `import "react"; export const value = 1;`);
  f.external("react");
  const declarationPath = `${roseDirectory}/bridge.d.mts`;
  f.put(declarationPath, "export declare const value: number;");
  const result = audit(f.root, f.manifest);
  assert.equal(result.status, "incomplete", JSON.stringify(result));
  assert(
    result.problems.some(
      (p) => p.code === "unresolved-import" && p.file === rosePath,
    ),
    JSON.stringify(result),
  );
  assert.deepEqual(result.edges, [
    {
      from: rosePath,
      to: declarationPath,
      specifier: "./bridge.mjs",
      typeOnly: false,
    },
  ]);
});

test("species cannot prove computed globalThis access in an .mjs implementation", (t) => {
  const f = esmFixture(t, "export const value = (key) => globalThis[key];");
  const result = audit(f.root, f.manifest);
  assert.equal(result.status, "incomplete", JSON.stringify(result));
  assert(
    result.problems.some(
      (p) => p.code === "unsupported-reference" && p.file === bridgePath,
    ),
    JSON.stringify(result),
  );
});

test("species rejects destructuring document from globalThis without DOM types", (t) => {
  const f = esmFixture(t, "export const { document: value } = globalThis;");
  assertSpeciesDenial(f, bridgePath);
});

for (const [kind, typeOnly, source] of [
  [
    "ESM import",
    false,
    `import { absent as alias } from "./numeric.mjs"; export const value = alias;`,
  ],
  [
    "JSDoc @import",
    true,
    [
      `/** @import { Absent as Alias } from "./numeric.mjs" */`,
      "/** @type {Alias | undefined} */",
      "export const value = undefined;",
    ].join("\n"),
  ],
] as const) {
  test(`species cannot pass an unresolved named alias from ${kind}`, (t) => {
    const f = esmFixture(t, source);
    const numericPath = `${roseDirectory}/numeric.mjs`;
    f.put(numericPath, "export const step = 2;");
    const result = audit(f.root, f.manifest);
    assert.equal(result.status, "incomplete", JSON.stringify(result));
    assert(
      result.edges.some(
        (edge) =>
          edge.from === bridgePath &&
          edge.to === numericPath &&
          edge.specifier === "./numeric.mjs" &&
          edge.typeOnly === typeOnly,
      ),
      JSON.stringify(result),
    );
    assert(
      result.problems.some(
        (p) => p.code === "unresolved-declaration" && p.file === bridgePath,
      ),
      JSON.stringify(result),
    );
  });
}

test("species denies lowercase intrinsic JSX in unchecked .mjs", (t) => {
  const f = esmFixture(t, "export const value = <div />;");
  assertSpeciesDenial(f, bridgePath);
});

test("species cannot prove a computed dynamic import in an .mjs implementation", (t) => {
  const f = esmFixture(
    t,
    "export const value = (specifier) => import(specifier);",
  );
  const result = audit(f.root, f.manifest);
  assert.equal(result.status, "incomplete", JSON.stringify(result));
  assert(
    result.problems.some(
      (p) => p.code === "unsupported-import" && p.file === bridgePath,
    ),
    JSON.stringify(result),
  );
});
