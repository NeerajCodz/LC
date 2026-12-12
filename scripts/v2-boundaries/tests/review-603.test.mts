import test from "node:test";
import assert from "node:assert/strict";
import { audit } from "../check.mts";
import { fixture } from "./fixtures.mts";
import { symlinkSync } from "node:fs";
import path from "node:path";
const cases: Record<string, (f: ReturnType<typeof fixture>) => void> = {
  "side-effect-react-taxonomy": (f) => {
    const p = f.unit("taxonomy");
    f.external("react");
    f.put(`${p}/index.ts`, `import 'react'; export const value=1;`);
  },
  "star-type-reexport-react-taxonomy": (f) => {
    const p = f.unit("taxonomy");
    f.external("react");
    f.put(`${p}/index.ts`, `export type * from 'react';`);
  },
  "opaque-ambient-type": (f) => {
    const p = f.unit("core");
    f.manifest.compilerOptions.types.push("review-ambient");
    f.put(
      "node_modules/@types/review-ambient/package.json",
      '{"name":"@types/review-ambient","types":"index.d.ts"}',
    );
    f.put(
      "node_modules/@types/review-ambient/index.d.ts",
      "declare interface AmbientValue { readonly value: number }",
    );
    f.put(`${p}/index.ts`, "export type Value=AmbientValue;");
  },
  "opaque-ambient-type-with-dom-member": (f) => {
    const p = f.unit("core");
    f.manifest.compilerOptions.lib.push("dom");
    f.manifest.compilerOptions.types.push("review-ambient");
    f.put(
      "node_modules/@types/review-ambient/package.json",
      '{"name":"@types/review-ambient","types":"index.d.ts"}',
    );
    f.put(
      "node_modules/@types/review-ambient/index.d.ts",
      "declare interface AmbientValue { readonly canvas: HTMLCanvasElement }",
    );
    f.put(`${p}/index.ts`, "export type Value=AmbientValue;");
  },
  "esm-mts-import-type": (f) => {
    const p = f.unit("core", ["index.mts"]);
    f.external("three");
    f.manifest.compilerOptions.module = "NodeNext";
    f.manifest.compilerOptions.moduleResolution = "NodeNext";
    f.put(`${p}/index.mts`, `export type { Value } from 'three';`);
  },
  "cjs-cts-import-equals": (f) => {
    const p = f.unit("core", ["index.cts"]);
    f.manifest.compilerOptions.module = "NodeNext";
    f.manifest.compilerOptions.moduleResolution = "NodeNext";
    f.put(
      "node_modules/three/package.json",
      '{"name":"three","exports":{".":{"require":"./index.d.cts"}}}',
    );
    f.put(
      "node_modules/three/index.d.cts",
      "declare const value: number; export = value;",
    );
    f.put(`${p}/index.cts`, `import value=require('three'); export {value};`);
  },
  "cross-unit-symlink-relative": (f) => {
    const p = f.unit("core");
    f.unit("math", []);
    symlinkSync(
      path.join(f.root, "packages/math/index.ts"),
      path.join(f.root, p, "linked.ts"),
    );
    f.put(`${p}/index.ts`, `export {value} from './linked.js';`);
  },
  "invalid-module-pair": (f) => {
    f.unit("core");
    f.manifest.compilerOptions.module = "NodeNext";
  },
  "missing-explicit-types": (f) => {
    f.unit("core");
    Reflect.deleteProperty(f.manifest.compilerOptions, "types");
  },
  "missing-explicit-lib": (f) => {
    f.unit("core");
    Reflect.deleteProperty(f.manifest.compilerOptions, "lib");
  },
  "mixed-unresolved-and-forbidden": (f) => {
    const p = f.unit("core");
    f.external("three");
    f.put(
      `${p}/index.ts`,
      `import 'missing-package'; export {value} from 'three';`,
    );
  },
  "javascript-entry": (f) => {
    const p = f.unit("core", ["index.js"]);
    f.put(`${p}/index.js`, "export const value=1;");
  },
};

// Exact input constructions from independent PR #603 review 6274134243.
const expected: Record<string, [string, string]> = {
  "side-effect-react-taxonomy": ["resolved", "deny"],
  "star-type-reexport-react-taxonomy": ["resolved", "deny"],
  "opaque-ambient-type": ["resolved", "incomplete"],
  "opaque-ambient-type-with-dom-member": ["resolved", "incomplete"],
  "esm-mts-import-type": ["resolved", "deny"],
  "cjs-cts-import-equals": ["resolved", "deny"],
  "cross-unit-symlink-relative": ["incomplete", "incomplete"],
  "invalid-module-pair": ["invalid", "invalid"],
  "missing-explicit-types": ["invalid", "invalid"],
  "missing-explicit-lib": ["invalid", "invalid"],
  "mixed-unresolved-and-forbidden": ["incomplete", "incomplete"],
  "javascript-entry": ["invalid", "invalid"],
};
for (const [name, setup] of Object.entries(cases))
  test(`independent #603 control: ${name}`, () => {
    const f = fixture();
    try {
      setup(f);
      const control = audit(f.root, f.manifest, "resolve");
      const result = audit(f.root, f.manifest);
      assert.equal(control.status, expected[name][0], JSON.stringify(control));
      assert.equal(result.status, expected[name][1], JSON.stringify(result));
      if (name.startsWith("opaque-ambient")) {
        assert.equal(result.resolution, "complete");
        assert.equal(result.violations.length, 0);
        assert(result.problems.some((p) => p.code === "opaque-declaration"));
      }
    } finally {
      f.cleanup();
    }
  });

for (const host of [false, true])
  test(`owned ambient declaration provenance: ${host ? "resolved host" : "neutral"}`, () => {
    const f = fixture();
    const dir = f.unit("core");
    try {
      f.manifest.compilerOptions.types.push("./packages/core/ambient");
      if (host) f.manifest.compilerOptions.lib.push("dom");
      f.put(
        `${dir}/ambient/index.d.ts`,
        host
          ? "declare interface AmbientValue { readonly canvas: HTMLCanvasElement }"
          : "declare interface AmbientValue { readonly value:number }",
      );
      f.put(`${dir}/index.ts`, "export type Value=AmbientValue;");
      assert.equal(audit(f.root, f.manifest, "resolve").status, "resolved");
      const result = audit(f.root, f.manifest);
      assert.equal(
        result.status,
        host ? "deny" : "allow",
        JSON.stringify(result),
      );
      if (host)
        assert(result.violations.some((v) => v.code === "nonportable-core"));
    } finally {
      f.cleanup();
    }
  });
test("loaded but unreferenced opaque ambient package is not a dependency", () => {
  const f = fixture();
  try {
    cases["opaque-ambient-type-with-dom-member"](f);
    f.put("packages/core/index.ts", "export const value=1;");
    assert.equal(audit(f.root, f.manifest).status, "allow");
  } finally {
    f.cleanup();
  }
});
test("referenced ES standard-library declarations remain portable", () => {
  const f = fixture();
  const dir = f.unit("core");
  try {
    f.put(
      `${dir}/index.ts`,
      "export type Value=ReadonlyArray<Promise<number>>;",
    );
    assert.equal(audit(f.root, f.manifest).status, "allow");
  } finally {
    f.cleanup();
  }
});

test("opaque ambient files cannot impersonate a compiler standard library by filename", () => {
  const f = fixture();
  const dir = f.unit("core");
  try {
    f.manifest.compilerOptions.types.push("review-ambient");
    f.put(
      "node_modules/@types/review-ambient/package.json",
      '{"name":"@types/review-ambient","types":"lib.es2022.d.ts"}',
    );
    f.put(
      "node_modules/@types/review-ambient/lib.es2022.d.ts",
      "interface AmbientValue { value:number }",
    );
    f.put(`${dir}/index.ts`, "export type Value=AmbientValue;");
    const result = audit(f.root, f.manifest);
    assert.equal(result.status, "incomplete");
    assert(result.problems.some((p) => p.code === "opaque-declaration"));
  } finally {
    f.cleanup();
  }
});
test("merged standard-library symbols retain their opaque declaration provenance", () => {
  const f = fixture();
  const dir = f.unit("core");
  try {
    f.manifest.compilerOptions.types.push("review-ambient");
    f.put(
      "node_modules/@types/review-ambient/package.json",
      '{"name":"@types/review-ambient","types":"index.d.ts"}',
    );
    f.put(
      "node_modules/@types/review-ambient/index.d.ts",
      "interface ReadonlyArray<T> { readonly opaqueMember:number }",
    );
    f.put(`${dir}/index.ts`, "export type Value=ReadonlyArray<number>;");
    const result = audit(f.root, f.manifest);
    assert.equal(result.status, "incomplete");
    assert(result.problems.some((p) => p.code === "opaque-declaration"));
  } finally {
    f.cleanup();
  }
});
test("owned ambient provenance is followed across declaration files", () => {
  const f = fixture();
  const dir = f.unit("core");
  try {
    f.manifest.compilerOptions.lib.push("dom");
    f.manifest.compilerOptions.types.push(
      "./packages/core/ambient",
      "./packages/core/ambient/next",
    );
    f.put(
      `${dir}/ambient/index.d.ts`,
      "interface AmbientValue { value:OtherValue }",
    );
    f.put(
      `${dir}/ambient/next.d.ts`,
      "interface OtherValue { canvas: HTMLCanvasElement }",
    );
    f.put(`${dir}/index.ts`, "export type Value=AmbientValue;");
    const control = audit(f.root, f.manifest, "resolve");
    assert.equal(control.status, "resolved");
    const result = audit(f.root, f.manifest);
    assert.equal(result.status, "deny");
    assert(result.violations.some((v) => v.code === "nonportable-core"));
  } finally {
    f.cleanup();
  }
});
test("a side-effect package import does not make cross-unit ambient globals public exports", () => {
  const f = fixture();
  const dir = f.unit("core");
  f.exported("math");
  try {
    f.manifest.compilerOptions.types.push("./packages/math/ambient");
    f.put(
      "packages/math/ambient/index.d.ts",
      "interface AmbientValue { value:number }",
    );
    f.put(
      `${dir}/index.ts`,
      "import '@lc/math'; export type Value=AmbientValue;",
    );
    const control = audit(f.root, f.manifest, "resolve");
    assert.equal(control.status, "resolved");
    const result = audit(f.root, f.manifest);
    assert.equal(result.status, "incomplete");
    assert(
      result.problems.some((p) => p.code === "unproven-declaration-boundary"),
    );
  } finally {
    f.cleanup();
  }
});
