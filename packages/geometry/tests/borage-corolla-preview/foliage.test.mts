import assert from "node:assert/strict";
import { test } from "node:test";
import type { BufferAttribute, InterleavedBufferAttribute } from "three";
import { assertOrganicTube } from "../../src/organic-tube/index.mjs";
import { sampleParametricShell } from "../../src/parametric-shell/index.mjs";
import {
  Color, frozenBlade, frozenBladeGeometry, frozenPetiole, frozenPetioleRole, Vector3,
} from "./foliage-oracle.mjs";

const runtime: typeof import("../../src/borage/legacy-corolla-preview/foliage.mjs") = await import(
  (process.env.BORAGE_PREVIEW_MODULE
    ? new URL("./foliage.mjs", process.env.BORAGE_PREVIEW_MODULE)
    : new URL("../../src/borage/legacy-corolla-preview/foliage.mts", import.meta.url)).href
);
const { evaluateBoragePetiolePreview, sampleBorageLeafBlade } = runtime;

const tiers = {
  overview: { columns: 6, rows: 10, foldedTriangle: 4 },
  low: { columns: 12, rows: 16, foldedTriangle: 10 },
  medium: { columns: 20, rows: 24, foldedTriangle: 18 },
  high: { columns: 32, rows: 32, foldedTriangle: 30 },
  ultra: { columns: 48, rows: 44, foldedTriangle: 46 },
} as const;

function checkSamples(columns: number, rows: number) {
  for (const opening of [0, 1] as const) {
    for (let j = 0; j <= rows; j++) {
      for (let i = 0; i <= columns; i++) {
        const u = i / columns, v = j / rows;
        assert.deepEqual(sampleBorageLeafBlade(u, v, opening), frozenBlade.sample(u, v, opening),
          `blade point u=${u}, v=${v}, opening=${opening}`);
      }
    }
  }
}

test("authored leaf blade matches frozen V1 at the rendered and stored folded endpoints", () => {
  assert.equal(frozenBlade.role, "bract");
  assert.equal(frozenBlade.tissue, "leaf");
  for (const { columns, rows } of Object.values(tiers)) checkSamples(columns, rows);
  checkSamples(19, 23); // Off-grid points distinguish the authored function from a mesh lookup.
});

function sameBytes(actual: ArrayBufferView, expected: ArrayBufferView, label: string) {
  assert.equal(actual.constructor, expected.constructor, `${label} scalar type`);
  const a = Buffer.from(actual.buffer, actual.byteOffset, actual.byteLength);
  const b = Buffer.from(expected.buffer, expected.byteOffset, expected.byteLength);
  assert.ok(a.equals(b), `${label} differs from frozen V1`);
}

for (const quality of Object.keys(tiers) as (keyof typeof tiers)[]) {
  test(`${quality} petiole matches OrganicPart's frozen V1 buffers and cap pigment`, () => {
    const preview = evaluateBoragePetiolePreview(quality);
    const { geometry, options } = frozenPetiole(quality);
    try {
      assertOrganicTube(preview);
      assert.equal(preview.metadata.organId, "borage-preview:petiole");
      assert.equal(preview.metadata.segments, options.segments);
      assert.equal(preview.metadata.sides, options.sides);
      const index = geometry.getIndex();
      assert.ok(index, "Expected an indexed V1 petiole");
      sameBytes(preview.index, index.array, "index");
      for (const channel of ["position", "normal", "color"] as const) {
        sameBytes(preview[channel], geometry.getAttribute(channel).array, channel);
      }

      assert.equal(options.color, frozenPetioleRole.color);
      assert.equal(options.tipColor, frozenPetioleRole.color);
      assert.notEqual(options.tipColor, frozenPetioleRole.tipColor,
        "V1 OrganicPart did not render the authored distal tint");
      const actualPigment = new Float32Array(new Color(frozenPetioleRole.color).toArray());
      const baseCap = preview.color.length - 6;
      assert.deepEqual(preview.color.subarray(baseCap, baseCap + 3), actualPigment, "base cap RGB");
      assert.deepEqual(preview.color.subarray(baseCap + 3), actualPigment, "tip cap RGB");
    } finally {
      geometry.dispose();
    }
  });

  test(`${quality} exact V1 blade remains a private winding diagnostic`, () => {
    const { columns, rows, foldedTriangle } = tiers[quality];
    const geometry = frozenBladeGeometry(quality);
    try {
      const index = geometry.getIndex();
      const rendered = geometry.getAttribute("position");
      const folded = geometry.morphAttributes.position?.[0];
      assert.ok(index && folded, "Expected V1 indices and the stored absolute folded target");
      assert.equal(rendered.count, 2 * (columns + 1) * (rows + 1));
      assert.equal(folded.count, rendered.count);
      assertOpposedSkin(index, folded, foldedTriangle);
      if (quality === "ultra") {
        assertOpposedSkin(index, rendered, 4224);
        assertOpposedSkin(index, rendered, 4318);
      }

      // The ultra rendered endpoint fails first; lower tiers get as far as the folded target.
      const first = quality === "ultra" ? "position[4224]" : `closedPosition[${foldedTriangle}]`;
      const id = `frozen-borage-blade-${quality}`;
      assert.throws(() => sampleParametricShell(id, {
        columns,
        rows,
        thickness: frozenBlade.thickness,
        sample: frozenBlade.sample,
      }), { name: "RangeError", message: `${id}/shell ${first}: triangle opposed skin winding` });
    } finally {
      geometry.dispose();
    }
  });
}

function assertOpposedSkin(index: BufferAttribute, positions: BufferAttribute | InterleavedBufferAttribute, triangle: number) {
  const i = 3 * triangle;
  const a = index.getX(i), b = index.getX(i + 1), c = index.getX(i + 2);
  const layer = positions.count / 2;
  const point = (v: number) => new Vector3(positions.getX(v), positions.getY(v), positions.getZ(v));
  const origin = point(a);
  const area = point(b).sub(origin).cross(point(c).sub(origin));
  const across = point(a < layer ? a + layer : a - layer).sub(origin);
  const product = area.dot(across);
  assert.ok(product > 0, `Frozen triangle ${triangle} points into the paired skin (${product})`);
}

test("the static petiole rejects unknown quality tiers at its JS boundary", () => {
  assert.throws(() => evaluateBoragePetiolePreview("unknown" as never), RangeError);
});
