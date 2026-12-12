import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import test from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import { runInNewContext } from "node:vm";
import ts from "typescript";

const root = fileURLToPath(new URL("../../../../", import.meta.url));
const frozen = "6c3604f3b660f96d1cb708fa9261b44c0e8a78d5";
const sourceHashes = {
  "lib/flowers/wind.ts":
    "9bdb7211c382ca629a1c035777ee4058c1b4f68403b5b182254c93e7a285fcb1",
  "lib/flowers/structure.ts":
    "35ff0b52f20c5175d803e43954c0b6a9954531ff3a292d97fbddbaf5a648d50e",
  "components/flowers/FlowerPlant.tsx":
    "4ad32b088aaf18b7302281d7bf41bfd6e545b3527e8822e42ab74b168459b83f",
  "components/flowers/torenia/Torenia.tsx":
    "313bf9b8aa7ad6056c179ec60f4bb5e5abd49a2e338a0cd931e972f2b05b0881",
  "tests/wind.test.ts":
    "c27d4af6dcdbec562c5d69a8db1dde6f18044fea0d0ec12c55fde55ab5397b66",
} as const;

function frozenSource(path: keyof typeof sourceHashes): string {
  const exact = execFileSync("git", ["show", `${frozen}:${path}`], {
    cwd: root,
  });
  assert.equal(
    createHash("sha256").update(exact).digest("hex"),
    sourceHashes[path],
  );
  assert.deepEqual(
    readFileSync(new URL(path, new URL("../../../../", import.meta.url))),
    exact,
  );
  return exact.toString("utf8");
}

const sources = Object.fromEntries(
  Object.keys(sourceHashes).map((p) => [
    p,
    frozenSource(p as keyof typeof sourceHashes),
  ]),
);
const wind = await import("../../../../lib/flowers/wind.js");
const { BASE_STRUCTURE } = await import("../../../../lib/flowers/structure.js");

function findExactlyOne<T extends ts.Node>(
  file: ts.SourceFile,
  guard: (node: ts.Node) => node is T,
): T {
  const matches: T[] = [];
  function visit(node: ts.Node) {
    if (guard(node)) matches.push(node);
    ts.forEachChild(node, visit);
  }
  visit(file);
  assert.equal(matches.length, 1, `frozen ${file.fileName} shape changed`);
  return matches[0]!;
}

const plant = ts.createSourceFile(
  "FlowerPlant.tsx",
  sources["components/flowers/FlowerPlant.tsx"]!,
  ts.ScriptTarget.Latest,
  true,
  ts.ScriptKind.TSX,
);
const dropAssignment = findExactlyOne(
  plant,
  (node): node is ts.BinaryExpression =>
    ts.isBinaryExpression(node) &&
    node.operatorToken.kind === ts.SyntaxKind.EqualsToken &&
    node.left.getText(plant) === "motion.current.drop",
);
const positionCall = findExactlyOne(
  plant,
  (node): node is ts.CallExpression =>
    ts.isCallExpression(node) &&
    node.expression.getText(plant) === "head.current.position.set" &&
    node.arguments.length === 3 &&
    node.arguments[0]!.getText(plant) === "motion.current.x" &&
    node.arguments[2]!.getText(plant) === "motion.current.z",
);
const frozenVertical = runInNewContext(
  `(motion, bendingLength, growth, structure) => {
    motion.current.drop = ${dropAssignment.right.getText(plant)};
    return { drop: motion.current.drop, headY: ${positionCall.arguments[1]!.getText(plant)} };
  }`,
) as (
  motion: { current: { x: number; z: number; drop: number } },
  bendingLength: number,
  growth: { current: number },
  structure: { stemLength: number },
) => { drop: number; headY: number };

const torenia = ts.createSourceFile(
  "Torenia.tsx",
  sources["components/flowers/torenia/Torenia.tsx"]!,
  ts.ScriptTarget.Latest,
  true,
  ts.ScriptKind.TSX,
);
const definition = findExactlyOne(
  torenia,
  (node): node is ts.VariableDeclaration =>
    ts.isVariableDeclaration(node) &&
    node.name.getText(torenia) === "toreniaStructure",
);
assert.ok(
  definition.initializer &&
    ts.isObjectLiteralExpression(definition.initializer),
);
const stemLengthProp = definition.initializer.properties.find(
  (node): node is ts.PropertyAssignment =>
    ts.isPropertyAssignment(node) &&
    node.name.getText(torenia) === "stemLength",
);
assert.ok(stemLengthProp && ts.isNumericLiteral(stemLengthProp.initializer));
const stemLength = Number(stemLengthProp.initializer.text);
const gustFixture = ts.createSourceFile(
  "wind.test.ts",
  sources["tests/wind.test.ts"]!,
  ts.ScriptTarget.Latest,
  true,
);
const gustTarget = findExactlyOne(
  gustFixture,
  (node): node is ts.VariableDeclaration =>
    ts.isVariableDeclaration(node) &&
    node.name.getText(gustFixture) === "target",
);
assert.ok(
  gustTarget.initializer && ts.isConditionalExpression(gustTarget.initializer),
);
const frozenGust = runInNewContext(
  `(time, profile, windLoad, gustEnvelope) => ${gustTarget.initializer.getText(gustFixture)}`,
) as (
  time: number,
  profile: typeof wind.WIND_PROFILES.torenia,
  load: typeof wind.windLoad,
  gust: typeof wind.gustEnvelope,
) => number;

const profile = wind.WIND_PROFILES.torenia;
const toreniaReplayProfile = {
  stiffness: profile.stiffness,
  damping: profile.damping,
  bendingLength: wind.freeStemLength({
    ...BASE_STRUCTURE,
    layers: [],
    stemLength,
  }),
  stemLength,
};

const sourceUrl = new URL(
  "../../src/legacy-plant-spring-replay-preview/index.ts",
  import.meta.url,
);
const emitted = process.env.LC_PLANT_SPRING_EMITTED;
const entry = emitted ? pathToFileURL(emitted) : sourceUrl;
const preview = existsSync(entry)
  ? ((await import(
      entry.href
    )) as typeof import("../../src/legacy-plant-spring-replay-preview/index.js"))
  : undefined;
function previewFactory() {
  assert.equal(
    typeof preview?.createPlantSpringReplay,
    "function",
    "plant replay is not implemented",
  );
  return preview!.createPlantSpringReplay;
}

const base = { observedSeconds: 0, bloom: 0.25, growth: 0.4 };
const dt = 1 / 120;
const zeroTarget = { targetX: 0, targetZ: 0 };
const advance = (
  replay: ReturnType<ReturnType<typeof previewFactory>>,
  observedSeconds: number,
  input: Partial<Parameters<typeof replay.advance>[0]> = {},
) =>
  replay.advance({
    observedSeconds,
    growth: 0.4,
    bloom: 0.25,
    targetX: 0.2,
    targetZ: -0.3,
    ...input,
  });

test("actual frozen Torenia gust/recovery spring, rise and drop match at every tick on signed axes", () => {
  const replay = previewFactory()(toreniaReplayProfile, base);
  const x = { value: 0, velocity: 0 };
  const z = { value: 0, velocity: 0 };
  let largest = 0;
  for (let i = 0; i < 3600; i++) {
    const time = i / 120;
    // Reuse the actual authored gust expression at fixed ticks, not its 30 Hz host cadence.
    const targetX = frozenGust(time, profile, wind.windLoad, wind.gustEnvelope);
    const targetZ = -targetX * 0.3; // Deliberately signed explicit input, not V1 Z force resolution.
    const bloom = i / 3599;
    const growth = i < 1200 ? 0.15 + (0.85 * i) / 1200 : 1;
    wind.stepPlantSpring(x, targetX, dt, profile);
    wind.stepPlantSpring(z, targetZ, dt, profile);
    const actual = advance(replay, (i + 1) / 120, {
      targetX,
      targetZ,
      bloom,
      growth,
    });
    assert.equal(actual.ticks, i + 1, `fixed tick ${i}`);
    assert.equal(actual.simulatedSeconds, (i + 1) / 120);
    assert.equal(actual.observedSeconds, (i + 1) / 120);
    assert.deepEqual(actual.spring.x, x, `x at ${i}`);
    assert.deepEqual(actual.spring.z, z, `z at ${i}`);
    const vertical = frozenVertical(
      { current: { x: x.value, z: z.value, drop: 0 } },
      toreniaReplayProfile.bendingLength,
      { current: growth },
      toreniaReplayProfile,
    );
    assert.deepEqual(actual.motion, { x: x.value, z: z.value, ...vertical });
    assert.equal(actual.growth, growth);
    assert.equal(actual.bloom, bloom);
    largest = Math.max(largest, Math.abs(x.value));
  }
  assert.ok(largest > 0.01 && largest < 1);
  assert.ok(Math.abs(replay.snapshot().motion.x) < 1e-6);
});

test("fixed-step batches and fractional partitions agree for identical per-tick targets", () => {
  const create = previewFactory();
  const a = create(toreniaReplayProfile, base);
  const b = create(toreniaReplayProfile, base);
  for (let block = 0; block < 40; block++) {
    const input = { targetX: (block % 3) * 0.1, targetZ: -(block % 5) * 0.02 };
    const start = block * 6;
    for (const fraction of [0.25, 1.25, 2.5, 4, 5.5, 6])
      advance(a, (start + fraction) / 120, input);
    advance(b, (start + 6) / 120, input);
    assert.deepEqual(a.snapshot(), b.snapshot());
  }
  assert.equal(a.snapshot().ticks, 240);
  const c = create(toreniaReplayProfile, base);
  assert.equal(advance(c, dt * 0.99999).ticks, 0);
  assert.equal(advance(c, dt).ticks, 1);
  const unchanged = c.snapshot();
  assert.deepEqual(advance(c, dt), unchanged);
});

test("nominal 50 ms partitions preserve fractional carry over a long run", () => {
  for (const stepMs of [25, 50]) {
    const replay = previewFactory()(toreniaReplayProfile, base);
    // Start between tick boundaries; sample from integer milliseconds to avoid
    // introducing accumulated drift in the caller's observed timestamps.
    for (let ms = 5; ms <= 180_005; ms += stepMs) {
      advance(replay, ms / 1000, zeroTarget);
    }
    assert.equal(replay.snapshot().ticks, 21_600, `${stepMs} ms cadence`);
    const boundary = advance(replay, 180.025, zeroTarget);
    assert.equal(
      boundary.ticks,
      21_603,
      `${stepMs} ms cadence at the tick boundary`,
    );
    assert.equal(boundary.simulatedSeconds, 180.025);
  }
});

test("nominal 50 ms partitions preserve fractional carry after rebasing from pause", () => {
  const replay = previewFactory()(toreniaReplayProfile, base);
  advance(replay, 100, { ...zeroTarget, paused: true });
  const resumedAt = 3600;
  assert.equal(advance(replay, resumedAt, zeroTarget).ticks, 0);
  for (let ms = 5; ms <= 4_005; ms += 50) {
    advance(replay, resumedAt + ms / 1000, zeroTarget);
  }
  assert.equal(replay.snapshot().ticks, 480);
  const boundary = advance(replay, resumedAt + 4.025, zeroTarget);
  assert.equal(boundary.ticks, 483);
  assert.equal(boundary.simulatedSeconds, 4.025);
});

test("the inclusive 50 ms gap tolerance preserves carry only for ordinary samples", () => {
  const cases = [
    { elapsed: 0.05, nextTicks: 7 },
    { elapsed: 0.05 + 1e-9 / 120, nextTicks: 7 },
    { elapsed: 0.05 + 2e-9 / 120, nextTicks: 6 },
  ];
  for (const { elapsed, nextTicks } of cases) {
    const replay = previewFactory()(toreniaReplayProfile, base);
    const anchor = 1 / 256; // Exact binary64 timestamp, less than one tick.
    assert.equal(advance(replay, anchor, zeroTarget).ticks, 0);
    const now = anchor + elapsed;
    assert.equal(advance(replay, now, zeroTarget).ticks, 6);
    assert.equal(advance(replay, now + 0.6 * dt, zeroTarget).ticks, nextTicks);
    assert.equal(advance(replay, now + dt, zeroTarget).ticks, 7);
  }
});

test("long unobserved gaps accept six ticks once and discard both the stale gap and old fractional carry", () => {
  const create = previewFactory();
  const a = create(toreniaReplayProfile, base);
  const b = create(toreniaReplayProfile, base);
  assert.equal(advance(a, dt / 2).ticks, 0);
  const gap = advance(a, 1000);
  assert.equal(gap.observedSeconds, 1000);
  assert.equal(gap.ticks, 6);
  assert.equal(gap.simulatedSeconds, 0.05);
  assert.deepEqual(gap.spring, advance(b, 0.05).spring);
  assert.equal(advance(a, 1000 + dt / 2).ticks, 6);
  assert.equal(advance(a, 1000 + dt).ticks, 7);
});

test("pause freezes stage and spring, and the first resume sample establishes a fresh observed origin", () => {
  const replay = previewFactory()(toreniaReplayProfile, base);
  const moved = advance(replay, 1.5 * dt);
  const frozen = advance(replay, 1.5 * dt, {
    paused: true,
    growth: 0.9,
    bloom: 1,
  });
  assert.deepEqual(frozen, { ...moved, paused: true });
  assert.deepEqual(advance(replay, 103, { paused: true }), {
    ...frozen,
    observedSeconds: 103,
  });
  const resumed = advance(replay, 200, { growth: 1, bloom: 1 });
  assert.equal(resumed.observedSeconds, 200);
  assert.equal(resumed.ticks, 1);
  assert.equal(resumed.bloom, 1);
  assert.equal(resumed.growth, 1);
  assert.deepEqual(resumed.spring, moved.spring);
  assert.equal(advance(replay, 200 + 0.5 * dt).ticks, 1);
  assert.equal(advance(replay, 200 + dt).ticks, 2);
});

test("reduced motion zeros the target but retains actual V1 spring relaxation", () => {
  const replay = previewFactory()(toreniaReplayProfile, base);
  const moving = advance(replay, 0.05);
  assert.ok(moving.spring.x.value !== 0 && moving.spring.z.velocity !== 0);
  const x = { ...moving.spring.x };
  const z = { ...moving.spring.z };
  for (let tick = 7; tick <= 180; tick++) {
    wind.stepPlantSpring(x, 0, dt, profile);
    wind.stepPlantSpring(z, 0, dt, profile);
    const actual = advance(replay, tick / 120, {
      reducedMotion: true,
      targetX: 9,
      targetZ: -4,
    });
    assert.deepEqual(actual.spring, { x, z });
  }
  assert.ok(Math.abs(replay.snapshot().motion.x) < Math.abs(moving.motion.x));
});

test("absolute seek and reset discard clocks, velocity, carry and history without replaying missing inputs", () => {
  const create = previewFactory();
  const baseline = { observedSeconds: 12, bloom: 0.8, growth: 0.6 };
  const a = create(toreniaReplayProfile, baseline);
  const b = create(toreniaReplayProfile, baseline);
  advance(a, 12.02, { targetX: 0.7, targetZ: -0.7 });
  advance(b, 200, { paused: true });
  const stage = { observedSeconds: 0.125, bloom: 0.72, growth: 0.32 };
  const fresh = create(toreniaReplayProfile, stage).snapshot();
  assert.deepEqual(a.seek(stage), fresh);
  assert.deepEqual(b.seek(stage), fresh);
  assert.equal(fresh.observedSeconds, 0.125);
  assert.equal(fresh.bloom, 0.72);
  assert.equal(fresh.growth, 0.32);
  assert.equal(fresh.simulatedSeconds, 0);
  assert.equal(fresh.motion.headY, -(1 - 0.32) * stemLength);
  const shortlyAfterSeek = stage.observedSeconds + 0.75 * dt;
  assert.equal(advance(a, shortlyAfterSeek).ticks, 0);
  assert.deepEqual(a.snapshot(), advance(b, shortlyAfterSeek));
  assert.equal(advance(a, stage.observedSeconds + 1.75 * dt).ticks, 1);
  assert.deepEqual(
    a.reset(),
    create(toreniaReplayProfile, baseline).snapshot(),
  );
  assert.deepEqual(b.reset(), a.snapshot());
  assert.equal(advance(a, 12 + dt / 2).ticks, 0);
  assert.equal(advance(a, 12 + dt).ticks, 1);
});

test("resolved growth and bloom stay separate; bent-drop uses free length but rise uses stem length", () => {
  const halfSupported = {
    ...toreniaReplayProfile,
    bendingLength: stemLength * 0.5,
  };
  const replay = previewFactory()(halfSupported, base);
  const first = advance(replay, dt, { growth: 0.7, bloom: 0.1 });
  assert.ok(first.motion.drop > 0);
  const expected = frozenVertical(
    { current: { x: first.motion.x, z: first.motion.z, drop: 0 } },
    halfSupported.bendingLength,
    { current: 0.7 },
    halfSupported,
  );
  assert.deepEqual(
    { drop: first.motion.drop, headY: first.motion.headY },
    { ...expected },
  );
  const onlyBloom = advance(replay, dt, { growth: 0.7, bloom: 1 });
  assert.notEqual(onlyBloom.bloom, first.bloom);
  assert.deepEqual(onlyBloom.motion, first.motion);
  assert.deepEqual(onlyBloom.spring, first.spring);
});

test("snapshots, constructor inputs, and separately created instances cannot share mutable replay state", () => {
  const create = previewFactory();
  const authored = { ...toreniaReplayProfile };
  const baseline = { ...base };
  const a = create(authored, baseline);
  const b = create(authored, baseline);
  const aMoved = advance(a, dt);
  const witness = a.snapshot();
  aMoved.spring.x.value = 99;
  aMoved.spring.z.velocity = 99;
  aMoved.motion.x = 99;
  aMoved.bloom = 0;
  authored.damping = 0;
  baseline.bloom = 0;
  assert.deepEqual(a.snapshot(), witness);
  assert.deepEqual(b.snapshot(), create(toreniaReplayProfile, base).snapshot());
  assert.deepEqual(advance(a, 2 * dt), advance(b, 2 * dt));
  assert.equal(a.reset().bloom, base.bloom);
});

test("invalid measurements and finite-overflow transitions never partially update replay state", () => {
  const create = previewFactory();
  for (const invalid of [
    { stiffness: Number.NaN },
    { stiffness: -1 },
    { stiffness: 1e300, damping: 1e300 },
    { damping: -0.1 },
    { bendingLength: 0 },
    { stemLength: Infinity },
  ])
    assert.throws(
      () => create({ ...toreniaReplayProfile, ...invalid }, base),
      RangeError,
    );
  for (const invalid of [
    { observedSeconds: Infinity },
    { observedSeconds: -1 },
    { growth: -0.1 },
    { bloom: 1.1 },
  ])
    assert.throws(
      () => create(toreniaReplayProfile, { ...base, ...invalid }),
      RangeError,
    );

  const replay = create(toreniaReplayProfile, base);
  advance(replay, 0.5 * dt);
  const before = replay.snapshot();
  for (const [time, patch] of [
    [0, {}],
    [NaN, {}],
    [dt, { growth: Infinity }],
    [dt, { bloom: NaN }],
    [dt, { targetZ: NaN }],
    [dt, { targetX: 1e308 }],
    [dt, { targetZ: 1e160 }], // finite spring, overflow in V1's squared drop term
    [dt, { paused: 1 }],
  ] as const)
    assert.throws(
      () => advance(replay, time, patch as Parameters<typeof advance>[2]),
      (error) => error instanceof TypeError || error instanceof RangeError,
    );
  assert.throws(() => replay.seek({ ...base, growth: 1.1 }), RangeError);
  assert.deepEqual(replay.snapshot(), before);
  const control = create(toreniaReplayProfile, base);
  advance(control, 0.5 * dt);
  assert.deepEqual(advance(replay, dt), advance(control, dt));
});

test("finite targets cannot overflow exported headY when growth is low", () => {
  const replay = previewFactory()(
    { ...toreniaReplayProfile, stemLength: Number.MAX_VALUE },
    { ...base, growth: 0 },
  );
  const initial = replay.snapshot();
  assert.throws(
    () => advance(replay, dt, { targetX: 1e154, targetZ: 0, growth: 0 }),
    /headY must be finite/,
  );
  assert.deepEqual(replay.snapshot(), initial);
});

if (emitted) {
  test("emitted module executes in an ES2022-only VM without imports or a host clock", () => {
    const exports =
      {} as typeof import("../../src/legacy-plant-spring-replay-preview/index.js");
    runInNewContext(
      readFileSync(emitted, "utf8"),
      {
        exports,
        Date: undefined,
        performance: undefined,
        setTimeout: undefined,
        setInterval: undefined,
      },
      {
        filename: emitted,
        timeout: 1000,
        contextCodeGeneration: { strings: false, wasm: false },
      },
    );
    const replay = exports.createPlantSpringReplay(toreniaReplayProfile, base);
    const seen = advance(replay, dt);
    const want = advance(previewFactory()(toreniaReplayProfile, base), dt);
    assert.deepEqual(structuredClone(seen), want);
    const seek = replay.seek({ observedSeconds: 912, bloom: 0.5, growth: 1 });
    assert.equal(seek.ticks, 0);
    assert.equal(seek.bloom, 0.5);
    assert.equal(seek.observedSeconds, 912);
  });
}
