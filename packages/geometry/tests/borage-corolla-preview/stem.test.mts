import assert from "node:assert/strict";
import { test } from "node:test";
import { frozenStem } from "./stem-oracle.mjs";

const runtime: typeof import("../../src/borage/legacy-corolla-preview/stem.mjs") = await import(
  (process.env.BORAGE_PREVIEW_MODULE
    ? new URL("./stem.mjs", process.env.BORAGE_PREVIEW_MODULE)
    : new URL("../../src/borage/legacy-corolla-preview/stem.mts", import.meta.url)).href
);
const { evaluateBorageStemPreview } = runtime;
type Preview = ReturnType<typeof evaluateBorageStemPreview>;
type Frozen = ReturnType<typeof frozenStem>;

const tiers = { overview: 6, low: 16, medium: 28, high: 48, ultra: 72 } as const;
const pointAt = (positions: Float32Array, vertex: number) => {
  const k = 3 * vertex;
  return [positions[k], positions[k + 1], positions[k + 2]];
};

function sameBytes(actual: Float32Array | Uint16Array | Uint32Array, expected: Float32Array | Uint16Array, label: string) {
  assert.equal(actual.constructor, expected.constructor, `${label} type`);
  assert.equal(actual.length, expected.length, `${label} length`);
  const a = Buffer.from(actual.buffer, actual.byteOffset, actual.byteLength);
  const b = Buffer.from(expected.buffer, expected.byteOffset, expected.byteLength);
  if (a.equals(b)) return;
  const width = actual.BYTES_PER_ELEMENT;
  for (let i = 0; i < a.length; i++) {
    if (a[i] === b[i]) continue;
    const element = Math.floor(i / width);
    const start = element * width;
    assert.fail(`${label}[${element}]: ${actual[element]} (${a.toString("hex", start, start + width)})` +
      ` != ${expected[element]} (${b.toString("hex", start, start + width)})`);
  }
}

function verify(preview: Preview, frozen: Frozen, quality: keyof typeof tiers) {
  assert.equal(preview.quality, quality);
  assert.equal(preview.coordinateSpace, "borage-head-local");
  assert.equal(preview.units, "legacy-authored-units-unresolved");
  assert.equal(preview.hairs.length, tiers[quality]);
  assert.equal(preview.hairs.length, frozen.hairs.length);

  let vertexOffset = 0;
  let indexOffset = 0;
  for (const [ordinal, part] of [preview.stem, ...preview.hairs].entries()) {
    const label = `${quality} ${ordinal === 0 ? "stem" : `hair ${ordinal - 1}`}`;
    const expected = frozen.constructed[ordinal];
    const options = frozen.partOptions[ordinal];
    const vertices = expected.position.length / 3;
    assert.equal(part.vertexOffset, vertexOffset, `${label} vertex offset`);
    assert.equal(part.indexOffset, indexOffset, `${label} index offset`);
    assert.deepEqual(part.source.points, options.points, `${label} source points`);
    assert.equal(part.source.radius, options.radius, label);
    assert.equal(part.source.endRadius, options.endRadius, label);
    assert.equal(part.source.color, options.color, label);
    assert.equal(part.source.tipColor, options.tipColor ?? options.color, label);
    assert.equal(part.source.grain, options.grain, label);
    assert.equal(part.metadata.segments, options.segments, `${label} segments`);
    assert.equal(part.metadata.sides, options.sides, `${label} sides`);
    assert.equal(part.metadata.vertices, vertices, label);
    if ("rootVertex" in part) {
      const hair = ordinal - 1;
      assert.equal(part.sourceHairOrdinal, hair, `${label} source ordinal`);
      assert.equal(part.rootVertex, frozen.rootVertices[hair], `${label} seeded root vertex`);
      assert.deepEqual(part.source.points, frozen.hairs[hair].points, `${label} seeded descriptor`);
      const carrierRoot = pointAt(frozen.carrierPosition, frozen.rootVertices[hair]);
      assert.deepEqual(part.source.points[0], carrierRoot, `${label} source carrier point`);
      assert.deepEqual(pointAt(part.constructionPosition, vertices - 2), carrierRoot, `${label} sampled base cap`);
    } else {
      assert.equal(ordinal, 0, label);
    }

    sameBytes(part.index, expected.index, `${label} sealed local index`);
    sameBytes(part.color, expected.color, `${label} color`);
    sameBytes(part.constructionPosition, expected.position, `${label} construction position`);
    sameBytes(part.constructionNormal, expected.normal, `${label} construction normal`);
    const start = 3 * vertexOffset;
    const end = start + 3 * vertices;
    sameBytes(part.position, frozen.posed.position.subarray(start, end), `${label} rest position`);
    sameBytes(part.normal, frozen.posed.normal.subarray(start, end), `${label} rest normal`);

    // The sealed index stream belongs to this part alone: no welded hair roots or cross-part triangles.
    for (let i = 0; i < expected.index.length; i++) {
      const joined = preview.index[indexOffset + i];
      if (joined !== vertexOffset + expected.index[i] || joined < vertexOffset || joined >= vertexOffset + vertices) {
        assert.fail(`${label} joined index ${i} does not preserve its local vertex`);
      }
    }
    vertexOffset += vertices;
    indexOffset += expected.index.length;
  }
  assert.equal(indexOffset, frozen.construction.index.length);
  sameBytes(preview.index, frozen.construction.index, `${quality} joined index`);
  sameBytes(preview.color, frozen.construction.color, `${quality} joined color`);
  sameBytes(preview.constructionPosition, frozen.construction.position, `${quality} joined construction position`);
  sameBytes(preview.constructionNormal, frozen.construction.normal, `${quality} joined construction normal`);
  sameBytes(preview.position, frozen.posed.position, `${quality} joined rest position`);
  sameBytes(preview.normal, frozen.posed.normal, `${quality} joined rest normal`);

  assert.deepEqual(preview.anchors, frozen.anchors, `${quality} named head-local anchors`);
  assert.deepEqual(preview.anchors.head, frozen.cymeDatum, `${quality} cyme datum`);
  assert.deepEqual(preview.anchors.head, frozen.stalkDatum, `${quality} first stalk datum`);
  assert.equal(preview.rooted.coordinateSpace, "borage-rooted-rest");
  assert.deepEqual(preview.rooted.translation, frozen.translation, `${quality} rooted translation`);
  assert.deepEqual(preview.rooted.anchors, frozen.rootedAnchors, `${quality} named rooted anchors`);
}

for (const quality of Object.keys(tiers) as (keyof typeof tiers)[]) {
  test(`${quality}: frozen Borage stem and every bristle match construction and CPU rest`, () => {
    const frozen = frozenStem(quality);
    const preview = evaluateBorageStemPreview(quality);
    verify(preview, frozen, quality);
    if (quality === "ultra") {
      // Seeded sampling is with replacement, so do not weld or deduplicate repeated roots.
      assert.ok(new Set(frozen.rootVertices).size < frozen.rootVertices.length);
      assert.deepEqual(preview.hairs.map((hair) => hair.rootVertex), frozen.rootVertices);
    }
  });
}

test("the neutral stem rejects unknown quality tiers at its JS boundary", () => {
  const evaluateFromJs = evaluateBorageStemPreview as (quality: unknown) => Preview;
  for (const unknown of ["draft", "toString", undefined, ["low"]]) {
    assert.throws(() => evaluateFromJs(unknown), RangeError, String(unknown));
  }
});

test("frozen parity distinguishes construction from CPU rest", () => {
  const quality = "overview";
  const frozen = frozenStem(quality);
  const preview = evaluateBorageStemPreview(quality);
  verify(preview, frozen, quality);
  assert.throws(() => verify({
    ...preview, position: preview.constructionPosition,
  }, frozen, quality), /joined rest position\[/);
  assert.throws(() => verify({
    ...preview, constructionNormal: preview.normal,
  }, frozen, quality), /joined construction normal\[/);
});

test("frozen parity rejects lost seeds, a missing cap triangle, and displaced mounting", () => {
  const quality = "overview";
  const frozen = frozenStem(quality);
  const preview = evaluateBorageStemPreview(quality);
  const [first, second, ...others] = preview.hairs;
  assert.notEqual(first.rootVertex, second.rootVertex);
  assert.throws(() => verify({ ...preview, hairs: [
    { ...first, rootVertex: second.rootVertex }, second, ...others,
  ] }, frozen, quality), /hair 0 seeded root vertex/);
  assert.throws(() => verify({ ...preview, hairs: [second, first, ...others] }, frozen, quality), /hair 0 vertex offset/);
  assert.throws(() => verify({ ...preview, hairs: [
    { ...first, index: first.index.subarray(0, -3) }, second, ...others,
  ] }, frozen, quality), /hair 0 sealed local index length/);
  assert.throws(() => verify({ ...preview, rooted: {
    ...preview.rooted, translation: [0, 0, 0],
  } }, frozen, quality), /rooted translation/);
});
