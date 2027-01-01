"use client";

import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";
import { initialView, SafeCanvas, type StudyView } from "./RoseStudyRenderer";
import { controlStyle, studioStyle } from "./roseStudyStyles";

type Bloom = StudyView["bloom"];
type StudyState = {
  controls: StudyView;
  // Null until this attempt is first in view, then retained while offscreen.
  sceneView: StudyView | null;
  visible: boolean;
  epoch: number;
};

const closeUpControlStyle: CSSProperties = {
  ...controlStyle,
  minBlockSize: 44,
  cursor: "pointer",
  touchAction: "manipulation",
};
const pressedCloseUpControlStyle: CSSProperties = {
  ...closeUpControlStyle,
  background: "var(--lc-ink)",
  color: "var(--lc-bg)",
  borderColor: "var(--lc-ink)",
};

export function RoseStudyCanvas() {
  const frame = useRef<HTMLDivElement>(null);
  const intersecting = useRef(false);
  const canDraw = useCallback(() => intersecting.current, []);
  const [{ controls, sceneView, visible, epoch }, setStudy] =
    useState<StudyState>({
      controls: initialView,
      sceneView: null,
      visible: false,
      epoch: 0,
    });

  useEffect(() => {
    const node = frame.current;
    if (!node) return;

    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[entries.length - 1];
        const visible =
          entry.isIntersecting &&
          entry.intersectionRect.width > 0 &&
          entry.intersectionRect.height > 0;
        if (visible === intersecting.current) return;
        intersecting.current = visible;
        setStudy((current) => ({
          ...current,
          visible,
          sceneView: visible ? current.controls : current.sceneView,
        }));
      },
      // Edge contact can report isIntersecting at zero area. Also observe the
      // transition from touching the edge to a positive intersection.
      { threshold: [0, Number.EPSILON] },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  function updateControls(update: (current: StudyView) => StudyView) {
    const inView = intersecting.current;
    setStudy((current) => {
      const controls = update(current.controls);
      return {
        ...current,
        controls,
        // Keep the last applied SDK pose until the viewer is back on screen.
        sceneView: inView && current.visible ? controls : current.sceneView,
      };
    });
  }

  const retry = useCallback(() => {
    const inView = intersecting.current;
    setStudy((current) => ({
      ...current,
      epoch: current.epoch + 1,
      sceneView: inView && current.visible ? current.controls : null,
    }));
  }, []);

  return (
    <>
      <div
        style={{
          display: "flex",
          flexWrap: "wrap",
          alignItems: "center",
          gap: "0.75rem",
        }}
      >
        <label style={{ display: "flex", alignItems: "center", gap: "0.75rem" }}>
          Bloom stage
          <select
            value={controls.bloom}
            onChange={(event) => {
              const bloom = Number(event.currentTarget.value) as Bloom;
              updateControls((current) => ({ ...current, bloom }));
            }}
            style={controlStyle}
          >
            <option value={0}>Bud</option>
            <option value={0.5}>Half-open</option>
            <option value={1}>Open</option>
          </select>
        </label>
        <button
          type="button"
          aria-pressed={controls.closeUp}
          onClick={() =>
            updateControls((current) => ({
              ...current,
              closeUp: !current.closeUp,
            }))
          }
          style={
            controls.closeUp ? pressedCloseUpControlStyle : closeUpControlStyle
          }
        >
          Rose close-up
        </button>
      </div>
      <div ref={frame} data-rose-study-frame="" style={studioStyle}>
        <SafeCanvas
          key={epoch}
          view={sceneView}
          visible={visible}
          canDraw={canDraw}
          onRetry={retry}
        />
      </div>
    </>
  );
}
