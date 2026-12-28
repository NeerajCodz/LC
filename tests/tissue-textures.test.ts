import assert from "node:assert/strict";
import test from "node:test";
import { DataTexture, type WebGLRenderer } from "three";
import {
  getTissueSnapshot,
  prepareTissueFallback,
} from "../lib/gpu/tissue-atlas";
import {
  getTissueUniforms,
  leaseTissueTextures,
} from "../lib/three/tissue-textures";

function makeRenderer() {
  let lost = false;
  const canvas = new EventTarget();
  const renderer = {
    domElement: canvas,
    getContext: () => ({ isContextLost: () => lost }),
  } as unknown as WebGLRenderer;
  return {
    renderer,
    lose() {
      lost = true;
      canvas.dispatchEvent(new Event("webglcontextlost"));
    },
    restore() {
      lost = false;
      canvas.dispatchEvent(new Event("webglcontextrestored"));
    },
  };
}

test("only live canvas textures follow shared pixels, with independent disposal and recovery", (t) => {
  const a = makeRenderer();
  const b = makeRenderer();
  const c = makeRenderer();
  const releaseA1 = leaseTissueTextures(a.renderer);
  const releaseA2 = leaseTissueTextures(a.renderer);
  // B compiles before the canvas owner can attach its lease.
  const uniformsB = getTissueUniforms(b.renderer);
  const releaseB = leaseTissueTextures(b.renderer);
  const releaseC = leaseTissueTextures(c.renderer);
  t.after(() => {
    releaseA1();
    releaseA2();
    releaseB();
    releaseC();
  });

  const uniformsA = getTissueUniforms(a.renderer);
  const uniformsC = getTissueUniforms(c.renderer);
  const unleased = getTissueUniforms({} as WebGLRenderer);
  const textureA = uniformsA.uTissueAtlas.value;
  const textureB = uniformsB.uTissueAtlas.value;
  const textureC = uniformsC.uTissueAtlas.value;
  const direct = unleased.uTissueAtlas.value;
  assert.ok(textureA instanceof DataTexture);
  assert.ok(textureB instanceof DataTexture);
  assert.ok(textureC instanceof DataTexture);
  assert.ok(direct instanceof DataTexture);
  assert.notEqual(uniformsA.uTissueAtlas, uniformsB.uTissueAtlas);
  assert.notEqual(uniformsA.uTissueReady, uniformsB.uTissueReady);
  assert.notEqual(textureA, textureB);
  assert.notEqual(textureA.source, textureB.source);
  assert.equal(textureB.image.width, 1);
  assert.equal(uniformsB.uTissueReady.value, false);

  const disposed: DataTexture[] = [];
  for (const texture of [textureA, textureB, textureC]) {
    texture.addEventListener("dispose", () => disposed.push(texture));
  }
  releaseA1();
  releaseA1();
  assert.equal(getTissueUniforms(a.renderer).uTissueAtlas.value, textureA);
  releaseA2();
  c.lose();
  assert.deepEqual(disposed, [textureA, textureC]);
  assert.equal(getTissueUniforms(a.renderer).uTissueAtlas.value, null);
  assert.equal(getTissueUniforms(c.renderer).uTissueAtlas.value, null);

  const version = textureB.version;
  assert.equal(prepareTissueFallback(), true);
  const snapshot = getTissueSnapshot();
  assert.ok(snapshot);
  assert.equal(uniformsB.uTissueAtlas.value, textureB);
  assert.equal(uniformsB.uTissueReady.value, true);
  assert.equal(textureB.version, version + 1);
  assert.equal(textureB.image.data, snapshot.data);
  assert.equal(textureB.image.width, snapshot.width);
  assert.equal(textureB.image.height, snapshot.height);
  for (const texture of [textureA, textureC, direct]) {
    assert.equal(texture.image.width, 1);
  }

  c.restore();
  assert.equal(uniformsC.uTissueAtlas.value, null);
  const recoveredUniforms = getTissueUniforms(c.renderer);
  const recovered = recoveredUniforms.uTissueAtlas.value;
  assert.equal(recoveredUniforms, uniformsC);
  assert.ok(recovered instanceof DataTexture);
  assert.notEqual(recovered, textureC);
  assert.notEqual(recovered, textureB);
  assert.equal(recovered.image.data, textureB.image.data);
  recovered.addEventListener("dispose", () => disposed.push(recovered));
  releaseC();
  c.lose();
  assert.deepEqual(disposed, [textureA, textureC, recovered]);
  assert.equal(uniformsB.uTissueAtlas.value, textureB);

  // Explicitly leasing a retired renderer restores its existing shader cells.
  const releaseFresh = leaseTissueTextures(a.renderer);
  t.after(releaseFresh);
  const fresh = uniformsA.uTissueAtlas.value;
  assert.ok(fresh instanceof DataTexture);
  assert.notEqual(fresh, textureA);
  assert.equal(fresh.image.data, textureB.image.data);
  fresh.addEventListener("dispose", () => disposed.push(fresh));
  a.lose();
  releaseFresh();
  assert.deepEqual(disposed, [textureA, textureC, recovered, fresh]);
  releaseB();
  assert.deepEqual(disposed, [textureA, textureC, recovered, fresh, textureB]);
});
