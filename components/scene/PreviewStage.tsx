"use client";
import { BOTANICAL_TONE_MAPPING } from "@/lib/three/botanicalColor";
import {
  createContext,
  memo,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState,
  useLayoutEffect,
  type ReactNode,
} from "react";
import {
  createPortal,
  useFrame,
  useThree,
  type RootState,
} from "@react-three/fiber";
import { Scene } from "three";
import { botanicalEvents } from "@/lib/three/events";
import {
  previewIntersectsViewport,
  releaseSceneGeometry,
} from "@/lib/three/previewResidency";
import { RenderActivity } from "@/hooks/useActiveFrame";
import { BotanicalView } from "../flowers/BotanicalView";
import type { FlowerType } from "@/lib/flowers/types";
import type { FlowerView } from "@/lib/flowers/views";
import { useExperienceSettings } from "@/hooks/useExperienceSettings";
import { RenderBudget } from "./RenderBudget";
import { SafeCanvas } from "./SafeCanvas";
import { useWebGL2Support, WebGLUnavailable } from "./WebGLSupport";

export interface PreviewEntry {
  node: HTMLDivElement;
  type: FlowerType;
  angle: FlowerView;
  bloom: number;
  hovered: boolean;
  visible: boolean;
  detailed: boolean;
}
const Registry = createContext<{
  update: (id: string, entry: PreviewEntry) => void;
  remove: (id: string) => void;
  unavailable: boolean;
} | null>(null);
export function usePreviewStage() {
  const stage = useContext(Registry);
  if (!stage) throw new Error("FlowerPreview must be inside PreviewStage");
  return stage;
}

/** One in-flow WebGL surface per gallery. Its pixels scroll with the DOM. */
export function PreviewStage({
  children,
  className,
}: {
  children: ReactNode;
  className: string;
}) {
  const [entries, setEntries] = useState<Record<string, PreviewEntry>>({});
  const [previewUnavailable, setPreviewUnavailable] = useState(false);
  const [canvasAttempt, setCanvasAttempt] = useState(0);
  const gridRef = useRef<HTMLDivElement>(null);
  const webGL2 = useWebGL2Support();
  const showRetry = webGL2 === true && previewUnavailable;
  const unavailable = webGL2 === false || showRetry;
  const { constrained } = useExperienceSettings();
  const markPreviewUnavailable = useCallback(() => {
    setPreviewUnavailable(true);
  }, []);
  const retryPreview = () => {
    gridRef.current?.focus({ preventScroll: true });
    setPreviewUnavailable(false);
    setCanvasAttempt((attempt) => attempt + 1);
  };
  const update = useCallback((id: string, entry: PreviewEntry) => {
    setEntries((current) => {
      // Lazy initialization is one-way: hide pauses a scene; it never deletes it.
      if (!entry.visible && !current[id]) return current;
      return { ...current, [id]: entry };
    });
  }, []);
  const remove = useCallback((id: string) => {
    setEntries((current) => {
      if (!current[id]) return current;
      const next = { ...current };
      delete next[id];
      return next;
    });
  }, []);
  const registry = useMemo(
    () => ({ update, remove, unavailable }),
    [update, remove, unavailable],
  );
  const loaded = Object.entries(entries);
  const active = loaded.some(([, entry]) => entry.visible);
  return (
    <Registry.Provider value={registry}>
      {showRetry && <WebGLUnavailable inline onRetry={retryPreview} />}
      <div
        ref={gridRef}
        tabIndex={-1}
        className={`${className} preview-stage`}
        data-retained-scenes={loaded.length}
      >
        {webGL2 === true && loaded.length > 0 && (
          <div className="preview-stage-surface" aria-hidden="true">
            <SafeCanvas
              key={canvasAttempt}
              events={botanicalEvents}
              resize={{ scroll: false }}
              frameloop="never"
              dpr={1}
              gl={{
                antialias: true,
                alpha: true,
                toneMapping: BOTANICAL_TONE_MAPPING,
                powerPreference: constrained ? "low-power" : "high-performance",
              }}
              unavailableFallback={null}
              onUnavailable={markPreviewUnavailable}
            >
              <RenderBudget
                active={active}
                constrained={constrained}
                macro={loaded.some(
                  ([, entry]) => entry.visible && entry.angle === "macro",
                )}
              />
              <ClearStage />
              {loaded.map(([id, entry]) => (
                <RetainedView key={id} entry={entry} />
              ))}
            </SafeCanvas>
          </div>
        )}
        {children}
      </div>
    </Registry.Provider>
  );
}

function ClearStage() {
  useFrame(({ gl }) => {
    gl.setScissorTest(false);
    gl.setClearColor(0, 0);
    gl.clear(true, true, true);
  }, 1);
  return null;
}

function RetainedView({ entry }: { entry: PreviewEntry }) {
  const [scene] = useState(() => new Scene());
  const compute = useCallback(
    (event: MouseEvent, state: RootState) => {
      const rect = entry.node.getBoundingClientRect();
      state.pointer.set(
        ((event.clientX - rect.left) / rect.width) * 2 - 1,
        (-(event.clientY - rect.top) / rect.height) * 2 + 1,
      );
      state.raycaster.setFromCamera(state.pointer, state.camera);
    },
    [entry.node],
  );
  useLayoutEffect(() => {
    entry.node.setAttribute("data-scene-id", scene.uuid);
    return () => {
      entry.node.removeAttribute("data-scene-id");
    };
  }, [entry.node, scene]);
  return createPortal(
    <RenderActivity value={entry.visible}>
      <RetainedFlower entry={entry} />
      <DrawView entry={entry} />
    </RenderActivity>,
    scene,
    { events: { compute } },
  );
}

// A global angle/bloom change should not rebuild every offscreen specimen.
// Apply their latest inputs when they become visible; activity context still
// reaches the existing descendants immediately to pause their frame callbacks.
const RetainedFlower = memo(
  function RetainedFlower({ entry }: { entry: PreviewEntry }) {
    return <BotanicalView {...entry} />;
  },
  (_, next) => !next.entry.visible,
);

function DrawView({ entry }: { entry: PreviewEntry }) {
  const getState = useThree((state) => state.get);
  const lastRect = useRef("");
  const resident = useRef(false);
  const release = useCallback(() => {
    if (!resident.current) return;
    releaseSceneGeometry(getState().scene);
    resident.current = false;
  }, [getState]);
  useLayoutEffect(() => {
    if (!entry.visible) release();
  }, [entry.visible, release]);
  useLayoutEffect(() => {
    // Pointer coordinates feed the flower's damped tracking without a global listener.
    const move = (event: PointerEvent) => {
      const rect = entry.node.getBoundingClientRect();
      const state = getState();
      state.pointer.set(
        ((event.clientX - rect.left) / rect.width) * 2 - 1,
        (-(event.clientY - rect.top) / rect.height) * 2 + 1,
      );
    };
    entry.node.addEventListener("pointermove", move, { passive: true });
    return () => entry.node.removeEventListener("pointermove", move);
  }, [entry.node, getState]);
  useFrame(({ gl, camera, scene }) => {
    if (!entry.visible) return;
    const rect = entry.node.getBoundingClientRect();
    const canvas = gl.domElement.getBoundingClientRect();
    // The initialization observer includes a margin and the card's caption.
    // Neither should keep an entirely offscreen preview resident on the GPU.
    if (
      !previewIntersectsViewport(rect, window.innerWidth, window.innerHeight)
    ) {
      release();
      return;
    }
    // Both bounds are sampled together. No debounced viewport offset, and no
    // fixed overlay: the browser compositor moves the entire surface naturally.
    const left = rect.left - canvas.left;
    const top = rect.top - canvas.top;
    const bottom = canvas.height - top - rect.height;
    if ("aspect" in camera && camera.aspect !== rect.width / rect.height) {
      camera.aspect = rect.width / rect.height;
      camera.updateProjectionMatrix();
    }
    gl.autoClear = false;
    gl.setViewport(left, bottom, rect.width, rect.height);
    gl.setScissor(left, bottom, rect.width, rect.height);
    gl.setScissorTest(true);
    gl.clear(true, true, true);
    gl.render(scene, camera);
    resident.current = true;
    gl.setScissorTest(false);
    const key = `${left.toFixed(2)},${top.toFixed(2)},${rect.width},${rect.height}`;
    if (lastRect.current !== key) {
      lastRect.current = key;
      entry.node.setAttribute("data-render-rect", key);
    }
  }, 2);
  return null;
}
