"use client";

import { RoseStudy, type RoseOrganView } from "@lc/react/rose";
import { Canvas, createPortal, flushSync, useFrame, useThree } from "@react-three/fiber";
import {
  Component,
  memo,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  Color,
  PerspectiveCamera,
  Scene,
  Vector4,
  type BufferGeometry,
  type Material,
  type Mesh,
  type Object3D,
  type WebGLRenderer,
} from "three";
import styles from "./RoseSharedPreview.module.css";

type Bloom = RoseOrganView["bloom"];
const occurrences = ["a", "b"] as const;
type Occurrence = (typeof occurrences)[number];
type Pair<T> = Record<Occurrence, T>;
const labels = { a: "Rose A", b: "Rose B" };
const stages = [
  { bloom: 0, label: "Bud" },
  { bloom: 0.5, label: "Half-open" },
  { bloom: 1, label: "Open" },
] as const;
const resizeOptions = { scroll: false };
const canvasStyle = { pointerEvents: "none" } as const;
const unpainted = { a: null, b: null };

type Preview = {
  readonly pane: HTMLDivElement | null;
  readonly intersecting: boolean;
  readonly requested: Bloom;
  setPane: (pane: HTMLDivElement | null) => void;
  setIntersecting: (intersecting: boolean) => void;
  request: (bloom: Bloom) => boolean;
};

function createPreview(): Preview {
  let pane: HTMLDivElement | null = null;
  let intersecting = false;
  let requested: Bloom = 0;
  return {
    get pane() { return pane; },
    get intersecting() { return intersecting; },
    get requested() { return requested; },
    setPane(node) { pane = node; },
    setIntersecting(visible) { intersecting = visible; },
    request(bloom) {
      if (requested === bloom) return false;
      requested = bloom;
      return true;
    },
  };
}

type Attempt = {
  readonly failed: boolean;
  fail: () => boolean;
  setRefresh: (refresh: (() => void) | null) => void;
  invalidate: () => void;
};

function createAttempt(): Attempt {
  let failed = false;
  let refresh: (() => void) | null = null;
  return {
    get failed() { return failed; },
    fail() {
      if (failed) return false;
      failed = true;
      return true;
    },
    setRefresh(callback) { refresh = callback; },
    invalidate() { refresh?.(); },
  };
}

// The workspace Fiber patch also forwards asynchronous Canvas startup errors.
class PreviewBoundary extends Component<{
  children: ReactNode;
  onUnavailable: () => void;
}> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch() {
    this.props.onUnavailable();
  }

  render() {
    return this.state.failed ? null : this.props.children;
  }
}

type Target = {
  readonly camera: PerspectiveCamera;
  readonly scene: Scene;
  readonly installed: Bloom | null;
  readonly resident: boolean;
  install: (view: RoseOrganView | null) => void;
  confirmPaint: (bloom: Bloom) => boolean;
  evict: () => boolean;
};

// Each exact Rose organ has its own attributes and one host-owned material.
function isRoseMesh(object: Object3D): object is Mesh<BufferGeometry, Material> {
  return (object as Mesh).isMesh === true;
}

function createTarget(): Target {
  const camera = new PerspectiveCamera(38, 1, 0.02, 4);
  camera.position.set(0.29, 0.29, 0.41);
  camera.lookAt(0, 0.145, 0);
  const scene = new Scene();
  const residentMaterials = new Set<Material>();
  let installed: Bloom | null = null;
  let painted: Bloom | null = null;
  let residentPose: Bloom | null = null;
  return {
    camera,
    scene,
    get installed() { return installed; },
    get resident() { return residentPose !== null; },
    install(view) { installed = view?.bloom ?? null; },
    confirmPaint(bloom) {
      if (residentPose !== bloom) {
        // The host reuses materials across poses. Include previously drawn
        // materials even if they are no longer in the current pose's tree.
        scene.traverse((object) => {
          if (isRoseMesh(object)) residentMaterials.add(object.material);
        });
        residentPose = bloom;
      }
      if (painted === bloom) return false;
      painted = bloom;
      return true;
    },
    evict() {
      if (residentPose === null) return false;
      // Three drops the renderer's buffers and material program references.
      // The mounted host keeps the same geometries, typed arrays and materials.
      scene.traverse((object) => {
        if (isRoseMesh(object)) object.geometry.dispose();
      });
      for (const material of residentMaterials) material.dispose();
      residentMaterials.clear();
      residentPose = null;
      return true;
    },
  };
}

const RosePortal = memo(function RosePortal({
  id,
  bloom,
  register,
}: {
  id: Occurrence;
  bloom: Bloom;
  register: (id: Occurrence, target: Target | null) => void;
}) {
  const [target] = useState(createTarget);

  useLayoutEffect(() => {
    register(id, target);
    return () => register(id, null);
  }, [id, register, target]);

  return createPortal(
    <>
      <hemisphereLight args={["#fff6ea", "#ada9a1", 2]} />
      <directionalLight position={[0.25, 0.6, 0.45]} intensity={2.5} />
      <RoseStudy seed={1234} bloom={bloom} onOrganViewChange={target.install} />
    </>,
    target.scene,
  );
});

type Bounds = { viewport: Vector4; scissor: Vector4 };

function createBounds(): Bounds {
  return { viewport: new Vector4(), scissor: new Vector4() };
}

function measurePane(
  preview: Preview,
  surface: DOMRect,
  xScale: number,
  yScale: number,
  screenWidth: number,
  screenHeight: number,
  { viewport, scissor }: Bounds,
) {
  if (!preview.intersecting || !preview.pane) return false;
  const pane = preview.pane.getBoundingClientRect();
  const clipLeft = Math.max(pane.left, surface.left, 0);
  const clipRight = Math.min(pane.right, surface.right, screenWidth);
  const clipTop = Math.max(pane.top, surface.top, 0);
  const clipBottom = Math.min(pane.bottom, surface.bottom, screenHeight);
  if (clipRight <= clipLeft || clipBottom <= clipTop) return false;

  // The stage uses DPR 1, so these rounded physical edges are also Three units.
  // Fit the camera to the whole pane; only the scissor cuts off the obscured part.
  const left = Math.round((pane.left - surface.left) * xScale);
  const right = Math.round((pane.right - surface.left) * xScale);
  const bottom = Math.round((surface.bottom - pane.bottom) * yScale);
  const top = Math.round((surface.bottom - pane.top) * yScale);
  viewport.set(left, bottom, right - left, top - bottom);

  const cutLeft = Math.round((clipLeft - surface.left) * xScale);
  const cutRight = Math.round((clipRight - surface.left) * xScale);
  const cutBottom = Math.round((surface.bottom - clipBottom) * yScale);
  const cutTop = Math.round((surface.bottom - clipTop) * yScale);
  scissor.set(cutLeft, cutBottom, cutRight - cutLeft, cutTop - cutBottom);
  return true;
}

function drawPane(gl: WebGLRenderer, target: Target, { viewport, scissor }: Bounds) {
  const { camera, scene } = target;
  const aspect = viewport.z / viewport.w;
  if (camera.aspect !== aspect) {
    camera.aspect = aspect;
    camera.updateProjectionMatrix();
  }
  gl.setViewport(viewport);
  gl.setScissor(scissor);
  gl.clearDepth();
  gl.render(scene, camera);
}

function watchRenderer(renderer: WebGLRenderer, onUnavailable: () => void) {
  const canvas = renderer.domElement;
  const { debug } = renderer;
  const previousShaderError = debug.onShaderError;
  function handleContextLoss(event: Event) {
    event.preventDefault();
    onUnavailable();
  }
  debug.onShaderError = (context, program, vertex, fragment) => {
    onUnavailable();
    if (previousShaderError) {
      previousShaderError.call(debug, context, program, vertex, fragment);
    } else {
      console.warn("The shared Rose shader program could not link.", context.getProgramInfoLog(program));
    }
  };
  canvas.addEventListener("webglcontextlost", handleContextLoss);
  if (renderer.getContext().isContextLost()) onUnavailable();
  return () => {
    canvas.removeEventListener("webglcontextlost", handleContextLoss);
    debug.onShaderError = previousShaderError;
  };
}

function SharedScene({
  previews,
  attempt,
  onPaint,
  onUnavailable,
}: {
  previews: Pair<Preview>;
  attempt: Attempt;
  onPaint: (id: Occurrence, bloom: Bloom) => void;
  onUnavailable: () => void;
}) {
  const renderer = useThree((state) => state.gl);
  const invalidate = useThree((state) => state.invalidate);
  const [poses, setPoses] = useState<Pair<Bloom | null>>(unpainted);
  const targets = useRef<Pair<Target | null>>({ a: null, b: null });
  const [bounds] = useState(() => ({ a: createBounds(), b: createBounds() }));
  const [restore] = useState(() => ({ ...createBounds(), color: new Color() }));
  const register = useCallback((id: Occurrence, target: Target | null) => {
    targets.current[id] = target;
  }, []);

  useLayoutEffect(() => {
    const unwatchRenderer = watchRenderer(renderer, onUnavailable);

    function refresh() {
      if (
        !attempt.failed &&
        (previews.a.intersecting || previews.b.intersecting ||
          targets.current.a?.resident || targets.current.b?.resident)
      ) {
        invalidate();
      }
    }
    const observer = new ResizeObserver(refresh);
    for (const id of occurrences) {
      const pane = previews[id].pane;
      if (pane) observer.observe(pane);
    }
    window.addEventListener("scroll", refresh, { capture: true, passive: true });
    // Viewport edges can change without changing either pane's dimensions.
    window.addEventListener("resize", refresh);
    attempt.setRefresh(refresh);
    refresh();
    return () => {
      attempt.setRefresh(null);
      observer.disconnect();
      window.removeEventListener("scroll", refresh, true);
      window.removeEventListener("resize", refresh);
      unwatchRenderer();
    };
  }, [attempt, invalidate, onUnavailable, previews, renderer]);

  useFrame(({ gl }) => {
    if (attempt.failed) return;
    const canvas = gl.domElement;
    let visibleA = false;
    let visibleB = false;
    if (
      (previews.a.intersecting || previews.b.intersecting) &&
      canvas.isConnected && canvas.width && canvas.height
    ) {
      const surface = canvas.getBoundingClientRect();
      if (surface.width && surface.height) {
        const xScale = canvas.width / surface.width;
        const yScale = canvas.height / surface.height;
        const { clientWidth, clientHeight } = canvas.ownerDocument.documentElement;
        visibleA = measurePane(
          previews.a, surface, xScale, yScale, clientWidth, clientHeight, bounds.a,
        );
        visibleB = measurePane(
          previews.b, surface, xScale, yScale, clientWidth, clientHeight, bounds.b,
        );
      }
    }

    try {
      const context = gl.getContext();
      if (context.isContextLost()) {
        onUnavailable();
        return;
      }
      if (!visibleA && !visibleB) {
        const evictedA = targets.current.a?.evict();
        const evictedB = targets.current.b?.evict();
        // Unbind a deleted program without submitting a clear or draw.
        if (evictedA || evictedB) gl.resetState();
        return;
      }

      const a = visibleA ? previews.a.requested : poses.a;
      const b = visibleB ? previews.b.requested : poses.b;
      if (a !== poses.a || b !== poses.b) {
        // Commit the host pose and consume its installed-pose callback in the
        // same frame that confirmed visibility. An offscreen request stays DOM-only.
        flushSync(() => setPoses({ a, b }));
      }
      if (attempt.failed) return;

      gl.getViewport(restore.viewport);
      gl.getScissor(restore.scissor);
      gl.getClearColor(restore.color);
      const clearAlpha = gl.getClearAlpha();
      const scissorTest = gl.getScissorTest();
      const autoClear = gl.autoClear;
      let drew = false;
      try {
        gl.autoClear = false;
        gl.setScissorTest(false);
        gl.setClearColor(0, 0);
        gl.clear(true, false, false);
        gl.setScissorTest(true);
        for (const id of occurrences) {
          if (!(id === "a" ? visibleA : visibleB)) continue;
          const bloom = id === "a" ? a : b;
          const target = targets.current[id];
          const pane = bounds[id];
          if (
            !target || bloom === null || target.installed !== bloom ||
            pane.scissor.z <= 0 || pane.scissor.w <= 0
          ) {
            continue;
          }
          drawPane(gl, target, pane);
          if (attempt.failed) return;
          if (!gl.info.render.triangles || context.isContextLost()) {
            onUnavailable();
            return;
          }
          drew = true;
          if (target.confirmPaint(bloom)) onPaint(id, bloom);
        }
      } finally {
        gl.autoClear = autoClear;
        gl.setViewport(restore.viewport);
        gl.setScissor(restore.scissor);
        gl.setScissorTest(scissorTest);
        gl.setClearColor(restore.color, clearAlpha);
      }

      // Draw visible scenes first so their materials can hold shared programs
      // even when the visible occurrence changes in this same demand frame.
      const hidden = !visibleA ? targets.current.a : !visibleB ? targets.current.b : null;
      if (hidden?.evict() && !drew) gl.resetState();
    } catch (error) {
      onUnavailable();
      console.warn("The shared Rose renderer could not draw a frame.", error);
    }
  }, 1);

  return occurrences.map((id) => {
    const bloom = poses[id];
    return bloom === null ? null : <RosePortal key={id} id={id} bloom={bloom} register={register} />;
  });
}

function RoseCard({
  id,
  preview,
  requested,
  painted,
  unavailable,
  onRequest,
}: {
  id: Occurrence;
  preview: Preview;
  requested: Bloom;
  painted: Bloom | null;
  unavailable: boolean;
  onRequest: (id: Occurrence, bloom: Bloom) => void;
}) {
  const setPane = useCallback(
    (pane: HTMLDivElement | null) => {
      preview.setPane(pane);
    },
    [preview],
  );
  const heading = `rose-shared-heading-${id}`;

  return (
    <section
      role="group"
      aria-labelledby={heading}
      className={styles.card}
      data-testid={`rose-shared-card-${id}`}
      data-ready={painted !== null}
      data-requested-bloom={requested}
      data-painted-bloom={painted ?? undefined}
    >
      <h2 id={heading}>{labels[id]}</h2>
      <div className={styles.controls}>
        {stages.map(({ bloom, label }) => (
          <button
            key={bloom}
            type="button"
            className={styles.button}
            aria-pressed={requested === bloom}
            onClick={() => onRequest(id, bloom)}
          >
            {label}
          </button>
        ))}
      </div>
      <div className={styles.pane} ref={setPane} data-testid={`rose-shared-pane-${id}`} />
      <p className={styles.status} role="status">
        {unavailable ? "Preview unavailable." : painted === requested ? "Preview ready." : "Preview awaiting a draw."}
      </p>
    </section>
  );
}

export function RoseSharedPreview() {
  const [previews] = useState(() => ({ a: createPreview(), b: createPreview() }));
  const [requested, setRequested] = useState<Pair<Bloom>>({ a: 0, b: 0 });
  const [painted, setPainted] = useState<Pair<Bloom | null>>(unpainted);
  const [attempt, setAttempt] = useState(createAttempt);
  const [activated, setActivated] = useState(false);
  const [unavailable, setUnavailable] = useState(false);

  useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) => {
        if (attempt.failed) return;
        for (const entry of entries) {
          const preview = entry.target === previews.a.pane ? previews.a : previews.b;
          preview.setIntersecting(
            entry.isIntersecting && entry.intersectionRect.width > 0 && entry.intersectionRect.height > 0,
          );
        }
        if (previews.a.intersecting || previews.b.intersecting) setActivated(true);
        attempt.invalidate();
      },
      { threshold: [0, Number.EPSILON] },
    );
    for (const id of occurrences) observer.observe(previews[id].pane!);
    return () => {
      observer.disconnect();
      observer.takeRecords();
      for (const id of occurrences) previews[id].setIntersecting(false);
    };
  }, [attempt, previews]);

  const markUnavailable = useCallback(() => {
    if (!attempt.fail()) return;
    setUnavailable(true);
    setPainted(unpainted);
  }, [attempt]);

  const markPainted = useCallback((id: Occurrence, bloom: Bloom) => {
    setPainted((current) => ({ ...current, [id]: bloom }));
  }, []);

  function requestBloom(id: Occurrence, bloom: Bloom) {
    const preview = previews[id];
    if (!preview.request(bloom)) return;
    setRequested((current) => ({ ...current, [id]: bloom }));
    if (preview.intersecting) attempt.invalidate();
  }

  function retry() {
    setActivated(false);
    setUnavailable(false);
    setAttempt(createAttempt());
  }

  return (
    <main className={styles.stage}>
      <header>
        <p className={styles.eyebrow}>Development inspection</p>
        <h1>Shared Rose previews</h1>
        <p>Compare two specimens of the same authored Rose. Each has independent bloom controls.</p>
      </header>
      {unavailable ? (
        <div className={styles.fallback}>
          <p role="status" data-testid="rose-shared-unavailable">
            The shared 3D Rose previews are unavailable. A working WebGL 2 renderer is required.
          </p>
          <button className={styles.button} type="button" onClick={retry}>Try again</button>
        </div>
      ) : null}
      <div className={styles.board}>
        {occurrences.map((id) => (
          <RoseCard
            key={id}
            id={id}
            preview={previews[id]}
            requested={requested[id]}
            painted={painted[id]}
            unavailable={unavailable}
            onRequest={requestBloom}
          />
        ))}
        <div className={styles.canvas} data-testid="rose-shared-canvas" aria-hidden="true">
          {activated && !unavailable ? (
            <PreviewBoundary onUnavailable={markUnavailable}>
              <Canvas dpr={1} frameloop="demand" resize={resizeOptions} style={canvasStyle}>
                <SharedScene
                  previews={previews}
                  attempt={attempt}
                  onPaint={markPainted}
                  onUnavailable={markUnavailable}
                />
              </Canvas>
            </PreviewBoundary>
          ) : null}
        </div>
      </div>
    </main>
  );
}
