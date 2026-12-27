import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { spawnSync } from "node:child_process";
import { generateTissueMaps, verifyTissueMaps, texelCenter } from "../scripts/tissue-maps.mjs";

const base = new URL("./evidence/tickets/MAT-002/", import.meta.url);
const load = (name: string) => JSON.parse(readFileSync(new URL(name, base), "utf8"));
const request = load("recipe.json");
const hash = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex");
const maps = (overrides = {}) => generateTissueMaps({ ...request, ...overrides });
type Bundle = ReturnType<typeof maps>;
const bytes = (result: Bundle, name: string, mip = 0) => result.copy(name, mip);
const view = (result: Bundle, name: string, mip = 0) => new DataView(bytes(result, name, mip).buffer);
const f32 = (result: Bundle, name: string, i = 0, mip = 0) =>
  view(result, name, mip).getFloat32(i * 4, true);

test("MAT-002 pins the unmodified V1 low/high-frequency texel-centre corpus", async () => {
  const baseline = load("legacy-field-diff.json");
  const path = new URL("../lib/gpu/tissue-fallback.ts", import.meta.url);
  const input = readFileSync(path, "utf8").replaceAll("\r\n", "\n");
  assert.equal(
    createHash("sha1")
      .update("blob " + Buffer.byteLength(input) + "\0" + input)
      .digest("hex"),
    baseline.gitBlob,
  );
  const { createTissueFallback } = await import(path.href);
  for (const [size, digest] of Object.entries(baseline.sha256BySize)) {
    assert.equal(hash(createTissueFallback(Number(size))), digest);
  }
  assert.throws(() => createTissueFallback(1025), RangeError);
});

test("MAT-002 centres use undeformed anatomical UV and tolerate neither padded nor fractional indices", () => {
  assert.deepEqual(texelCenter(0, 0, 1, 1), [0.5, 0.5]);
  assert.deepEqual(texelCenter(2, 4, 3, 7), [2.5 / 3, 4.5 / 7]);
  for (const args of [
    [-1, 0, 1, 1],
    [0, 1, 1, 1],
    [0, 0.5, 1, 1],
    [0, 0, Infinity, 4],
    [0, 0, 1, 0],
  ])
    assert.throws(() => texelCenter(args[0], args[1], args[2], args[3]));
});

test("MAT-002 every MAT-001 record and all 19 states are traceable, with no manufactured measurements", () => {
  const all = load("../MAT-001/semantic-region-fixture.json").records;
  const ids: string[] = [];
  for (const surface of [
    "petal-upper",
    "petal-lower",
    "petaloid-sepal-upper",
    "calyx-upper",
    "stigma-none",
    "pollen-none",
    "leaf-upper",
    "leaf-lower",
  ]) {
    const { manifest } = maps({ surface, probes: {}, srgb: false });
    assert.equal(manifest.source.schemaVersion, "lc.tissue/1");
    assert.equal(manifest.gpu.status, "not-run");
    for (const { record, id } of manifest.regions) {
      ids.push(record.id);
      assert.deepEqual(
        record,
        all.find((entry: { id: string }) => entry.id === record.id),
      );
      assert.equal(Object.keys(record.fields).length, 19);
      assert.equal(
        manifest.channels.some((c: { name: string }) => c.name === "mask-" + id),
        true,
      );
      assert.equal(record.fields["thickness.meters"].state, "unknown");
    }
    assert.equal(manifest.channels.length, 3 + manifest.regions.length);
    assert.ok(!manifest.channels.some((c: { name: string }) => c.name === "thicknessMeters"));
  }
  assert.deepEqual(ids.sort(), all.map((r: { id: string }) => r.id).sort());
});

test("MAT-002 exact repeat/tile invariance, independent copy-out and seed separation", () => {
  const a = maps();
  const b = generateTissueMaps(request, { tileWidth: 3, tileHeight: 7 });
  const c = maps({ seed: request.seed + 1 });
  assert.deepEqual(a.manifest, b.manifest);
  assert.deepEqual(a.manifest.regions, c.manifest.regions);
  assert.deepEqual(a.manifest.coordinates, c.manifest.coordinates);
  assert.ok(Object.isFrozen(a.manifest.regions[0].record.fields["pigment.baseRGB"].value));
  for (const { name } of a.manifest.channels) {
    for (const { mip } of a.manifest.levels) {
      const raw = bytes(a, name, mip);
      assert.deepEqual(raw, bytes(b, name, mip));
      if (name !== "pigment" && name !== "pigmentSrgb") assert.deepEqual(raw, bytes(c, name, mip));
      raw.fill(122);
      assert.deepEqual(bytes(a, name, mip), bytes(b, name, mip));
    }
  }
  assert.notDeepEqual(bytes(a, "pigment"), bytes(c, "pigment"));
  assert.throws(() => bytes(a, "pigment", -1));
  assert.throws(() => bytes(a, "camera"));
});

test("MAT-002 exact UV area filtering conserves a thin vein through every odd-sized mip even when its categorical ID loses", () => {
  const a = maps();
  const vein = a.manifest.regions.find(
    (r: { record: { id: string } }) => r.record.id === "petal-vein-upper",
  );
  assert.ok(vein);
  const ids = new Set(a.manifest.regions.map((r: { id: number }) => r.id));
  for (const { mip, width, height } of a.manifest.levels) {
    const masks = a.manifest.regions.map((r: { id: number }) => view(a, "mask-" + r.id, mip));
    const label = view(a, "regionId", mip);
    const thin = view(a, "mask-" + vein.id, mip);
    let sum = 0;
    for (let i = 0; i < width * height; i++) {
      const coverage = masks.map((v: DataView) => v.getFloat32(i * 4, true));
      assert.ok(Math.abs(coverage.reduce((s: number, x: number) => s + x, 0) - 1) < 1e-6);
      assert.ok(ids.has(label.getUint16(i * 2, true)));
      const winner = coverage.indexOf(Math.max(...coverage));
      assert.equal(label.getUint16(i * 2, true), a.manifest.regions[winner].id);
      sum += thin.getFloat32(i * 4, true);
    }
    assert.ok(Math.abs(sum / (width * height) - 5 / 8192) < 1e-9);
  }
  const last = a.manifest.levels.at(-1);
  assert.ok(last);
  assert.deepEqual([last.width, last.height], [1, 1]);
  assert.notEqual(view(a, "regionId", last.mip).getUint16(0, true), vein.id);
  const pigment = view(a, "pigment");
  for (let k = 0; k < 3; k++) {
    let average = 0;
    for (let i = 0; i < request.width * request.height; i++)
      average += pigment.getFloat32((3 * i + k) * 4, true);
    assert.ok(
      Math.abs(average / (request.width * request.height) - f32(a, "pigment", k, last.mip)) < 1e-7,
    );
  }
});

test("MAT-002 scene-linear pigment only gets a tagged optional sRGB derivative; data, units and normals stay linear", () => {
  const a = maps();
  const raw = maps({ srgb: false });
  const pigment = view(a, "pigment");
  bytes(a, "pigmentSrgb").forEach((value: number, i: number) => {
    const x = pigment.getFloat32(4 * i, true);
    assert.equal(value, Math.round(255 * (x <= 0.0031308 ? 12.92 * x : 1.055 * x ** (1 / 2.4) - 0.055)));
  });
  for (const { name } of raw.manifest.channels) assert.deepEqual(bytes(a, name), bytes(raw, name));
  assert.equal(f32(a, "roughness"), Math.fround(0.61));
  assert.equal(f32(a, "normalTS", 1), Math.fround(0.6));
  assert.equal(view(a, "displacementMeters").getFloat64(0, true), -0.0000125);
  assert.equal(view(a, "thicknessMeters").getFloat64(0, true), 0.000095);
  assert.equal(f32(a, "opacity"), Math.fround(0.93));
  assert.equal(f32(a, "transmission"), 0.125);
  assert.equal(f32(a, "metallic"), 0);
  assert.equal(bytes(a, "pigment").byteLength, request.width * request.height * 12);
  assert.throws(() => bytes(raw, "pigmentSrgb"));
});

test("MAT-002 rejects camera coordinates, unbounded allocations, invalid physical ranges and ambiguous encodings", () => {
  for (const bad of [NaN, -1, 0, 1.1, "2", null, Infinity, Number.MAX_SAFE_INTEGER]) {
    assert.throws(() => maps({ width: bad }));
    assert.throws(() => maps({ height: bad }));
    assert.throws(() => generateTissueMaps(request, { tileWidth: bad as number, tileHeight: 2 }));
  }
  for (const seed of [-1, NaN, 0.5, 2 ** 32]) assert.throws(() => maps({ seed }));
  for (const bad of [
    { recipe: "old" },
    { surface: "world" },
    { camera: 3 },
    { srgb: 1 },
    { extentMeters: [0.1, ,] },
    { featureMeters: 0 },
    { intent: "scene" },
    { width: 100000, height: 100000 },
    { featureMeters: 1e-12 },
    { probes: { normalTS: [1, 1, 0] } },
    { probes: { normalTS: [0, , 1] } },
    { probes: { displacementMeters: -1 } },
    { probes: { thicknessMeters: -1e-8 } },
    { probes: { opacity: 1.0001 } },
    { probes: { transmission: NaN } },
    { probes: { lightmap: 1 } },
    { probes: { roughnessSrgb: 0.4 } },
  ])
    assert.throws(() => maps(bad));
  const wide = maps({ width: 1537, height: 3, extentMeters: [0.012, 0.001], probes: {} });
  assert.equal(bytes(wide, "pigment").length, 1537 * 3 * 12);
});

test("MAT-002 round-trip verifies every descriptor, byte digest and filename before accepting data", () => {
  const result = maps();
  const round = () => JSON.parse(JSON.stringify(result.manifest));
  assert.doesNotThrow(() => verifyTissueMaps(round(), result.copy));
  for (const change of ["encoding", "format", "unit", "filter", "range", "source"]) {
    const bad = round();
    bad.channels.find((c: { name: string }) => c.name === "roughness")[change] = "sRGB";
    assert.throws(() => verifyTissueMaps(bad, result.copy));
  }
  const path = round();
  path.levels[0].files[0].file = "../untrusted";
  assert.throws(() => verifyTissueMaps(path, result.copy));
  const forged = round();
  forged.regions[0].record.fields["thickness.meters"].state = "known";
  assert.throws(() => verifyTissueMaps(forged, result.copy));
  assert.throws(() =>
    verifyTissueMaps(round(), (name: string, mip: number) => {
      const raw = bytes(result, name, mip);
      raw[0] ^= 1;
      return raw;
    }),
  );
});

test("MAT-002 fresh Node generates privately without browser, third-party runtime or GPU support", (t) => {
  const dir = mkdtempSync(join(tmpdir(), "lc-mat002-check-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const recipePath = join(dir, "recipe.json");
  const out = join(dir, "maps");
  writeFileSync(recipePath, JSON.stringify(request));
  const script = fileURLToPath(new URL("../scripts/tissue-maps.mjs", import.meta.url));
  const guard = join(dir, "guard.mjs");
  writeFileSync(
    guard,
    `import { registerHooks } from "node:module";
for(const key of ["document","window","navigator","OffscreenCanvas","GPUDevice"])Object.defineProperty(globalThis,key,{get(){throw new Error(key)}});
registerHooks({resolve(spec, context, next){if(!/^(node:|file:|\\.\\.?\\/)/.test(spec))throw new Error("unexpected dependency "+spec);return next(spec,context)}});`,
  );
  const run = () =>
    spawnSync(process.execPath, ["--import", pathToFileURL(guard).href, script, recipePath, out], {
      cwd: dir,
      encoding: "utf8",
    });
  const result = run();
  assert.equal(result.status, 0, result.stderr);
  const manifest = JSON.parse(readFileSync(join(out, "manifest.json"), "utf8"));
  assert.deepEqual(manifest, maps().manifest);
  const files = ["manifest.json"];
  for (const { files: levelFiles } of manifest.levels)
    for (const { file, byteLength, sha256 } of levelFiles) {
      const data = readFileSync(join(out, file));
      files.push(file);
      assert.equal(data.length, byteLength);
      assert.equal(hash(data), sha256);
    }
  assert.deepEqual(readdirSync(out).sort(), files.sort());
  assert.notEqual(run().status, 0);
});

test("MAT-002 canonicalizes signed zeros and copies input tuples before freezing", () => {
  const probes = { normalTS: [-0, -0, 1], thicknessMeters: -0 };
  const extentMeters = [0.012, 0.023];
  const a = maps({ seed: -0, probes, extentMeters });
  probes.normalTS[2] = 0;
  extentMeters[0] = 0.001;
  assert.deepEqual(a.manifest.request.extentMeters, [0.012, 0.023]);
  assert.deepEqual(a.manifest.request.probes.normalTS, [0, 0, 1]);
  assert.ok(verifyTissueMaps(JSON.parse(JSON.stringify(a.manifest)), a.copy));
});

test("MAT-002 authored samples fall in their declared rectangles; unknown variation does not create a seeded measurement", () => {
  const a = maps();
  for (const { record, rects } of a.manifest.regions) {
    const [u, v] = load("../MAT-001/semantic-region-fixture.json").records.find(
      (r: { id: string }) => r.id === record.id,
    ).sampleUV;
    assert.ok(rects.some(([l, t, r, b]) => u >= l && u < r && v >= t && v < b));
  }
  const plain = maps({ surface: "stigma-none", probes: {} });
  const reseeded = maps({ surface: "stigma-none", probes: {}, seed: 12 });
  assert.deepEqual(bytes(plain, "pigment"), bytes(reseeded, "pigment"));
  assert.equal(f32(plain, "pigment"), Math.fround(0.34));
  assert.equal(f32(plain, "roughness"), Math.fround(0.72));
  assert.throws(() => maps({ intent: "reference" }));
  const proof = maps({ width: 48, height: 92, intent: "reference" });
  assert.deepEqual(proof.manifest.resolution.minimum, [48, 92]);
});

test("MAT-002 distinct 32-bit variants cannot alias through decimal seed concatenation", () => {
  // The decimal-string FNV variant once collapsed this exact pair to 2116683190.
  const a = maps({ seed: 3691075960 });
  const b = maps({ seed: 4286714060 });
  assert.notDeepEqual(bytes(a, "pigment"), bytes(b, "pigment"));
  assert.deepEqual(bytes(a, "regionId"), bytes(b, "regionId"));
});

test("MAT-002 pure field refuses malformed source values even before encoding", async () => {
  const { evaluateTissue } = await import(
    new URL("../packages/materials/src/tissue-field.mts", import.meta.url).href
  );
  for (const [field, value] of [
    ["pigment.variationFrequency", 65],
    ["pigment.variationAmplitude", -1],
    ["sides.upperRGB", [1, 0, NaN]],
    ["roughness.perceptual", 1.1],
  ] as const) {
    const { records } = load("../MAT-001/semantic-region-fixture.json");
    records[0].fields[field].value = value;
    assert.throws(() => evaluateTissue(request, records), RangeError);
  }
});

test("MAT-002 reproduces the independently written reference hashes, including every mip", () => {
  const receipt = load("cpu-field-hashes.json");
  assert.equal(receipt.gpu, "not-run");
  assert.deepEqual(
    receipt.runs.map((r: { seed: number }) => r.seed),
    [1234, 1234, 1235],
  );
  const results = [];
  for (const pin of receipt.runs) {
    const a = maps({ seed: pin.seed });
    const raw = Buffer.from(JSON.stringify(a.manifest, null, 2) + "\n");
    const files = a.manifest.levels.flatMap(({ mip, files }) =>
      files.map((f) => ({ ...f, data: bytes(a, f.name, mip) })),
    );
    const all = Buffer.concat(files.map((f) => f.data));
    assert.equal(hash(raw), pin.manifestSha256);
    assert.equal(files.length, pin.planeCount);
    assert.equal(all.length, pin.byteCount);
    assert.equal(hash(all), pin.allMapsSha256);
    assert.equal(hash(bytes(a, "pigment")), pin.basePigmentSha256);
    results.push(files);
  }
  const [first, , other] = results;
  assert.deepEqual(
    first.filter((f, i) => f.sha256 !== other[i].sha256).map((f) => f.file),
    receipt.changedBySeed,
  );
});

test("MAT-002 1x1 origin, hard budgets and tiny oddly tiled reference grids", () => {
  const one = maps({ width: 1, height: 1, extentMeters: [0.0005, 0.0005], seed: 0xffffffff });
  assert.equal(one.manifest.levels.length, 1);
  assert.equal(f32(one, "mask-5"), 5 / 8192);
  assert.throws(() => maps({ width: 4096, height: 4096 }), /output budget/);
  const thin = { ...request, width: 1, height: 1027, extentMeters: [0.0005, 0.023] };
  assert.deepEqual(
    generateTissueMaps(thin, { tileWidth: 1, tileHeight: 1 }).manifest,
    generateTissueMaps(thin).manifest,
  );
});
