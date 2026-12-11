import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, rmSync } from "node:fs";
import path from "node:path";
import { audit } from "../check.mts";
import { fixture, fromPlan, type PlanCase } from "./fixtures.mts";

const plan = JSON.parse(
  readFileSync(new URL("./plan-577.json", import.meta.url), "utf8"),
) as { cases: PlanCase[] };
assert.equal(plan.cases.length, 33);
assert.equal(plan.cases.filter((c) => c.resolutionControl).length, 27);
for (const item of plan.cases) {
  test(`reviewed #577 ${item.id}: resolved inputs ${item.expect}`, () => {
    const f = fromPlan(item);
    try {
      const resolution = audit(f.root, f.manifest, "resolve");
      assert.equal(resolution.status, "resolved", JSON.stringify(resolution));
      const result = audit(f.root, f.manifest);
      assert.equal(result.status, item.expect, JSON.stringify(result));
      if (item.expectedPolicyClass)
        assert(
          result.violations.some(
            (v: { code: string }) => v.code === item.expectedPolicyClass,
          ),
          JSON.stringify(result),
        );
    } finally {
      f.cleanup();
    }
  });
}
test("missing forbidden module is incomplete, never a successful denial", () => {
  const f = fromPlan(plan.cases.find((c) => c.id === "three-direct")!);
  try {
    rmSync(path.join(f.root, "node_modules/three"), { recursive: true });
    const result = audit(f.root, f.manifest);
    assert.equal(result.status, "incomplete");
    assert.equal(result.resolution, "incomplete");
    assert.equal(result.violations.length, 0);
    assert(
      result.problems.some(
        (p: { code: string }) => p.code === "unresolved-import",
      ),
    );
  } finally {
    f.cleanup();
  }
});
test("local symbols with browser-like names are portable, not string-matched", () => {
  const f = fixture();
  const dir = f.unit("core");
  try {
    f.put(
      `${dir}/index.ts`,
      "class HTMLElement { readonly marker=1 }\nexport const value = new HTMLElement();",
    );
    assert.equal(audit(f.root, f.manifest).status, "allow");
  } finally {
    f.cleanup();
  }
});

for (const [name, source] of [
  ["re-export", `export { value } from 'three';`],
  ["import type expression", `export type Value = import('three').Value;`],
  [
    "literal dynamic import",
    `export async function value() { return import('three'); }`,
  ],
] as const)
  test(`${name} cannot bypass resolved host checks`, () => {
    const f = fixture();
    const dir = f.unit("core");
    f.external("three");
    try {
      f.put(`${dir}/index.ts`, source);
      const r = audit(f.root, f.manifest);
      assert.equal(r.status, "deny", JSON.stringify(r));
      assert(r.violations.some((v) => v.code === "nonportable-core"));
    } finally {
      f.cleanup();
    }
  });
for (const [name, source] of [
  [
    "computed dynamic import",
    `const target: string = 'three'; export const value = import(target);`,
  ],
  [
    "require call",
    `declare function require(name:string):unknown; export const value = require('three');`,
  ],
  ["eval call", `export const value = eval('import("three")');`],
  [
    "triple slash reference",
    '/// <reference path="./ambient.d.ts" />\nexport const value=1;',
  ],
] as const)
  test(`${name} is incomplete rather than silently allowed`, () => {
    const f = fixture();
    const dir = f.unit("core");
    try {
      f.put(`${dir}/index.ts`, source);
      f.put(`${dir}/ambient.d.ts`, "declare const synthetic: number;");
      assert.equal(audit(f.root, f.manifest).status, "incomplete");
    } finally {
      f.cleanup();
    }
  });
test("unexported package subpaths are resolution failures, not denials", () => {
  const f = fixture();
  const dir = f.unit("taxonomy");
  f.exported("core");
  f.put("packages/core/private.ts", "export const value=1;");
  try {
    f.put(`${dir}/index.ts`, `export { value } from '@lc/core/private';`);
    const r = audit(f.root, f.manifest);
    assert.equal(r.status, "incomplete");
    assert(r.problems.some((p) => p.code === "unresolved-import"));
    assert.equal(r.violations.length, 0);
  } finally {
    f.cleanup();
  }
});
test("unmodelled external declarations cannot prove portable implementation", () => {
  const f = fixture();
  const dir = f.unit("core");
  f.external("opaque");
  try {
    f.put(`${dir}/index.ts`, `export { value } from 'opaque';`);
    const r = audit(f.root, f.manifest);
    assert.equal(r.status, "incomplete");
    assert(r.problems.some((p) => p.code === "opaque-dependency"));
    assert.equal(r.resolution, "complete");
  } finally {
    f.cleanup();
  }
});
test("a paths mapping cannot impersonate a public package export", () => {
  const f = fixture();
  const dir = f.unit("taxonomy");
  f.exported("core");
  try {
    f.manifest.compilerOptions.paths["@lc/core"] = ["./packages/core/index.ts"];
    f.put(`${dir}/index.ts`, `export { value } from '@lc/core';`);
    const r = audit(f.root, f.manifest);
    assert.equal(r.status, "deny");
    assert(r.violations.some((v) => v.code === "package-boundary-escape"));
  } finally {
    f.cleanup();
  }
});
test("public cross-unit edges preserve origin neutrality transitively", () => {
  const f = fixture();
  const dir = f.unit("core");
  f.exported("math");
  f.external("three");
  try {
    f.put(`${dir}/index.ts`, `export { value } from '@lc/math';`);
    f.put("packages/math/index.ts", `export { value } from 'three';`);
    const r = audit(f.root, f.manifest);
    assert.equal(r.status, "deny");
    assert(
      r.violations.some(
        (v) => v.code === "nonportable-core" && v.detail.includes("core"),
      ),
    );
  } finally {
    f.cleanup();
  }
});
test("NodeNext respects real import-condition exports, not require branches", () => {
  const f = fixture();
  const dir = f.unit("core");
  f.exported("math");
  f.external("three");
  try {
    f.manifest.compilerOptions.module = "NodeNext";
    f.manifest.compilerOptions.moduleResolution = "NodeNext";
    f.put(`${dir}/index.ts`, `export { value } from '@lc/math';`);
    f.put("packages/math/import.ts", `export { value } from 'three';`);
    f.put("packages/math/require.ts", "export const value=1;");
    f.put(
      "packages/math/package.json",
      JSON.stringify({
        name: "@lc/math",
        type: "module",
        exports: { ".": { import: "./import.ts", require: "./require.ts" } },
      }),
    );
    const r = audit(f.root, f.manifest);
    assert.equal(r.status, "deny", JSON.stringify(r));
    assert(r.edges.some((e) => e.to === "packages/math/import.ts"));
    assert(!r.edges.some((e) => e.to === "packages/math/require.ts"));
  } finally {
    f.cleanup();
  }
});
test("unresolved ambient host names are incomplete, not a policy denial", () => {
  const f = fixture();
  const dir = f.unit("core");
  try {
    f.put(`${dir}/index.ts`, "export type Value = GPUDevice;");
    const r = audit(f.root, f.manifest);
    assert.equal(r.status, "incomplete");
    assert.equal(r.violations.length, 0);
  } finally {
    f.cleanup();
  }
});
test("ambient globalThis property resolves to its host declaration", () => {
  const f = fixture();
  const dir = f.unit("core");
  f.manifest.compilerOptions.lib.push("dom");
  try {
    f.put(`${dir}/index.ts`, "export const value=globalThis['document'];");
    const r = audit(f.root, f.manifest);
    assert.equal(r.status, "deny", JSON.stringify(r));
    assert(r.violations.some((v) => v.code === "nonportable-core"));
  } finally {
    f.cleanup();
  }
});
for (const [name, mutate] of [
  [
    "unknown fields",
    (m: ReturnType<typeof fixture>["manifest"]) =>
      Object.assign(m, { mode: "ignore" }),
  ],
  [
    "overlapping roots",
    (m: ReturnType<typeof fixture>["manifest"]) =>
      m.units.push({
        id: "other",
        role: "math",
        root: m.units[0].root,
        entries: [],
      }),
  ],
  [
    "path escape",
    (m: ReturnType<typeof fixture>["manifest"]) => {
      m.units[0].root = "../";
    },
  ],
  [
    "missing entry",
    (m: ReturnType<typeof fixture>["manifest"]) => {
      m.units[0].entries = ["missing.ts"];
    },
  ],
  [
    "sparse entries",
    (m: ReturnType<typeof fixture>["manifest"]) => {
      m.units[0].entries.length = 2;
    },
  ],
  [
    "unsupported resolution",
    (m: ReturnType<typeof fixture>["manifest"]) => {
      m.compilerOptions.moduleResolution = "Classic";
    },
  ],
] as const)
  test(`invalid manifest: ${name}`, () => {
    const f = fixture();
    f.unit("core");
    try {
      mutate(f.manifest);
      assert.equal(audit(f.root, f.manifest).status, "invalid");
    } finally {
      f.cleanup();
    }
  });
test("input accessors are rejected without invocation", () => {
  const f = fixture();
  f.unit("core");
  let called = false;
  try {
    Object.defineProperty(f.manifest, "units", {
      get() {
        called = true;
        throw Error("unexpected");
      },
      enumerable: true,
    });
    assert.equal(audit(f.root, f.manifest).status, "invalid");
    assert.equal(called, false);
  } finally {
    f.cleanup();
  }
});
test("missing Blender bytes are inconclusive even when authorization is denied", () => {
  const f = fromPlan(plan.cases.find((c) => c.id === "master-rights")!);
  try {
    rmSync(path.join(f.root, "assets/sidecar.bin"));
    const r = audit(f.root, f.manifest);
    assert.equal(r.status, "incomplete");
    assert.equal(r.violations.length, 0);
  } finally {
    f.cleanup();
  }
});
test("implicit JSX fragments cannot hide host syntax in portable core", () => {
  const f = fixture();
  f.unit("core", ["index.tsx"]);
  try {
    f.put("packages/core/index.tsx", "export const value=<>host</>;");
    const r = audit(f.root, f.manifest);
    assert.equal(r.status, "deny", JSON.stringify(r));
    assert(r.violations.some((v) => v.code === "nonportable-core"));
  } finally {
    f.cleanup();
  }
});
test("ambient module declarations are inconclusive instead of inventing dependency resolution", () => {
  const f = fixture();
  const dir = f.unit("core");
  try {
    f.put(
      `${dir}/index.ts`,
      `declare module 'opaque' { export const value:number }`,
    );
    const r = audit(f.root, f.manifest);
    assert.equal(r.status, "incomplete");
    assert(r.problems.some((p) => p.code === "unsupported-reference"));
  } finally {
    f.cleanup();
  }
});
test("taxonomy stays host-independent for React as well as Three", () => {
  const f = fixture();
  const dir = f.unit("taxonomy");
  f.external("react");
  try {
    f.put(`${dir}/index.ts`, `export { value } from 'react';`);
    const r = audit(f.root, f.manifest);
    assert.equal(r.status, "deny", JSON.stringify(r));
    assert(r.violations.some((v) => v.code === "renderer-in-taxonomy"));
  } finally {
    f.cleanup();
  }
});
for (const directive of ["@ts-nocheck", "@ts-ignore", "@ts-expect-error"])
  test(`${directive} cannot turn missing host types into clean evidence`, () => {
    const f = fixture();
    const dir = f.unit("core");
    try {
      f.put(
        `${dir}/index.ts`,
        `// ${directive}\nexport type Value = GPUDevice;`,
      );
      const r = audit(f.root, f.manifest);
      assert.equal(r.status, "incomplete", JSON.stringify(r));
      assert(r.problems.some((p) => p.code === "unsupported-suppression"));
    } finally {
      f.cleanup();
    }
  });
test("inline type-only import/export edges are reported accurately", () => {
  const f = fixture();
  const dir = f.unit("core");
  f.external("three");
  try {
    f.put(
      `${dir}/index.ts`,
      `import { type Value } from 'three';\nexport { type Value as ReExported } from 'three';\nexport type Local = Value;`,
    );
    const r = audit(f.root, f.manifest);
    assert.equal(r.status, "deny");
    assert.equal(r.edges.length, 2);
    assert(r.edges.every((e) => e.typeOnly));
  } finally {
    f.cleanup();
  }
});
