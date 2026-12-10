import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  writeFileSync,
  symlinkSync,
  rmSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

export interface PlanCase {
  id: string;
  owner: string;
  kind: string;
  chain?: string[];
  inputs?: string[];
  expect: string;
  expectedPolicyClass?: string;
  resolutionControl?: { id: string; mode: string; expect: string };
}
export function fixture() {
  const root = mkdtempSync(path.join(tmpdir(), "lc-boundary-"));
  const put = (name: string, contents: string) => {
    mkdirSync(path.dirname(path.join(root, name)), { recursive: true });
    writeFileSync(path.join(root, name), contents);
  };
  put("package.json", JSON.stringify({ private: true, type: "module" }));
  const manifest = {
    version: 1,
    units: [] as {
      id: string;
      role: string;
      root: string;
      entries: string[];
    }[],
    compilerOptions: {
      module: "ESNext",
      moduleResolution: "Bundler",
      target: "ES2022",
      lib: ["es2022"],
      types: [] as string[],
      paths: {} as Record<string, string[]>,
    },
    blenderInputs: [] as {
      owner: string;
      snapshot: { path: string; version: string };
      sidecars: { path: string; authorization: string; evidence?: string }[];
    }[],
  };
  const unit = (id: string, entries = ["index.ts"]) => {
    const existing = manifest.units.find((x) => x.id === id);
    if (existing) return existing.root;
    const dir =
      id === "web"
        ? "apps/web"
        : ["blender", "compiler"].includes(id)
          ? `pipelines/${id}`
          : `packages/${id}`;
    put(`${dir}/index.ts`, "export const value = 1;\n");
    manifest.units.push({ id, role: id, root: dir, entries });
    return dir;
  };
  const exported = (id: string, subpath = "") => {
    const dir = unit(id, []);
    const file = subpath ? `${subpath}.ts` : "index.ts";
    if (!existsSync(path.join(root, dir, file)))
      put(
        `${dir}/${file}`,
        "export const value = 1;\nexport interface Value { readonly fixture?: true }\n",
      );
    put(
      `${dir}/package.json`,
      JSON.stringify({
        name: `@lc/${id}`,
        private: true,
        type: "module",
        exports: {
          ".": "./index.ts",
          ...(subpath ? { [`./${subpath}`]: `./${file}` } : {}),
        },
      }),
    );
    mkdirSync(path.join(root, "node_modules/@lc"), { recursive: true });
    const link = path.join(root, `node_modules/@lc/${id}`);
    try {
      symlinkSync(path.join(root, dir), link, "dir");
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
    }
    return dir;
  };
  const external = (name: string, subpath = "") => {
    const dir = `node_modules/${name}`;
    const base = subpath || "index";
    put(
      `${dir}/package.json`,
      JSON.stringify({
        name,
        version: "0.0.0-synthetic",
        type: "module",
        exports: {
          [subpath ? `./${subpath}` : "."]: {
            types: `./${base}.d.mts`,
            default: `./${base}.mjs`,
          },
        },
      }),
    );
    put(
      `${dir}/${base}.d.mts`,
      "export const value: number;\nexport interface Value { readonly fixture?: true }\n",
    );
    put(`${dir}/${base}.mjs`, "export const value = 1;\n");
  };
  return {
    root,
    put,
    manifest,
    unit,
    exported,
    external,
    cleanup: () => rmSync(root, { recursive: true, force: true }),
  };
}

// Construct real synthetic module graphs, never mock TypeScript resolution or the checker.
// @lc names here are fixture-local export maps, not LC's promised/public exports.
export function fromPlan(item: PlanCase) {
  const f = fixture();
  let dir = f.unit(
    item.owner,
    item.kind === "blender-inputs" ? [] : ["index.ts"],
  );
  let file = `${dir}/index.ts`;
  if (item.kind === "blender-inputs") {
    f.put("assets/snapshot.json", '{"fixture":true}');
    f.put("assets/sidecar.bin", "synthetic fixture bytes");
    f.manifest.blenderInputs.push({
      owner: item.owner,
      snapshot: { path: "assets/snapshot.json", version: "synthetic-v1" },
      sidecars: [
        {
          path: "assets/sidecar.bin",
          authorization: item.id === "master" ? "authorized" : "unverified",
          evidence: "synthetic test attestation, not a license grant",
        },
      ],
    });
    return f;
  }
  for (const raw of item.chain ?? []) {
    const typeOnly = raw.startsWith("type:");
    const spec = typeOnly ? raw.slice(5) : raw;
    if (spec.startsWith("global:")) {
      const symbol = spec.slice(7);
      if (symbol === "GPUDevice") {
        f.put(
          "node_modules/@webgpu/types/package.json",
          '{"name":"@webgpu/types","types":"index.d.ts"}',
        );
        f.put(
          "node_modules/@webgpu/types/index.d.ts",
          "declare class GPUDevice { readonly synthetic: true }\n",
        );
        f.manifest.compilerOptions.types.push("@webgpu/types");
      } else {
        f.manifest.compilerOptions.lib.push("dom");
      }
      f.put(
        file,
        typeOnly
          ? `export type Value = ${symbol};\n`
          : `export const value = ${symbol};\n`,
      );
      continue;
    }
    let importPath: string;
    let nextFile: string | undefined;
    if (spec === "local:bridge") {
      importPath = "./bridge.js";
      nextFile = `${dir}/bridge.ts`;
      f.put(nextFile, "export const value=1;");
    } else if (spec.startsWith("@lc/")) {
      const [id, subpath] = spec.slice(4).split("/");
      dir = f.exported(id, subpath);
      importPath = spec;
      nextFile = `${dir}/${subpath || "index"}.ts`;
    } else if (spec === "app:web") {
      dir = f.exported("web");
      importPath = "@lc/web";
      nextFile = `${dir}/index.ts`;
    } else if (spec === "app:web/Flower.tsx") {
      dir = f.unit("web", []);
      nextFile = `${dir}/Flower.tsx`;
      f.put(nextFile, "export const value=1;");
      importPath = "../../apps/web/Flower";
    } else if (spec.startsWith("@/")) {
      dir = f.unit("web", []);
      nextFile = `${dir}/${spec.slice(2)}.ts`;
      f.put(nextFile, "export const value=1;");
      f.manifest.compilerOptions.paths["@/*"] = ["./apps/web/*"];
      importPath = spec;
    } else if (spec.startsWith("../../")) {
      dir = f.unit("web", []);
      nextFile = `${dir}/app/page.ts`;
      f.put(nextFile, "export const value=1;");
      importPath = spec;
    } else {
      const [name, subpath] = spec.split("/");
      f.external(name, subpath);
      importPath = spec;
    }
    f.put(
      file,
      typeOnly
        ? `import type { Value } from ${JSON.stringify(importPath)};\nexport type Imported = Value;\n`
        : `import { value as dependency } from ${JSON.stringify(importPath)};\nvoid dependency;\nexport const value = 1;\n`,
    );
    if (nextFile) file = nextFile;
  }
  return f;
}
