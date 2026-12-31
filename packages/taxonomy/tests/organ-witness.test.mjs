import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import test from "node:test";
// Test-only bridge. No runtime code in taxonomy imports core or an evidence sampler.
const proof =
  await import("../../../tests/evidence/tickets/TAX-001/organ-corrections/witness.mjs");
const emitted = process.env.LC_TAXONOMY_EMITTED === "1";
const api = await import(emitted ? "../dist/index.js" : "../src/index.ts");
const core = await import(
  emitted ? "../../core/dist/index.js" : "../../core/src/index.ts"
);
const digest = (b) => createHash("sha256").update(b).digest("hex");
const load = (n) =>
  JSON.parse(
    readFileSync(new URL("./fixtures/" + n + ".json", import.meta.url)),
  );
function input() {
  const { bundle: roles } = load("specimen-roles");
  const {
    observationAddition: { individual, reference },
    ledger,
  } = load("trait-evidence");
  roles.envelope.history.revision++;
  roles.references.push(reference);
  roles.observedIndividuals.push(individual);
  return { ...load("organ-corrections").archive, ledger: { ...ledger, roles } };
}
const full = { specimen: 1, cluster: 1, organ: 1 };
function close(a, b, tolerance = 1e-14) {
  assert.equal(a.length, b.length);
  for (const [i, n] of a.entries())
    assert(Math.abs(n - b[i]) <= tolerance, n + " != " + b[i]);
}
function bytes(sample, n = 8) {
  const out = Buffer.alloc((n + 1) ** 2 * 3 * 8);
  let offset = 0;
  for (let i = 0; i <= n; i++)
    for (let j = 0; j <= n; j++)
      for (const v of sample(i / n, j / n)) {
        out.writeDoubleLE(v, offset);
        offset += 8;
      }
  return out;
}
test("uses the real core parser with a stable organ ID, not the non-unique petal role", () => {
  const raw = proof.graphInput();
  const graph = core.parseOrganGraph(raw);
  const bound = proof.bindGraph(input().corrections[0].subject, raw);
  assert.deepEqual(
    bound,
    graph.nodes.find((p) => p.id === core.parseOrganId("o-22")),
  );
  assert.equal(graph.nodes.filter((t) => t.role === "petal").length, 2);
  assert.equal(bound.attachment.carrier, "o-10");
  assert.equal(bound.symmetry.group, "corolla");
  assert.deepEqual(bound.frame.translation, [0, 0.1, 0]);
  assert.deepEqual(bound.frame.rotationXYZW, [0, 1, 0, 0]);
  raw.nodes.reverse();
  assert.deepEqual(proof.bindGraph(input().corrections[0].subject, raw), bound);
});
for (const [name, change] of [
  [
    "non-unit quaternion",
    (g) => (g.nodes[2].frame.rotationXYZW = [0, 2, 0, 0]),
  ],
  ["duplicate ID", (g) => (g.nodes[2].id = "o-21")],
  ["unresolved carrier", (g) => (g.nodes[2].attachment.carrier = "missing")],
  ["wrong coordinate frame", (g) => (g.coordinateFrame = "left")],
  ["missing stable organ", (g) => (g.nodes[2].id = "o-23")],
  ["lineage mismatch", (g) => (g.nodes[2].lineage = "whorl/3")],
  ["unlinked cluster", (g) => (g.nodes[2].symmetry.group = "other")],
  ["missing attachment", (g) => (g.nodes[2].attachment = null)],
  [
    "SI promotion of a valid legacy graph",
    (g) => {
      g.origin = "legacy-head";
      g.units.length = "source-unit";
      g.calibration = {
        status: "unknown",
        sourceReference: "fixture:unknown",
        metersPerSourceUnit: null,
        dimensionalReference: null,
        uncertaintyMeters: null,
        legacyToSI: null,
      };
      assert.equal(core.parseOrganGraph(g).calibration.status, "unknown");
    },
  ],
]) {
  test("graph binding rejects " + name, () => {
    const g = proof.graphInput();
    change(g);
    assert.throws(() => proof.bindGraph(input().corrections[0].subject, g));
  });
}
test("nonidentity local-to-parent translation applies to the point, not its measured difference", () => {
  const w = proof.bindFixture(input());
  const local = w.sample(0.5, 0.5, full),
    base = w.sample(0.5, 0.5);
  close(base, [0.01, 0.025, 0]);
  close(local, [0.01, 0.025, 0.002]);
  close(w.parentPoint(local), [-0.01, 0.125, -0.002]);
  close(w.parentPoint(base), [-0.01, 0.125, 0]);
  const delta = local.map((p, i) => p - base[i]);
  close(w.parentVector(delta), [0, 0, -0.002]);
  close(
    w.parentPoint(local).map((p, i) => p - w.parentPoint(base)[i]),
    w.parentVector(delta),
  );
  assert.notDeepEqual(w.parentPoint(delta), w.parentVector(delta));
});
test("healthy defaults restore the source exactly, independent of retained or mutated input buffers", () => {
  const x = input(),
    b = proof.sourceBytes(),
    w = proof.bindFixture(x, b);
  const original = bytes(w.sample);
  const raised = bytes((u, v) => w.sample(u, v, full));
  assert.notDeepEqual(raised, original);
  b.base.fill(0);
  b.instruction.fill(0);
  x.corrections[0].healthy.amplitudeM = 0;
  assert.deepEqual(
    bytes((u, v) => w.sample(u, v, full)),
    raised,
  );
  // Recovery reads verified base bytes anew. It never subtracts an applied offset.
  const recovered = proof.restoreBase(input());
  assert.equal(recovered.digest, input().corrections[0].base.sha256);
  assert.deepEqual(bytes(recovered.sample), original);
  assert.deepEqual(
    bytes((u, v) => w.sample(u, v, full, false)),
    original,
  );
  assert.throws(() => proof.restoreBase(input(), b.base));
});
test("coherent gains preserve the whole boundary and the insertion; no clipping, jitter or topology-dependent displacement", () => {
  const w = proof.bindFixture(input());
  for (const specimen of [0, 0.25, 1])
    for (const cluster of [0, 0.5, 1])
      for (const organ of [0, 0.75, 1]) {
        const g = { specimen, cluster, organ },
          peak = 0.002 * specimen * cluster * organ;
        for (let i = 0; i <= 16; i++)
          for (let j = 0; j <= 16; j++) {
            const u = i / 16,
              v = j / 16;
            const p = w.sample(u, v, g);
            assert(p.every(Number.isFinite));
            assert(p[2] >= 0 && p[2] <= peak);
            close(p, [
              0.02 * u,
              0.05 * v,
              peak * (1 - (2 * u - 1) ** 2) * (1 - (2 * v - 1) ** 2),
            ]);
            if (i === 0 || j === 0 || i === 16 || j === 16)
              assert.deepEqual(p, w.sample(u, v));
          }
        close(w.parentPoint(w.sample(0, 0, g)), [0, 0.1, 0]);
      }
});
test("same UV across three tessellations, nonzero projected orientation for both triangles of every cell", () => {
  const w = proof.bindFixture(input());
  function grid(n) {
    return Array.from({ length: n + 1 }, (_, i) =>
      Array.from({ length: n + 1 }, (_, j) => w.sample(i / n, j / n, full)),
    );
  }
  function crossZ(a, b, c) {
    return (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  }
  const coarse = grid(4);
  for (const n of [4, 8, 16]) {
    const g = grid(n);
    for (let i = 0; i <= 4; i++)
      for (let j = 0; j <= 4; j++)
        assert.deepEqual(g[(i * n) / 4][(j * n) / 4], coarse[i][j]);
    for (let i = 0; i < n; i++)
      for (let j = 0; j < n; j++) {
        const a = g[i][j],
          b = g[i + 1][j],
          c = g[i][j + 1],
          d = g[i + 1][j + 1];
        assert(crossZ(a, b, c) > 0 && crossZ(b, d, c) > 0);
      }
  }
});
test("sampled overrides do not bypass finite gain, domain, or enable checks", () => {
  const w = proof.bindFixture(input());
  for (const n of [NaN, Infinity, -1, 1 + Number.EPSILON, false, null, "1"]) {
    assert.throws(() => w.sample(n, 0.5, full));
    assert.throws(() => w.sample(0.5, n, full));
    assert.throws(() => w.sample(0.5, 0.5, { ...full, cluster: n }));
  }
  assert.throws(() => w.sample(0.5, 0.5, full, "false"));
  assert.throws(() => w.sample(0.5, 0.5, { ...full, vertex: 0.5 }));
});
for (const [index, key] of ["definition", "base", "instruction"].entries()) {
  test(
    key +
      " cannot be dropped, corrupted, replaced, or repinned by the metadata provider",
    () => {
      const x = input(),
        b = proof.sourceBytes();
      assert.throws(() => proof.bindFixture(x, { ...b, [key]: undefined }));
      b[key] = Buffer.concat([b[key], Buffer.from("\n")]);
      assert.throws(() => proof.bindFixture(x, b));
      x.sources[index].bytes = b[key].length;
      x.sources[index].sha256 = x.corrections[0][key].sha256 = digest(b[key]);
      assert.deepEqual(api.readOrganCorrectionArchive(x), x);
      assert.throws(() => proof.bindFixture(x, b));
    },
  );
}
for (const [name, mutate] of [
  [
    "other valid petal",
    (x) => {
      for (const r of [...x.sources, ...x.corrections]) {
        r.subject.organId = "o-21";
        r.subject.lineage = "whorl/1";
      }
    },
  ],
  [
    "rewritten graph revision",
    (x) =>
      (x.sources[0].revision = x.corrections[0].definition.revision =
        "different"),
  ],
  ["changed layer version", (x) => (x.corrections[0].revision = "different")],
  [
    "changed base revision",
    (x) =>
      (x.sources[1].revision = x.corrections[0].base.revision = "different"),
  ],
  ["changed provenance", (x) => (x.sources[2].provenance = "other")],
  ["changed amplitude", (x) => (x.corrections[0].healthy.amplitudeM = 0.001)],
]) {
  test(
    "synthetic witness rejects structurally legal substitution: " + name,
    () => {
      const x = input();
      mutate(x);
      assert.deepEqual(api.readOrganCorrectionArchive(x), x);
      assert.throws(() => proof.bindFixture(x));
    },
  );
}

test("signed zero overrides cannot alter the neutral surface bytes", () => {
  const w = proof.bindFixture(input());
  for (const k of ["specimen", "cluster", "organ"]) {
    const bad = { ...full, [k]: JSON.parse("-0") };
    assert.throws(() => w.sample(0.5, 0.5, bad), TypeError);
    const x = input();
    x.corrections[0].healthy.defaults[k] = JSON.parse("-0");
    assert.throws(() => proof.bindFixture(x), TypeError);
  }
});
test("signed zero UV boundaries restore the canonical binary64 bytes with or without the overlay", () => {
  const x = input(),
    w = proof.bindFixture(x),
    restored = proof.restoreBase(x);
  const signed = (n) => (n === 0 ? JSON.parse("-0") : n);
  const original = bytes(restored.sample);
  for (const sampler of [
    restored.sample,
    w.sample,
    (u, v) => w.sample(u, v, full, false),
  ]) {
    assert.deepEqual(
      bytes((u, v) => sampler(signed(u), signed(v))),
      original,
    );
  }
  for (const [u, v] of [
    [-0, -0],
    [-0, 0.5],
    [0.5, -0],
    [-0, 1],
    [1, -0],
  ]) {
    const raised = w.sample(u, v, full);
    assert.deepEqual(raised, restored.sample(u || 0, v || 0));
    assert(Object.is(raised[2], 0));
  }
});
