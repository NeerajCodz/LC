import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const exporter = fileURLToPath(
  new URL("../../export-flower-catalog.ts", import.meta.url),
);
const loader = import.meta.resolve("tsx");
const emitted = process.env.LC_TAX003_EMITTED_EXPORTER;
const exportCommand = emitted ? [emitted] : ["--import", loader, exporter];
const sort =
  "FLOWERS.sort((a, b) => FLOWER_TYPES.indexOf(a.type) - FLOWER_TYPES.indexOf(b.type));";
const typeList = 'export const FLOWER_TYPES = ["borage", "rose"] as const;';
const rose =
  '{ type: "rose", name: "Rose", latin: "Rosa", family: "Rosaceae" }';
const borage =
  '{ type: "borage", name: "Borage", latin: "Borago officinalis", family: "Boraginaceae" }';
const synthetic =
  '{ type: "fixture-new", name: "Fake specimen", latin: "Fixture only", family: "Fiction" }';
const catalog = `
import { FLOWER_TYPES, type FlowerType } from "./types";
import { PETAL_PALETTES } from "./palettes";
export const FLOWERS: FlowerInfo[] = [${rose}];
FLOWERS.push(${borage.replace(" }", ", color: PETAL_PALETTES.borage.body }")});
${sort}`;
const dispatcher = `
"use client";
import { Rose } from "./rose/Rose";
import { Borage } from "./borage/Borage";
const SPECIES = { rose: Rose, borage: Borage };
`;
const catalogPath = "dist/taxonomy/catalog.json";
const indexPath = "dist/taxonomy/authored-entrypoints.json";

function fixture({
  types = typeList,
  rows = catalog,
  registry = dispatcher,
  modules = {},
  omit = [],
  untrack = [],
} = {}) {
  const root = mkdtempSync(join(tmpdir(), "taxonomy-catalog-fixture-"));
  const put = (file, contents) => {
    mkdirSync(dirname(join(root, file)), { recursive: true });
    writeFileSync(join(root, file), contents);
  };
  const git = (...args) =>
    execFileSync("git", args, { cwd: root, stdio: ["ignore", "pipe", "pipe"] });
  const inputs = {
    "lib/flowers/types.ts": types,
    "lib/flowers/catalog.ts": rows,
    "lib/flowers/palettes.ts": 'throw new Error("palette executed");',
    "components/flowers/Flower.tsx": registry,
    "components/flowers/rose/Rose.tsx":
      'throw new Error("renderer executed"); export function Rose() {}',
    "components/flowers/borage/Borage.tsx":
      'throw new Error("renderer executed"); export function Borage() {}',
    ...modules,
  };
  try {
    git("init", "-q");
    Object.entries(inputs)
      .filter(([file]) => !omit.includes(file))
      .forEach(([file, contents]) => put(file, contents));
    git("add", "--", ".");
    for (const file of untrack) git("rm", "--cached", "--", file);
  } catch (error) {
    rmSync(root, { recursive: true, force: true });
    throw error;
  }
  return {
    root,
    close: () => rmSync(root, { recursive: true, force: true }),
    read: (file) => readFileSync(join(root, file), "utf8"),
    exists: (file) => existsSync(join(root, file)),
    put,
    git,
    run: (...args) =>
      spawnSync(process.execPath, [...exportCommand, ...args], {
        cwd: root,
        encoding: "utf8",
      }),
  };
}

function inFixture(options, verify) {
  const f = fixture(options);
  try {
    verify(f);
  } finally {
    f.close();
  }
}
function succeeds(result) {
  assert.equal(result.error, undefined);
  assert.equal(result.status, 0, result.stderr);
}
function fails(result, pattern) {
  assert.equal(result.error, undefined);
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, pattern);
}

test("reconciles functional catalog input and preserves ordered legacy metadata without executing it", () => {
  inFixture({}, (f) => {
    succeeds(f.run());
    assert.deepEqual(JSON.parse(f.read(catalogPath)), [
      {
        slug: "borage",
        name: "Borage",
        scientificName: "Borago officinalis",
        family: "Boraginaceae",
      },
      {
        slug: "rose",
        name: "Rose",
        scientificName: "Rosa",
        family: "Rosaceae",
      },
    ]);
    assert(!f.exists(indexPath));
  });
});

test("opt-in index resolves exact named, tracked legacy modules without importing them", () => {
  inFixture({}, (f) => {
    succeeds(f.run("--authored-entrypoints"));
    const first = f.read(indexPath);
    assert.deepEqual(JSON.parse(first), {
      schema: "lc-tax003-v1-authored-entrypoints/1",
      entries: [
        {
          slug: "borage",
          name: "Borage",
          scientificName: "Borago officinalis",
          family: "Boraginaceae",
          module: {
            path: "components/flowers/borage/Borage.tsx",
            exportName: "Borage",
          },
        },
        {
          slug: "rose",
          name: "Rose",
          scientificName: "Rosa",
          family: "Rosaceae",
          module: {
            path: "components/flowers/rose/Rose.tsx",
            exportName: "Rose",
          },
        },
      ],
    });
    succeeds(f.run("--authored-entrypoints"));
    assert.equal(f.read(indexPath), first);
    assert(!f.exists(catalogPath));
  });
});

test("duplicate, missing and unknown catalog input fails without replacing prior output", () => {
  const cases = [
    [
      { types: typeList.replace('"rose"', '"borage"') },
      /duplicate FLOWER_TYPES slug.*borage/i,
    ],
    [
      { rows: catalog.replace(sort, `FLOWERS.push(${rose});\n${sort}`) },
      /duplicate FLOWERS slug.*rose/i,
    ],
    [
      { types: typeList.replace('"rose"', '"fixture-new"') },
      /missing.*fixture-new.*unknown.*rose/i,
    ],
    [
      { types: typeList.replace('"rose"', '"rose", "fixture-new"') },
      /missing.*fixture-new/i,
    ],
    [
      { rows: catalog.replace(sort, `FLOWERS.push(${synthetic});\n${sort}`) },
      /unknown.*fixture-new/i,
    ],
  ];
  for (const [options, error] of cases) {
    inFixture(options, (f) => {
      f.put(catalogPath, "previous catalog");
      fails(f.run(), error);
      assert.equal(f.read(catalogPath), "previous catalog");
    });
  }
});

test("rejects source drift outside the static literal and top-level push grammar", () => {
  for (const [options, error] of [
    [
      { types: typeList.replace('"rose"', "unknownValue") },
      /FLOWER_TYPES.*string literal/i,
    ],
    [
      { rows: catalog.replace("FLOWERS.push", 'FLOWERS["push"]') },
      /unsupported.*FLOWERS/i,
    ],
    [
      {
        rows: catalog.replace(
          sort,
          `const alias = FLOWERS; alias.push(${synthetic});\n${sort}`,
        ),
      },
      /unsupported.*FLOWERS/i,
    ],
    [
      { rows: catalog.replace(sort, "FLOWERS.sort(() => 0);") },
      /unsupported.*sort/i,
    ],
    [
      { rows: catalog.replace("FLOWERS.push", "if (true) FLOWERS.push") },
      /unsupported.*FLOWERS/i,
    ],
    [
      { rows: catalog.replace('name: "Rose"', 'name: ["Rose"].join("")') },
      /name.*string literal/i,
    ],
    [
      { rows: catalog.replace('name: "Rose"', 'name: "Rose", name: "Other"') },
      /duplicate.*name/i,
    ],
    [
      { rows: catalog.replace('name: "Rose"', '...record, name: "Rose"') },
      /static property/i,
    ],
  ])
    inFixture(options, (f) => fails(f.run(), error));
});

test("a fully declared and wired new slug is detected rather than fixed to a historic count", () => {
  inFixture(
    {
      types: typeList.replace('"rose"', '"rose", "fixture-new"'),
      rows: catalog.replace(sort, `FLOWERS.push(${synthetic});\n${sort}`),
      registry: dispatcher
        .replace(
          "const SPECIES",
          'import { NewComponent as LocalNew } from "./fixture-new/NewComponent";\nconst SPECIES',
        )
        .replace("borage: Borage", 'borage: Borage, "fixture-new": LocalNew'),
      modules: {
        "components/flowers/fixture-new/NewComponent.tsx":
          "export function NewComponent() {}",
      },
    },
    (f) => {
      succeeds(f.run("--authored-entrypoints"));
      const { entries } = JSON.parse(f.read(indexPath));
      assert.equal(entries.length, 3);
      assert.deepEqual(entries[2].module, {
        path: "components/flowers/fixture-new/NewComponent.tsx",
        exportName: "NewComponent",
      });
    },
  );
});

test("fails missing, duplicate, cross-slug, untracked or wrong V1 export rather than inferring it", () => {
  for (const [options, error] of [
    [{ registry: dispatcher.replace("rose: Rose, ", "") }, /missing.*rose/i],
    [
      { registry: dispatcher.replace("rose: Rose", "rose: Rose, rose: Rose") },
      /duplicate.*rose/i,
    ],
    [
      { registry: dispatcher.replace("rose: Rose", "rose: Borage") },
      /rose.*same-slug/i,
    ],
    [
      { registry: dispatcher.replace("rose: Rose", "rose: unbound") },
      /rose.*named import/i,
    ],
    [
      {
        registry: dispatcher.replace(
          "borage: Borage",
          "borage: Borage, additional: Rose",
        ),
      },
      /unknown.*additional/i,
    ],
    [{ omit: ["components/flowers/rose/Rose.tsx"] }, /Rose\.tsx.*tracked/i],
    [{ untrack: ["components/flowers/rose/Rose.tsx"] }, /Rose\.tsx.*tracked/i],
    [
      {
        modules: {
          "components/flowers/rose/Rose.tsx":
            "export function RoseExpectedButWrong() {}",
        },
      },
      /Rose\.tsx.*named export.*Rose/i,
    ],
    [
      {
        modules: {
          "components/flowers/rose/Rose.tsx": "export type Rose = string;",
        },
      },
      /Rose\.tsx.*named export.*Rose/i,
    ],
    [
      { registry: dispatcher.replace("./rose/Rose", "./rose/../rose/Rose") },
      /rose.*same-slug/i,
    ],
  ]) {
    inFixture(options, (f) => {
      f.put(indexPath, "previous index");
      fails(f.run("--authored-entrypoints"), error);
      assert.equal(f.read(indexPath), "previous index");
    });
  }
});

test("does not accept untracked catalog inputs or a competing extensionless module", () => {
  const cases = [
    [{ untrack: ["components/flowers/Flower.tsx"] }, /Flower\.tsx.*tracked/i],
    [{ untrack: ["lib/flowers/types.ts"] }, /types\.ts.*tracked/i],
    [{ untrack: ["lib/flowers/catalog.ts"] }, /catalog\.ts.*tracked/i],
    [
      {
        modules: {
          "components/flowers/rose/Rose.ts": "export function Rose() {}",
        },
      },
      /Rose\.tsx.*ambiguous.*Rose\.ts/i,
    ],
  ];
  for (const [options, error] of cases) {
    inFixture(options, (f) => fails(f.run("--authored-entrypoints"), error));
  }
});

test("requires one canonical FLOWER_TYPES import in both exporter modes", () => {
  const binding = 'import { FLOWER_TYPES, type FlowerType } from "./types";';
  for (const [rows, error] of [
    [catalog.replace(binding, ""), /missing.*FLOWER_TYPES.*import/i],
    [
      catalog.replace(binding, binding + "\n" + binding),
      /duplicate.*FLOWER_TYPES.*import/i,
    ],
  ]) {
    inFixture({ rows }, (f) => {
      for (const args of [[], ["--authored-entrypoints"]]) {
        const output = args.length ? indexPath : catalogPath;
        f.put(output, "previous");
        fails(f.run(...args), error);
        assert.equal(f.read(output), "previous");
      }
    });
  }
});

test("requires exactly one palette binding only when the source reads it", () => {
  const binding = 'import { PETAL_PALETTES } from "./palettes";';
  const literal = catalog.replace("PETAL_PALETTES.borage.body", '"#abcdef"');
  for (const [rows, error] of [
    [catalog.replace(binding, ""), /missing.*PETAL_PALETTES.*import/i],
    [
      catalog.replace(binding, binding + "\n" + binding),
      /duplicate.*PETAL_PALETTES.*import/i,
    ],
    [literal, /unused.*PETAL_PALETTES.*import/i],
  ]) {
    inFixture({ rows }, (f) => {
      fails(f.run(), error);
      fails(f.run("--authored-entrypoints"), error);
    });
  }
  inFixture(
    { rows: literal.replace(binding, ""), omit: ["lib/flowers/palettes.ts"] },
    (f) => {
      succeeds(f.run());
      succeeds(f.run("--authored-entrypoints"));
    },
  );
});

test("requires exactly one concrete named export, not two implementations", () => {
  const path = "components/flowers/rose/Rose.tsx";
  for (const text of [
    "export function Rose() {} export function Rose() {}",
    "export function Rose() {} export const Rose = 42;",
    "export const Rose = 42, Rose = 43;",
  ]) {
    inFixture({ modules: { [path]: text } }, (f) => {
      fails(
        f.run("--authored-entrypoints"),
        /Rose\.tsx.*duplicate.*named export.*Rose/i,
      );
    });
  }
  inFixture(
    {
      modules: {
        [path]:
          "export function Rose(value: string): void; export function Rose(value: string) {}",
      },
    },
    (f) => {
      succeeds(f.run("--authored-entrypoints"));
    },
  );
});

test("Git intent-to-add and empty staged contents do not constitute tracked source evidence", () => {
  const path = "components/flowers/rose/Rose.tsx";
  inFixture({ untrack: [path] }, (f) => {
    f.git("add", "-N", "--", path);
    assert.match(
      f.git("ls-files", "--stage", "--", path).toString(),
      / 0\t.*Rose\.tsx/,
    );
    fails(
      f.run("--authored-entrypoints"),
      /Rose\.tsx.*nonempty.*Git.*tracked/i,
    );
  });
  inFixture({}, (f) => {
    f.put(path, "");
    f.git("add", "--", path);
    f.put(path, "export function Rose() {}");
    fails(
      f.run("--authored-entrypoints"),
      /Rose\.tsx.*nonempty.*Git.*tracked/i,
    );
  });
});

test("rejects a checked dispatcher that the actual extensionless TS resolution shadows", () => {
  inFixture(
    {
      modules: { "components/flowers/Flower.ts": "export const Flower = 42;" },
    },
    (f) => {
      f.put(indexPath, "previous static registry");
      fails(
        f.run("--authored-entrypoints"),
        /Flower\.tsx.*ambiguous.*Flower\.ts/i,
      );
      assert.equal(f.read(indexPath), "previous static registry");
    },
  );
});

test("sole exporter can generate and byte-check the separate typed catalog without overwriting previous data", () => {
  inFixture({}, (f) => {
    const generated = "packages/taxonomy/src/generated/authored-catalog.ts";
    succeeds(f.run("--generate-authored-module"));
    const first = f.read(generated);
    assert.match(first, /export type AuthoredSlug/);
    assert.match(first, /components\/flowers\/rose\/Rose\.tsx/);
    assert(!/\bimport\s/.test(first));
    succeeds(f.run("--check-authored-module"));
    succeeds(f.run("--generate-authored-module"));
    assert.equal(f.read(generated), first);
    f.put(generated, first.replaceAll("\n", "\r\n"));
    fails(f.run("--check-authored-module"), /stale authored metadata/i);
    assert.notEqual(f.read(generated), first);
    assert(!f.exists(catalogPath));
    assert(!f.exists(indexPath));
  });
});

test("typed generation and checking reject padded or control-bearing metadata before output replacement", () => {
  const generated = "packages/taxonomy/src/generated/authored-catalog.ts";
  const modes = ["--generate-authored-module", "--check-authored-module"];
  for (const [field, value, expected] of [
    ["family", " Rosaceae ", /authored metadata family.*exact/i],
    ["family", "Rosa\nceae", /authored metadata family.*exact/i],
    ["name", "A\x7fB", /authored metadata name.*exact/i],
    ["latin", "\u00a0Rosa", /authored metadata scientificName.*exact/i],
    ["latin", "No\nName", /authored metadata scientificName.*exact/i],
  ]) {
    const rows = catalog.replace(
      `${field}: ${JSON.stringify(field === "family" ? "Rosaceae" : field === "name" ? "Rose" : "Rosa")}`,
      `${field}: ${JSON.stringify(value)}`,
    );
    inFixture({ rows }, (f) => {
      f.put(generated, "previous typed module");
      for (const mode of modes) {
        fails(f.run(mode), expected);
        assert.equal(f.read(generated), "previous typed module");
      }
    });
  }
  const unicodeLabel = 'Rósa "example"  family';
  inFixture(
    {
      rows: catalog.replace(
        'family: "Rosaceae"',
        `family: ${JSON.stringify(unicodeLabel)}, description: ${JSON.stringify("Multiline\ndescription remains valid")}`,
      ),
    },
    (f) => {
      succeeds(f.run(modes[0]));
      const text = f.read(generated);
      assert(text.includes(JSON.stringify(unicodeLabel)));
      assert(!text.includes("description remains valid"));
      succeeds(f.run(modes[1]));
    },
  );
});

test("typed outputs still require an exact named V1 binding before any replacement", () => {
  const registry = dispatcher.replace(
    "import { Rose }",
    'import { " Rose " as Rose }',
  );
  inFixture({ registry }, (f) => {
    const generated = "packages/taxonomy/src/generated/authored-catalog.ts";
    f.put(generated, "previous typed module");
    for (const mode of [
      "--generate-authored-module",
      "--check-authored-module",
    ]) {
      fails(f.run(mode), /Rose\.tsx.*named export/i);
      assert.equal(f.read(generated), "previous typed module");
    }
  });
});
