import test from "node:test";
import assert from "node:assert/strict";
import { defineEvaluation } from "./contract.mts";
import { createFixtureInstance } from "./instance-witness.mts";
import { definition, input, prior, REV } from "./fixtures.mjs";
const seed = (raw = "petal") => ({
  algorithm: "frozen-mulberry32",
  hash: "fnv1a-utf16-code-units",
  namespace: "legacy-raw",
  sourceRevision: REV,
  input: raw,
});
const make = (
  id = "plant/A",
  s = seed(),
  order = { kind: "ordinal-organ-id" },
  d = defineEvaluation(definition()),
) => createFixtureInstance(d, id, s, order);
const code = (fn, c) => assert.throws(fn, (e) => e.code === c);
test("first frame uses exact frozen raw-seed vectors assigned by stable organ ID", () => {
  const a = make();
  const r = a.step(input());
  assert.deepEqual(
    r.draws.map((x) => [x.organId, x.value * 4294967296]),
    prior.canonicalExpected.map((id, i) => [id, prior.vectors[1].uint32[i]]),
  );
  assert.ok(Object.isFrozen(r) && Object.isFrozen(r.draws));
});
test("fixed explicit host input sequence replays without global clock", () => {
  const a = make(),
    b = make();
  const sequence = [
    input(),
    input({
      elapsedSeconds: 0.125,
      deltaSeconds: 0.125,
      stage: "opening",
      bloom: 0.25,
    }),
    input({ elapsedSeconds: 0.25, deltaSeconds: 0.125, bloom: 0.75 }),
  ];
  assert.deepEqual(
    sequence.map((x) => a.step(x)),
    sequence.map((x) => b.step(x)),
  );
});
test("changing raw seed changes observations, never rewrites input namespace", () => {
  assert.notDeepEqual(
    make().step(input()).draws,
    make("plant/A", seed("another")).step(input()).draws,
  );
});
test("reordered definition input preserves canonical ID-to-draw assignment", () => {
  const raw = definition();
  raw.graph.nodes.reverse();
  const d = defineEvaluation(raw);
  assert.deepEqual(
    make().step(input()).draws,
    make("plant/A", seed(), { kind: "ordinal-organ-id" }, d).step(input())
      .draws,
  );
});
test("ordinal traversal is UTF16 code-unit order, never locale/name order", () => {
  const raw = definition();
  raw.graph.nodes[0].id = "root";
  for (const [n, id] of [
    [raw.graph.nodes[1], "Z"],
    [raw.graph.nodes[2], "ä"],
  ]) {
    n.id = id;
    n.parent = "root";
    n.attachment.carrier = "root";
  }
  const d = defineEvaluation(raw);
  assert.deepEqual(
    make("plant/A", seed(), { kind: "ordinal-organ-id" }, d)
      .step(input())
      .draws.map((x) => x.organId),
    ["Z", "root", "ä"],
  );
});
test("legacy traversal preserves explicit source order and does not claim canonical parity", () => {
  const order = {
    kind: "legacy-traversal",
    organIds: ["o-22", "o-10", "o-21"],
  };
  const r = make("plant/A", seed(), order).step(input());
  assert.deepEqual(
    r.draws.map((x) => x.organId),
    order.organIds,
  );
  assert.equal(r.draws[0].value * 4294967296, prior.vectors[1].uint32[0]);
  assert.notDeepEqual(r.draws, make().step(input()).draws);
});
test("invalid seed namespace/algorithm/revision are rejected, no implicit new RNG", () => {
  for (const patch of [
    { namespace: "lc/core/v2" },
    { algorithm: "other" },
    { hash: "utf8" },
    { sourceRevision: "main" },
    { input: 7 },
    { extra: true },
  ])
    code(() => make("plant/A", { ...seed(), ...patch }), "seed");
});
test("legacy ordering rejects duplicate, missing and foreign keys", () => {
  for (const ids of [
    ["o-10", "o-21"],
    ["o-10", "o-21", "o-21"],
    ["o-10", "o-21", "other"],
  ])
    code(
      () =>
        make("plant/A", seed(), { kind: "legacy-traversal", organIds: ids }),
      "order",
    );
});
test("reset rewinds only A RNG and state while B and shared immutable definition survive", () => {
  const d = defineEvaluation(definition());
  const a = make("plant/A", seed(), { kind: "ordinal-organ-id" }, d),
    b = make("plant/B", seed(), { kind: "ordinal-organ-id" }, d);
  assert.equal(a.definition, b.definition);
  const first = a.step(input());
  b.step(input({ instanceId: "plant/B" }));
  a.step(input({ elapsedSeconds: 0.125, deltaSeconds: 0.125 }));
  const before = b.snapshot();
  a.reset();
  assert.deepEqual(b.snapshot(), before);
  assert.equal(a.definition, d);
  assert.equal(a.snapshot().rngDraws, 0);
  assert.deepEqual(a.step(input()), first);
});
test("interleaved instance calls match isolated reference histories", () => {
  const a = make(),
    b = make("plant/B"),
    ar = make(),
    br = make("plant/B");
  const actualA = [],
    actualB = [];
  for (const t of [0, 0.125, 0.25]) {
    actualB.push(
      b.step(
        input({
          instanceId: "plant/B",
          elapsedSeconds: t,
          deltaSeconds: t ? 0.125 : 0,
        }),
      ),
    );
    actualA.push(
      a.step(input({ elapsedSeconds: t, deltaSeconds: t ? 0.125 : 0 })),
    );
  }
  assert.deepEqual(
    actualA,
    [0, 0.125, 0.25].map((t) =>
      ar.step(input({ elapsedSeconds: t, deltaSeconds: t ? 0.125 : 0 })),
    ),
  );
  assert.deepEqual(
    actualB,
    [0, 0.125, 0.25].map((t) =>
      br.step(
        input({
          instanceId: "plant/B",
          elapsedSeconds: t,
          deltaSeconds: t ? 0.125 : 0,
        }),
      ),
    ),
  );
});
test("same-instance reentry/reset rejected while nested other-instance step succeeds", () => {
  const a = make(),
    b = make("plant/B");
  a.step(input(), () => {
    code(() => a.step(input()), "reentrancy");
    code(() => a.reset(), "reentrancy");
    b.step(input({ instanceId: "plant/B" }));
  });
  assert.equal(a.snapshot().frames, 1);
  assert.equal(b.snapshot().frames, 1);
});
test("throwing test observer rolls back all cursor/state and preserves replay", () => {
  const a = make();
  assert.throws(
    () =>
      a.step(input(), () => {
        throw new Error("observer fault");
      }),
    /observer fault/,
  );
  assert.equal(a.snapshot().frames, 0);
  assert.equal(a.snapshot().rngDraws, 0);
  assert.deepEqual(a.step(input()), make().step(input()));
});
test("clock rewind/mismatched delta do not advance RNG or mutate state", () => {
  const a = make();
  a.step(input());
  const before = a.snapshot();
  for (const x of [
    input({ elapsedSeconds: 0.2, deltaSeconds: 0.1 }),
    input({ elapsedSeconds: 0, deltaSeconds: 0.1 }),
  ])
    code(() => a.step(x), "clock");
  assert.deepEqual(a.snapshot(), before);
  a.step(input({ elapsedSeconds: 0.1, deltaSeconds: 0.1 }));
  code(() => a.step(input()), "clock");
});
test("reset begins a new host-relative epoch and never edits the shared graph", () => {
  const a = make();
  const before = JSON.stringify(a.definition);
  code(() => a.step(input({ elapsedSeconds: 10, deltaSeconds: 1 })), "clock");
  a.step(input());
  a.reset();
  assert.equal(a.snapshot().elapsedSeconds, null);
  assert.equal(JSON.stringify(a.definition), before);
});
test("seed and traversal getters are rejected without executing them", () => {
  let calls = 0;
  const s = seed();
  Object.defineProperty(s, "input", {
    enumerable: true,
    get() {
      calls++;
      return "petal";
    },
  });
  code(() => make("plant/A", s), "seed");
  const ids = ["o-10", "o-21", "o-22"];
  Object.defineProperty(ids, 1, {
    enumerable: true,
    get() {
      calls++;
      return "o-21";
    },
  });
  code(
    () => make("plant/A", seed(), { kind: "legacy-traversal", organIds: ids }),
    "order",
  );
  assert.equal(calls, 0);
});
test("mutable caller seed/traversal cannot change the retained instance", () => {
  const s = seed(),
    o = { kind: "legacy-traversal", organIds: ["o-22", "o-10", "o-21"] };
  const a = make("plant/A", s, o);
  s.input = "altered";
  o.organIds.reverse();
  const r = a.step(input());
  assert.equal(a.seed.input, "petal");
  assert.deepEqual(
    r.draws.map((x) => x.organId),
    ["o-22", "o-10", "o-21"],
  );
  assert.ok(Object.isFrozen(a.seed) && Object.isFrozen(a.order.organIds));
});
test("failed observer after prior success preserves the nonzero RNG cursor", () => {
  const a = make(),
    b = make();
  a.step(input());
  b.step(input());
  const next = input({ elapsedSeconds: 0.125, deltaSeconds: 0.125 });
  const before = a.snapshot();
  assert.throws(
    () =>
      a.step(next, () => {
        throw new Error("fault after initial frame");
      }),
    /fault after/,
  );
  assert.deepEqual(a.snapshot(), before);
  assert.deepEqual(a.step(next), b.step(next));
});
test("async observer is outside the synchronous witness and cannot commit", () => {
  const a = make();
  code(() => a.step(input(), () => Promise.resolve()), "reentrancy");
  assert.equal(a.snapshot().frames, 0);
  assert.equal(a.snapshot().rngDraws, 0);
});
