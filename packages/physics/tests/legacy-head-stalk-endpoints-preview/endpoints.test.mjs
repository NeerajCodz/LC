import test from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import vm from "node:vm";
import ts from "typescript";
import {
  REPO,
  THREE,
  attachments,
  lantana,
  lantanaLeaf,
  canna,
} from "./frozen-v1.mjs";

const runtimePath = resolve(
  REPO,
  "packages/physics/src/legacy-head-stalk-endpoints-preview/index.ts",
);
let writer;
function loadWriter() {
  if (writer) return writer;
  assert.ok(
    existsSync(runtimePath),
    "Missing neutral endpoint writer implementation",
  );
  const program = ts.createProgram([runtimePath], {
    target: ts.ScriptTarget.ES2022,
    module: ts.ModuleKind.CommonJS,
    strict: true,
    types: [],
    lib: ["lib.es2022.d.ts"],
    skipLibCheck: true,
  });
  const diagnostics = ts.getPreEmitDiagnostics(program);
  assert.equal(
    diagnostics.length,
    0,
    diagnostics
      .map((d) => ts.flattenDiagnosticMessageText(d.messageText, "\n"))
      .join("\n"),
  );
  const emitted = [];
  program.emit(undefined, (name, code) => {
    if (name.endsWith(".js")) emitted.push(code);
  });
  assert.equal(
    emitted.length,
    1,
    "Preview must remain a self-contained runtime",
  );
  const sandbox = {
    exports: {},
    Float64Array,
    ArrayBuffer,
    require(specifier) {
      throw new Error(`Runtime import denied: ${specifier}`);
    },
  };
  for (const name of [
    "process",
    "window",
    "document",
    "navigator",
    "performance",
    "requestAnimationFrame",
    "Date",
    "THREE",
  ]) {
    Object.defineProperty(sandbox, name, {
      get() {
        throw new Error(`Runtime global denied: ${name}`);
      },
    });
  }
  new vm.Script(emitted[0], {
    filename: "emitted-head-stalk-endpoints.js",
  }).runInNewContext(sandbox);
  writer = sandbox.exports.writeLegacyHeadStalkEndpointsPreview;
  assert.equal(typeof writer, "function");
  return writer;
}

const state = (head = new THREE.Matrix4(), overrides = {}) => ({
  stemLength: lantanaLeaf.LANTANA_SHOOT_LENGTH,
  supportHeight: 0,
  growth: 0.45,
  motion: { x: 0.2, z: -0.12, drop: 0.025 },
  head,
  ...overrides,
});
const input = (root, tip, s) => ({
  root,
  tip,
  head: Float64Array.from(s.head.elements),
  stemLength: s.stemLength,
  supportHeight: s.supportHeight,
  growth: s.growth,
  motion: { ...s.motion },
});
function expected(root, tip, s) {
  return [root, tip].flatMap((point) => {
    const position = new THREE.Vector3(...point);
    attachments.writeHeadAttachmentVertex(
      position,
      new THREE.Vector3(0, 1, 0),
      root,
      tip,
      s,
    );
    return position.toArray();
  });
}
function close(actual, want, tolerance = 2e-12) {
  assert.equal(actual.length, want.length);
  actual.forEach((value, i) =>
    assert.ok(
      Math.abs(value - want[i]) <= tolerance,
      `${i}: ${value} vs ${want[i]}`,
    ),
  );
}
const peduncles = lantana.LANTANA_STALKS.slice(0, 2);

test("writes each actual axillary peduncle pair using frozen V1, not receptacle axes", () => {
  const write = loadWriter();
  assert.equal(lantana.LANTANA_HEADS.length, 2);
  assert.equal(peduncles.length, 2);
  const s = state(
    new THREE.Matrix4().makeRotationX(0.13).setPosition(0.2, -0.025, -0.12),
  );
  for (const [i, stalk] of peduncles.entries()) {
    assert.equal(stalk.name, "axillary lantana peduncle");
    const root = stalk.points[0],
      tip = stalk.points.at(-1);
    const node = lantanaLeaf.LANTANA_LEAF_NODES[i ? 4 : 6];
    assert.deepEqual(root, [
      0.025 * Math.sin(node.t * Math.PI),
      -1.8 * (1 - node.t),
      0,
    ]);
    assert.deepEqual(tip, lantana.LANTANA_HEADS[i]);
    const out = new Float64Array(6).fill(999);
    assert.equal(write(out, input(root, tip, s)), out);
    assert.deepEqual([...out], expected(root, tip, s));
  }
});

test("matches actual V1 across independently supplied head, growth, support and motion", () => {
  const write = loadWriter();
  const heads = [
    new THREE.Matrix4(),
    new THREE.Matrix4()
      .makeRotationFromEuler(new THREE.Euler(0.33, -0.71, 0.22))
      .setPosition(-0.4, 0.19, 0.27),
    new THREE.Matrix4().set(
      1.2,
      0.3,
      -0.1,
      0.2,
      0,
      0.7,
      0.2,
      -0.6,
      0.13,
      0,
      1.7,
      0.5,
      0,
      0,
      0,
      1,
    ),
  ];
  const motions = [
    { x: 0, z: 0, drop: 0 },
    { x: 0.2, z: -0.12, drop: 0.025 },
    { x: -0.4, z: 0.33, drop: -0.06 },
  ];
  for (const head of heads)
    for (const growth of [-0.2, 0, 0.03, 0.45, 1, 1.2])
      for (const supportHeight of [-0.2, 0, 0.5, 0.9, 1, 1.1])
        for (const motion of motions)
          for (const stalk of peduncles) {
            const root = stalk.points[0],
              tip = stalk.points.at(-1);
            const s = state(head, { growth, supportHeight, motion });
            const out = write(new Float64Array(6), input(root, tip, s));
            assert.deepEqual([...out], expected(root, tip, s));
            const stemRoot = new THREE.Vector3(...root);
            attachments.writeStemVertex(
              stemRoot,
              new THREE.Vector3(0, 1, 0),
              s,
            );
            close([...out.slice(0, 3)], stemRoot.toArray());
            close(
              [...out.slice(3)],
              new THREE.Vector3(...tip).applyMatrix4(head).toArray(),
              0,
            );
          }
});

test("keeps roots in frozen nodes 6 and 4 rather than reconstructing stalk endpoints", () => {
  const write = loadWriter();
  for (const growth of [0, 0.45, 1])
    for (const supportHeight of [0, 0.7]) {
      const s = state(
        new THREE.Matrix4().makeRotationZ(0.9).setPosition(0.3, -0.8, 0.7),
        { growth, supportHeight },
      );
      for (const [i, stalk] of peduncles.entries()) {
        const out = write(
          new Float64Array(6),
          input(stalk.points[0], stalk.points.at(-1), s),
        );
        const node = lantanaLeaf.LANTANA_LEAF_NODES[i ? 4 : 6];
        const socket = new THREE.Vector3().setFromMatrixPosition(
          attachments.writeStemNodeMatrix(new THREE.Matrix4(), node, s),
        );
        close([...out.slice(0, 3)], socket.toArray());
      }
    }
});

test("head change moves only tip, while independently changed stem state moves only root", () => {
  const write = loadWriter();
  for (const stalk of peduncles) {
    const root = stalk.points[0],
      tip = stalk.points.at(-1);
    const a = state(
      new THREE.Matrix4().makeRotationX(0.2).setPosition(0.3, -0.7, 0.2),
    );
    const b = state(
      new THREE.Matrix4().makeRotationY(-0.8).setPosition(-0.6, 0.2, -0.4),
    );
    const c = {
      ...a,
      growth: 0.8,
      supportHeight: 0.6,
      motion: { x: -0.3, z: 0.4, drop: 0.08 },
    };
    const run = (s) => [...write(new Float64Array(6), input(root, tip, s))];
    const aa = run(a),
      bb = run(b),
      cc = run(c);
    close(aa.slice(0, 3), bb.slice(0, 3));
    assert.notDeepEqual(aa.slice(3), bb.slice(3));
    assert.notDeepEqual(aa.slice(0, 3), cc.slice(0, 3));
    assert.deepEqual(aa.slice(3), cc.slice(3));
  }
});

test("retains V1 transform-plus-correction rounding, not direct root substitution", () => {
  const write = loadWriter(),
    stalk = peduncles[0];
  const root = stalk.points[0],
    tip = stalk.points.at(-1);
  const s = state(new THREE.Matrix4().makeTranslation(1e16, -1e16, 1e16));
  const out = write(new Float64Array(6), input(root, tip, s));
  const stemRoot = new THREE.Vector3(...root);
  attachments.writeStemVertex(stemRoot, new THREE.Vector3(0, 1, 0), s);
  assert.deepEqual([...out], expected(root, tip, s));
  assert.notDeepEqual(
    [...out.slice(0, 3)],
    stemRoot.toArray(),
    "Cancellation must remain observable",
  );
});

test("all actual Canna no-bridge stalks follow H, including the Y0 descending tip", () => {
  const write = loadWriter();
  const descending = canna.CANNA_STALKS[1];
  assert.deepEqual(descending.points[0], [0, 0, 0]);
  assert.deepEqual(descending.points.at(-1), [-0.28, -0.05, 0.12]);
  const head = new THREE.Matrix4()
    .makeRotationFromEuler(new THREE.Euler(-0.4, 0.3, 0.9))
    .setPosition(0.2, -0.5, -0.3);
  for (const stalk of canna.CANNA_STALKS)
    for (const growth of [0, 0.45, 1]) {
      const root = stalk.points[0],
        tip = stalk.points.at(-1);
      assert.ok(root[1] >= 0);
      const s = state(head, { stemLength: 2.25, growth });
      const out = write(new Float64Array(6), input(root, tip, s));
      assert.deepEqual([...out], expected(root, tip, s));
      close(
        [...out],
        [root, tip].flatMap((point) =>
          new THREE.Vector3(...point).applyMatrix4(head).toArray(),
        ),
        0,
      );
    }
});

test("composes rooted/head-origin ancestor chains outside H without matrixWorld double application", () => {
  const write = loadWriter();
  const headMatrix = new THREE.Matrix4()
    .makeRotationFromEuler(new THREE.Euler(0.17, -0.4, 0.23))
    .setPosition(0.24, -0.6, -0.12);
  for (const rooted of [false, true]) {
    const ancestor = new THREE.Object3D(),
      plant = new THREE.Object3D(),
      origin = new THREE.Object3D(),
      head = new THREE.Object3D();
    ancestor.position.set(-1.7, 0.8, 0.5);
    ancestor.rotation.set(0.3, 0.8, -0.2);
    ancestor.scale.set(2.1, 0.6, 1.3);
    plant.position.set(0.4, -0.9, 0.7);
    plant.rotation.set(-0.7, 0.2, 0.5);
    plant.scale.set(0.7, 1.4, 1.1);
    origin.position.y = rooted ? lantanaLeaf.LANTANA_SHOOT_LENGTH : 0;
    head.matrixAutoUpdate = false;
    head.matrix.copy(headMatrix);
    ancestor.add(plant);
    plant.add(origin);
    origin.add(head);
    ancestor.updateMatrixWorld(true);
    const world = ancestor.matrix
      .clone()
      .multiply(plant.matrix)
      .multiply(new THREE.Matrix4().makeTranslation(0, origin.position.y, 0));
    assert.deepEqual(world.elements, origin.matrixWorld.elements);
    const column0 = new THREE.Vector3().setFromMatrixColumn(world, 0),
      column1 = new THREE.Vector3().setFromMatrixColumn(world, 1);
    assert.ok(
      Math.abs(column0.dot(column1)) > 0.01,
      "Fixture has genuine rotated nonuniform ancestor shear",
    );
    for (const stalk of peduncles) {
      const root = stalk.points[0],
        tip = stalk.points.at(-1),
        s = state(headMatrix);
      const out = write(new Float64Array(6), input(root, tip, s));
      const rootWorld = new THREE.Vector3(...out.slice(0, 3)).applyMatrix4(
        world,
      );
      const tipWorld = new THREE.Vector3(...out.slice(3)).applyMatrix4(world);
      const actualStemRoot = new THREE.Vector3(...root);
      attachments.writeStemVertex(
        actualStemRoot,
        new THREE.Vector3(0, 1, 0),
        s,
      );
      close(
        rootWorld.toArray(),
        actualStemRoot.applyMatrix4(origin.matrixWorld).toArray(),
      );
      close(
        tipWorld.toArray(),
        new THREE.Vector3(...tip).applyMatrix4(head.matrixWorld).toArray(),
      );
      const wrong = write(
        new Float64Array(6),
        input(root, tip, { ...s, head: head.matrixWorld }),
      );
      assert.ok(
        new THREE.Vector3(...wrong.slice(3))
          .applyMatrix4(world)
          .distanceTo(tipWorld) > 0.1,
      );
    }
  }
});

test("accepts finite singular and reflected affine H for positions without inventing an inverse", () => {
  const write = loadWriter(),
    stalk = peduncles[0];
  for (const head of [
    new THREE.Matrix4().makeScale(0, 0, 0).setPosition(1, 2, 3),
    new THREE.Matrix4().makeScale(-1, 2, 0.5),
  ]) {
    const s = state(head),
      root = stalk.points[0],
      tip = stalk.points.at(-1);
    assert.deepEqual(
      [...write(new Float64Array(6), input(root, tip, s))],
      expected(root, tip, s),
    );
  }
});

test("writes caller subviews atomically and snapshots H before an overlapping output", () => {
  const write = loadWriter(),
    stalk = peduncles[0],
    root = stalk.points[0],
    tip = stalk.points.at(-1);
  const s = state(
    new THREE.Matrix4().makeRotationZ(0.5).setPosition(0.4, -0.3, 0.9),
  );
  const backing = new Float64Array(10).fill(8765),
    out = backing.subarray(2, 8),
    args = input(root, tip, s);
  const headBefore = [...args.head];
  Object.freeze(args.root);
  Object.freeze(args.tip);
  Object.freeze(args.motion);
  Object.freeze(args);
  assert.equal(write(out, args), out);
  assert.deepEqual(
    [...backing],
    [8765, 8765, ...expected(root, tip, s), 8765, 8765],
  );
  assert.deepEqual([...args.head], headBefore);
  const alias = input(root, tip, s),
    aliasOut = alias.head.subarray(0, 6);
  write(aliasOut, alias);
  assert.deepEqual([...aliasOut], expected(root, tip, s));
});

test("rejects malformed/nonfinite inputs and unsupported matrices before any output write", () => {
  const write = loadWriter(),
    stalk = peduncles[0];
  const args = () => input(stalk.points[0], stalk.points.at(-1), state());
  const cases = [
    null,
    undefined,
    {},
    { ...args(), root: [0, 1] },
    { ...args(), root: new Float64Array(3) },
    { ...args(), root: [0, NaN, 0] },
    { ...args(), tip: [Infinity, 1, 0] },
    { ...args(), tip: [0, "1", 0] },
    { ...args(), head: new THREE.Matrix4() },
    { ...args(), head: new Float32Array(16) },
    { ...args(), head: new Float64Array(15) },
    { ...args(), head: [...new THREE.Matrix4().elements] },
    { ...args(), stemLength: 0 },
    { ...args(), stemLength: -1 },
    { ...args(), stemLength: Infinity },
    { ...args(), growth: NaN },
    { ...args(), supportHeight: Infinity },
    { ...args(), motion: null },
    { ...args(), motion: { x: 0, z: 0 } },
    { ...args(), motion: { x: "0", z: 0, drop: 0 } },
    { ...args(), motion: { x: 0, z: Infinity, drop: 0 } },
  ];
  for (const index of [0, 3, 7, 11, 15]) {
    const a = args();
    a.head[index] = NaN;
    cases.push(a);
  }
  for (const index of [3, 7, 11, 15]) {
    const a = args();
    a.head[index] = 0.2;
    cases.push(a);
  }
  for (const bad of cases) {
    const out = new Float64Array([5, -0, 7, 8, 9, 10]),
      before = [...out];
    assert.throws(() => write(out, bad));
    assert.deepEqual([...out], before);
  }
});

test("rejects invalid below-head span or nonfinite derived output without partial writes", () => {
  const write = loadWriter();
  const cases = [
    input([0, -0.3, 0], [0.2, -0.3, 0], state()),
    input([0, -0.3, 0], [0.2, -0.31, 0], state()),
    input([0, -Number.MAX_VALUE, 0], [0, Number.MAX_VALUE, 0], state()),
    input(
      [Number.MAX_VALUE, -0.3, 0],
      [0, 0, 0],
      state(new THREE.Matrix4().makeScale(2, 1, 1)),
    ),
    input(
      [0, -0.3, 0],
      [Number.MAX_VALUE, 0, 0],
      state(new THREE.Matrix4().makeScale(2, 1, 1)),
    ),
    input(
      [0, -0.3, 0],
      [0, 0, 0],
      state(new THREE.Matrix4(), {
        stemLength: Number.MAX_VALUE,
        growth: Number.MAX_VALUE,
      }),
    ),
  ];
  for (const bad of cases) {
    const out = new Float64Array([1, 2, 3, 4, 5, 6]);
    assert.throws(() => write(out, bad));
    assert.deepEqual([...out], [1, 2, 3, 4, 5, 6]);
  }
});

test("rejects unsupported caller buffers, detached buffers, and shared memory", () => {
  const write = loadWriter(),
    stalk = peduncles[0];
  const args = () => input(stalk.points[0], stalk.points.at(-1), state());
  for (const out of [
    undefined,
    [],
    new Float32Array(6),
    new Float64Array(5),
    new Float64Array(7),
    new Float64Array(new SharedArrayBuffer(48)),
  ]) {
    const before = out && Array.from(out);
    assert.throws(() => write(out, args()));
    if (out) assert.deepEqual(Array.from(out), before);
  }
  const detached = new Float64Array(6);
  structuredClone(detached.buffer, { transfer: [detached.buffer] });
  assert.throws(() => write(detached, args()));
  const detachedHead = args();
  structuredClone(detachedHead.head.buffer, {
    transfer: [detachedHead.head.buffer],
  });
  const out = new Float64Array(6).fill(52);
  assert.throws(() => write(out, detachedHead));
  const sharedHead = args();
  sharedHead.head = new Float64Array(new SharedArrayBuffer(128));
  assert.throws(() => write(out, sharedHead));
  assert.deepEqual([...out], [52, 52, 52, 52, 52, 52]);
});

test("rejects spoofed typed-buffer metadata and catches target detachment during input reads", () => {
  const write = loadWriter(),
    stalk = peduncles[0];
  const args = () => input(stalk.points[0], stalk.points.at(-1), state());
  const detached = new Float64Array(6);
  structuredClone(detached.buffer, { transfer: [detached.buffer] });
  Object.defineProperty(detached, "length", { value: 6 });
  assert.throws(
    () => write(detached, args()),
    "A shadow length must not disguise detachment",
  );
  const sharedHead = new Float64Array(new SharedArrayBuffer(128));
  sharedHead.set(new THREE.Matrix4().elements);
  Object.defineProperty(sharedHead, "buffer", { value: new ArrayBuffer(128) });
  const target = new Float64Array(6).fill(74);
  assert.throws(() => write(target, { ...args(), head: sharedHead }));
  assert.deepEqual([...target], [74, 74, 74, 74, 74, 74]);
  const a = args();
  Object.defineProperty(a, "growth", {
    get() {
      structuredClone(target.buffer, { transfer: [target.buffer] });
      return 0.45;
    },
  });
  assert.throws(() => write(target, a));
});

test("rejects unsupported typed-array wrappers before reading any proxy property", () => {
  const write = loadWriter(),
    stalk = peduncles[0];
  const args = () => input(stalk.points[0], stalk.points.at(-1), state());
  for (const position of ["target", "head"]) {
    const output = new Float64Array(6).fill(91),
      before = [...output];
    const a = args(),
      touched = [];
    const forbidden = (operation) => () => {
      touched.push(operation);
      throw new Error(`Unsupported wrapper ${operation} must not run`);
    };
    const wrapped = new Proxy(position === "target" ? output : a.head, {
      get: forbidden("get"),
      set: forbidden("set"),
      getPrototypeOf: forbidden("getPrototypeOf"),
      getOwnPropertyDescriptor: forbidden("getOwnPropertyDescriptor"),
    });
    assert.throws(() =>
      write(
        position === "target" ? wrapped : output,
        position === "head" ? { ...a, head: wrapped } : a,
      ),
    );
    assert.deepEqual(
      touched,
      [],
      "Intrinsic view rejection must precede proxy traps",
    );
    assert.deepEqual([...output], before);
  }
  const invalidBrand = Object.create(Float64Array.prototype);
  assert.throws(() => write(invalidBrand, args()));
  const revoked = Proxy.revocable(new Float64Array(6), {});
  revoked.revoke();
  assert.throws(() => write(revoked.proxy, args()));
});

const independentInput = () => ({
  root: [2 ** 130, 1, -3],
  tip: [-1, 0, 4],
  head: new Float64Array([2, 0, 0, 0, 1, 3, 0, 0, 0, 0, -1, 0, 4, -2, 6, 1]),
  stemLength: 2,
  supportHeight: 0,
  growth: 1,
  motion: { x: 0, z: 0, drop: 0 },
});
const untouched = [5, -0, 7, 8, 9, 10];

test("writes finite binary64 affine results to an ordinary Float64 subview", () => {
  const write = loadWriter();
  const backing = new Float64Array(8).fill(-28);
  const out = backing.subarray(1, 7);
  Object.defineProperty(out, Symbol.toStringTag, { value: "CallerLabel" });
  assert.equal(write(out, independentInput()), out);
  assert.deepEqual([...backing], [-28, 2 ** 131, 1, 9, 2, -2, 2, -28]);
});

test("rejects a Float32 output with a Float64 prototype before writing", () => {
  const write = loadWriter();
  const out = new Float32Array(untouched);
  Object.setPrototypeOf(out, Float64Array.prototype);
  assert.throws(() => write(out, independentInput()), { name: "TypeError" });
  assert.deepEqual([...out], untouched);
});

test("rejects a Float32 head with both a Float64 prototype and label", () => {
  const write = loadWriter();
  const args = independentInput();
  const out = new Float64Array(untouched);
  const head = new Float32Array(args.head);
  Object.setPrototypeOf(head, Float64Array.prototype);
  Object.defineProperty(head, Symbol.toStringTag, { value: "Float64Array" });
  assert.throws(() => write(out, { ...args, head }), { name: "TypeError" });
  assert.deepEqual([...out], untouched);
});

for (const position of ["target", "head"]) {
  test(`rejects a ${position} backed by shared memory despite an ArrayBuffer prototype`, () => {
    const write = loadWriter();
    const args = independentInput();
    const values = position === "head" ? [...args.head] : untouched;
    const backing = new SharedArrayBuffer(
      values.length * Float64Array.BYTES_PER_ELEMENT,
    );
    const view = new Float64Array(backing);
    view.set(values);
    Object.setPrototypeOf(backing, ArrayBuffer.prototype);
    const out = position === "target" ? view : new Float64Array(untouched);
    assert.throws(
      () => write(out, position === "head" ? { ...args, head: view } : args),
      { name: "TypeError" },
    );
    assert.deepEqual([...out], untouched);
    assert.deepEqual([...view], values);
  });
}

test("keeps rejecting foreign views, foreign backing and typed-array subclasses", () => {
  const write = loadWriter();
  const args = independentInput();
  class DerivedFloat64Array extends Float64Array {}
  const foreignView = vm.runInNewContext("new Float64Array(16)");
  for (const head of [
    foreignView,
    new Float64Array(foreignView.buffer),
    new DerivedFloat64Array(args.head),
  ]) {
    head.set(args.head);
    const out = new Float64Array(untouched);
    assert.throws(() => write(out, { ...args, head }), { name: "TypeError" });
    assert.deepEqual([...out], untouched);
  }
});
