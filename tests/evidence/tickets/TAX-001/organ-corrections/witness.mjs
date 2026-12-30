/**
 * Test-only, single pinned rectangle. This is not a runtime geometry sampler.
 * Never use caller-provided locators as paths, URLs, release grants or checksums.
 */
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
const emitted = process.env.LC_TAXONOMY_EMITTED === "1";
const { parseOrganGraph, parseOrganId } = await import(
  emitted
    ? "../../../../../packages/core/dist/index.js"
    : "../../../../../packages/core/src/index.ts"
);
const { readOrganCorrectionArchive, readHealthyCorrectionGains } = await import(
  emitted
    ? "../../../../../packages/taxonomy/dist/index.js"
    : "../../../../../packages/taxonomy/src/index.ts"
);
const read = (file) => readFileSync(new URL(file, import.meta.url));
const digest = (bytes) => createHash("sha256").update(bytes).digest("hex");
const metadata = read(
  "../../../../../packages/taxonomy/tests/fixtures/organ-corrections.json",
);
assert.equal(
  digest(metadata),
  "7d4a140e4e67e94803fbf9c230a7a9099a022ff981b51568ec2a578c41b5713c",
);
const pinned = JSON.parse(metadata).archive;
const graphFile = "../../CORE-001/seed-order-fixtures.json";
export function sourceBytes() {
  return {
    definition: read(graphFile),
    base: read("base-v1.json"),
    instruction: read("overlay-v1.json"),
  };
}
function decode(pin, bytes) {
  assert(Buffer.isBuffer(bytes), "missing fixture bytes");
  assert.equal(bytes.length, pin.bytes);
  assert.equal(digest(bytes), pin.sha256);
  return JSON.parse(bytes);
}
export function graphInput(bytes = read(graphFile)) {
  return {
    schemaVersion: "core-preview-1",
    coordinateFrame: "RH_Y_UP_Z_FRONT",
    origin: "rooted",
    units: { length: "m", angle: "rad", time: "s" },
    calibration: {
      status: "synthetic",
      reference: "Constructed 0.10 m axis; not observed",
    },
    nodes: decode(pinned.sources[0], bytes).graph,
  };
}
export function bindGraph(subject, input) {
  const graph = parseOrganGraph(input);
  assert.equal(graph.origin, "rooted");
  assert.equal(graph.calibration.status, "synthetic");
  assert.equal(graph.units.length, "m");
  const key = parseOrganId(subject.organId);
  const node = graph.nodes.find((row) => row.id === key);
  assert(node, "organ missing");
  assert.equal(node.lineage, subject.lineage);
  assert.equal(node.symmetry?.group, subject.clusterId);
  assert(node.attachment && node.parent !== null);
  assert.equal(node.attachment.carrier, node.parent);
  return node;
}
function unit(x) {
  assert(
    Number.isFinite(x) && x >= 0 && x <= 1,
    "outside the closed UV rectangle",
  );
  // Sampling coordinates are not historical declarations. Both UV signs of
  // zero address the same boundary and produce identical binary64 bytes.
  return x === 0 ? 0 : x;
}
function metadataFor(raw) {
  const { sources, corrections } = readOrganCorrectionArchive(raw);
  assert.equal(sources.length, pinned.sources.length);
  for (const source of pinned.sources)
    assert.deepEqual(
      sources.find((s) => s.id === source.id),
      source,
    );
  assert.equal(corrections.length, 1);
  const c = corrections[0];
  assert.equal(c.id, pinned.corrections[0].id);
  assert.equal(c.revision, pinned.corrections[0].revision);
  return c;
}
/** Recovery needs the unchanged descriptor and the source, not the applied points or overlay bytes. */
export function restoreBase(raw, bytes = read("base-v1.json")) {
  const c = metadataFor(raw);
  const sheet = decode(pinned.sources[1], bytes);
  assert.equal(sheet.schema, "lc-synthetic-rectangle/1");
  assert.equal(sheet.topology, "closed-uv-rectangle");
  assert.equal(sheet.revision, c.base.revision);
  assert.deepEqual(sheet.subject, c.subject);
  assert.deepEqual(sheet.definition, c.definition);
  assert.equal(sheet.unit, c.unit);
  assert.equal(sheet.frame, c.frame);
  const { width, height } = sheet;
  assert([width, height].every((n) => Number.isFinite(n) && n > 0));
  return Object.freeze({
    digest: digest(bytes),
    sample: (u, v) => Object.freeze([width * unit(u), height * unit(v), 0]),
  });
}
function cross([x, y, z], [a, b, c]) {
  return [y * c - z * b, z * a - x * c, x * b - y * a];
}
export function bindFixture(raw, bytes = sourceBytes()) {
  const c = metadataFor(raw);
  assert(Buffer.isBuffer(bytes.definition), "missing definition");
  const node = bindGraph(c.subject, graphInput(bytes.definition));
  assert(Buffer.isBuffer(bytes.base), "missing base");
  const base = restoreBase(raw, bytes.base);
  const layer = decode(pinned.sources[2], bytes.instruction);
  assert.equal(layer.schema, "lc-synthetic-bump/1");
  assert.equal(layer.revision, c.instruction.revision);
  assert.deepEqual(layer.subject, c.subject);
  assert.deepEqual(layer.definition, c.definition);
  assert.deepEqual(layer.base, c.base);
  assert.equal(layer.frame, c.frame);
  assert.equal(layer.unit, c.unit);
  assert.equal(layer.basis, c.basis);
  assert.equal(layer.correspondence, c.correspondence);
  assert.equal(layer.axis, "+Z");
  assert.equal(layer.profile, c.healthy.profile);
  assert.equal(layer.amplitudeM, c.healthy.amplitudeM);
  // Standard unit-quaternion rotation for a vector; only a point receives translation.
  function parentVector(v) {
    const [x, y, z, w] = node.frame.rotationXYZW;
    const axis = [x, y, z],
      a = cross(axis, v),
      b = cross(axis, a);
    return Object.freeze(v.map((n, i) => n + 2 * (w * a[i] + b[i])));
  }
  function parentPoint(p) {
    return Object.freeze(
      parentVector(p).map((n, i) => n + node.frame.translation[i]),
    );
  }
  function sample(u, v, gains = c.healthy.defaults, enabled = true) {
    assert.equal(typeof enabled, "boolean");
    const { specimen, cluster, organ } = readHealthyCorrectionGains(gains);
    const [x, y] = base.sample(u, v);
    if (!enabled) return Object.freeze([x, y, 0]);
    const peak = layer.amplitudeM * specimen * cluster * organ;
    const dz = peak * (4 * u * (1 - u)) * (4 * v * (1 - v));
    assert(Number.isFinite(dz) && dz >= 0 && dz <= layer.amplitudeM);
    return Object.freeze([x, y, dz === 0 ? 0 : dz]);
  }
  return Object.freeze({ sample, parentPoint, parentVector });
}
