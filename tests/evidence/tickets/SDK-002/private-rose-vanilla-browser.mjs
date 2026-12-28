import { createRoseStudyHost } from "@lc/three/rose";
import {
  Color,
  DirectionalLight,
  HemisphereLight,
  PerspectiveCamera,
  Scene,
  WebGLRenderer,
} from "three";

const canvas = document.getElementById("rose-canvas");
const frameOutput = document.getElementById("rose-frame");
const width = canvas.width / 2;
const height = canvas.height;
const renderer = new WebGLRenderer({
  canvas,
  antialias: true,
  // Preserve the native framebuffer for the private witness to sample after a draw.
  preserveDrawingBuffer: true,
});
renderer.setScissorTest(true);
renderer.info.autoReset = false;

const camera = new PerspectiveCamera(38, width / height, 0.02, 4);
camera.position.set(0.29, 0.29, 0.41);
camera.lookAt(0, 0.145, 0);

function createView(x) {
  const scene = new Scene();
  scene.background = new Color("#eee9e4");
  const keyLight = new DirectionalLight(0xffffff, 2.5);
  keyLight.position.set(0.25, 0.6, 0.45);
  scene.add(new HemisphereLight(0xfff6ea, 0xada9a1, 2), keyLight);
  return { x, scene, current: null };
}

const views = { left: createView(0), right: createView(width) };
const { left, right } = views;
let lastInstance = 0;
let disposedGeometries = 0;

function mount(view, bloom) {
  const study = createRoseStudyHost({ seed: 1234, bloom });
  study.attach(view.scene);
  view.current = { study, instance: ++lastInstance };
}

// The witness can inspect the real attached roots rather than copies of pose data.
export function getRoseRoot(side) {
  return views[side].current?.study.root ?? null;
}

function countDisposal() {
  disposedGeometries++;
}

function detachLeft() {
  const { study } = left.current;
  study.root.traverse((object) => {
    if (object.isMesh)
      object.geometry.addEventListener("dispose", countDisposal);
  });
  study.dispose();
  left.current = null;
}

function drawView({ x, scene, current }) {
  const { render } = renderer.info;
  const { calls, triangles } = render;
  renderer.setViewport(x, 0, width, height);
  renderer.setScissor(x, 0, width, height);
  renderer.render(scene, camera);
  return {
    bloom: current?.study.bloom ?? null,
    mounted: current?.study.root.parent === scene,
    instance: current?.instance ?? null,
    calls: render.calls - calls,
    triangles: render.triangles - triangles,
  };
}

let frame = 0;
let framePending = false;

function requestFrame() {
  if (framePending) return;
  framePending = true;
  requestAnimationFrame(() => {
    framePending = false;
    renderer.info.reset();
    const leftFrame = drawView(left);
    const rightFrame = drawView(right);
    const { frame: rendererFrame, calls, triangles } = renderer.info.render;
    frameOutput.value = JSON.stringify({
      frame: ++frame,
      rendererFrame,
      calls,
      triangles,
      disposedGeometries,
      left: leftFrame,
      right: rightFrame,
    });
  });
}

const poses = [
  [document.getElementById("rose-bud"), 0],
  [document.getElementById("rose-half"), 0.5],
  [document.getElementById("rose-open"), 1],
];
const detach = document.getElementById("rose-detach");
const remount = document.getElementById("rose-remount");

function update() {
  const mounted = left.current !== null;
  for (const [button, bloom] of poses) {
    button.disabled = !mounted;
    button.setAttribute(
      "aria-pressed",
      String(left.current?.study.bloom === bloom),
    );
  }
  detach.disabled = !mounted;
  remount.disabled = mounted;
  requestFrame();
}

for (const [button, bloom] of poses) {
  button.addEventListener("click", () => {
    left.current.study.setBloom(bloom);
    update();
  });
}
detach.addEventListener("click", () => {
  detachLeft();
  update();
});
remount.addEventListener("click", () => {
  mount(left, 0);
  update();
});

mount(left, 0);
mount(right, 0.5);
update();
