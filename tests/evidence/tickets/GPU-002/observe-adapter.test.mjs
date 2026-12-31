import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test from "node:test";
import { Worker } from "node:worker_threads";
import { identifyInvocation, observePause } from "./observe-adapter.mjs";

const cliPath = "node_modules/vgpu/bin/vgpu.js";
const shaderPath = "lib/gpu/shaders/petal-tissue.wgsl";
const fixturePath = "tests/gpu/tissue.test.mts";

test("the debugger worker survives its first main-thread inspector request", { timeout: 5000 }, async (t) => {
  const observerUrl = new URL("./observe-adapter.mjs", import.meta.url);
  const entry = `
    import { parentPort } from "node:worker_threads";
    import { connectWorkerDebugger } from ${JSON.stringify(observerUrl.href)};
    const { session, post } = connectWorkerDebugger();
    await post("Debugger.enable");
    parentPort.postMessage("armed");
    session.disconnect();
    parentPort.unref();
  `;
  const worker = new Worker(new URL(`data:text/javascript,${encodeURIComponent(entry)}`), { execArgv: [] });
  t.after(() => worker.terminate());
  const message = await new Promise((resolve, reject) => {
    worker.once("message", resolve);
    worker.once("error", reject);
    worker.once("exit", (code) => reject(new Error(`Debugger worker exited before arming: ${code}`)));
  });
  assert.equal(message, "armed");
});

test("only the pinned CLI and isolated fixture entries under the caller's root are eligible", (t) => {
  const temporary = realpathSync(mkdtempSync(join(tmpdir(), "lc-observer-test-")));
  t.after(() => rmSync(temporary, { recursive: true, force: true }));
  const root = join(temporary, "baseline");
  const other = join(temporary, "different-baseline");
  for (const directory of [root, other]) {
    for (const entry of [cliPath, fixturePath, "tests/gpu/other.test.mts"]) {
      const file = join(directory, entry);
      mkdirSync(dirname(file), { recursive: true });
      writeFileSync(file, "");
    }
  }
  const checkArgs = ["check", shaderPath, "--require-validation"];
  const shaderEnv = { npm_lifecycle_event: "check:shaders" };
  const testEnv = { npm_lifecycle_event: "test:gpu", NODE_TEST_CONTEXT: "child-v8" };
  assert.deepEqual(identifyInvocation(root, [join(root, cliPath), ...checkArgs], shaderEnv), {
    command: "pnpm check:shaders",
    entry: shaderPath,
  });
  assert.equal(identifyInvocation(root, [join(other, cliPath), ...checkArgs], shaderEnv), null);
  assert.equal(identifyInvocation(root, [join(root, cliPath), ...checkArgs.slice(0, -1)], shaderEnv), null);
  assert.equal(identifyInvocation(root, [join(root, cliPath), ...checkArgs], {}), null);
  assert.deepEqual(identifyInvocation(root, [join(root, fixturePath)], testEnv), {
    command: "pnpm test:gpu",
    entry: fixturePath,
  });
  assert.equal(identifyInvocation(root, [join(root, fixturePath)], { npm_lifecycle_event: "test:gpu" }), null);
  assert.equal(identifyInvocation(root, [join(other, fixturePath)], testEnv), null);
  assert.equal(identifyInvocation(root, ["tests/gpu/other.test.mts"], testEnv), null);
});

function frameModel({ event = "adapter-selected", sourceMatches = true, info, device, evaluationFails = false } = {}) {
  const pause = {
    hitBreakpoints: ["ours"],
    callFrames: [{ functionName: "requestDevice", callFrameId: "top", location: { scriptId: "expected", lineNumber: 20 } }],
  };
  const actions = [];
  const records = [];
  const adapter = { info };
  const observer = {
    scriptIds: new Set(["expected"]),
    sites: new Map([["ours", { event, lineNumber: 20 }]]),
    verifyScript: async () => sourceMatches,
    post: async (method, params) => {
      actions.push(method);
      if (method === "Debugger.resume") return;
      assert.equal(method, "Debugger.evaluateOnCallFrame");
      assert.equal(params.callFrameId, "top");
      assert.equal(params.returnByValue, true);
      if (evaluationFails) return { exceptionDetails: { text: "private path" } };
      // Only the paused call frame's adapter and device exist in this model. No backend is loaded.
      return { result: { value: new Function("adapter", "device", `return ${params.expression}`)(adapter, device) } };
    },
    record: (kind, details) => records.push({ kind, ...details }),
  };
  return { pause, observer, actions, records };
}

const info = {
  vendor: "model-vendor",
  architecture: "model-architecture",
  device: "model-device",
  description: "C:\\private\\driver-path",
  isFallbackAdapter: false,
  privateField: "never capture",
};

test("reads only allowlisted fields from the selected adapter without treating selection as device creation", async () => {
  const { pause, observer, actions, records } = frameModel({ info });
  await observePause(pause, observer);
  assert.deepEqual(records, [{
    kind: "adapter-selected",
    adapter: {
      vendor: "model-vendor",
      architecture: "model-architecture",
      device: "model-device",
      description: null,
      isFallbackAdapter: false,
    },
  }]);
  assert.deepEqual(actions, ["Debugger.evaluateOnCallFrame", "Debugger.resume"]);
});

test("only the verified after-request site with a returned device records device creation", async () => {
  const verified = frameModel({ event: "device-created", info, device: {} });
  await observePause(verified.pause, verified.observer);
  assert.equal(verified.records[0]?.kind, "device-created");

  const absentDevice = frameModel({ event: "device-created", info });
  await observePause(absentDevice.pause, absentDevice.observer);
  assert.deepEqual(absentDevice.records, [{ kind: "observer-error", reason: "adapter-identity-incomplete" }]);
  assert.equal(absentDevice.actions.at(-1), "Debugger.resume");
});

test("does not inspect a different script or unverified source, and leaves unrelated pauses alone", async () => {
  const differentScript = frameModel({ info });
  differentScript.pause.callFrames[0].location.scriptId = "foreign";
  const differentSource = frameModel({ info, sourceMatches: false });
  for (const { pause, observer, actions, records } of [differentScript, differentSource]) {
    await observePause(pause, observer);
    assert.deepEqual(records, [{ kind: "observer-error", reason: "unverified-breakpoint" }]);
    assert.deepEqual(actions, ["Debugger.resume"]);
  }

  const unrelatedPause = frameModel({ info });
  unrelatedPause.pause.hitBreakpoints = ["not-ours"];
  await observePause(unrelatedPause.pause, unrelatedPause.observer);
  assert.deepEqual(unrelatedPause.actions, []);
  assert.deepEqual(unrelatedPause.records, []);
});

test("an unreadable or incomplete adapter is not an attribution, and the workload resumes", async () => {
  const unreadable = frameModel({ evaluationFails: true });
  const incomplete = frameModel({ info: { ...info, isFallbackAdapter: undefined } });
  await observePause(unreadable.pause, unreadable.observer);
  await observePause(incomplete.pause, incomplete.observer);
  assert.deepEqual(unreadable.records, [{ kind: "observer-error", reason: "adapter-info-unreadable" }]);
  assert.deepEqual(incomplete.records, [{ kind: "observer-error", reason: "adapter-identity-incomplete" }]);
  for (const model of [unreadable, incomplete]) {
    assert.deepEqual(model.actions, ["Debugger.evaluateOnCallFrame", "Debugger.resume"]);
  }
});

test("a receipt write failure still resumes the observed workload", async () => {
  const { pause, observer, actions } = frameModel({ info });
  const failure = new Error("receipt write blocked");
  observer.record = () => { throw failure; };
  await assert.rejects(observePause(pause, observer), (error) => error === failure);
  assert.deepEqual(actions, ["Debugger.evaluateOnCallFrame", "Debugger.resume"]);
});
