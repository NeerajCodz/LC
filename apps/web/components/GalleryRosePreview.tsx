"use client";

import {
  useLayoutEffect,
  useRef,
  useState,
  type ComponentProps,
} from "react";
import type { RosePreviewCanvas } from "./GalleryRosePreviewRenderer";
import { studioStyle, unavailableStyle } from "./roseStudyStyles";

type Preview = ComponentProps<typeof RosePreviewCanvas> & {
  Canvas: typeof RosePreviewCanvas;
};

export function GalleryRosePreview() {
  const frame = useRef<HTMLDivElement>(null);
  const [preview, setPreview] = useState<Preview | "unavailable" | null>(null);

  useLayoutEffect(() => {
    const pane = frame.current;
    if (!pane) return;

    const viewport = window.visualViewport;
    let active = true;
    let intersecting = false;
    let publishedVisible = false;
    let requested = false;
    let Canvas: Preview["Canvas"] | undefined;
    let pendingRenderer: { start: () => void; cancel: () => void } | undefined;

    const canDraw = () => {
      if (
        !active ||
        !intersecting ||
        !pane.isConnected ||
        document.visibilityState !== "visible"
      ) {
        return false;
      }

      // Observer delivery can lag scroll while the import or Canvas sizing is
      // pending. The pane is in unclipped document flow; recheck its viewport.
      const { left, right, top, bottom } = pane.getBoundingClientRect();
      const x = viewport?.offsetLeft ?? 0;
      const y = viewport?.offsetTop ?? 0;
      const width = viewport?.width ?? document.documentElement.clientWidth;
      const height = viewport?.height ?? document.documentElement.clientHeight;
      return (
        Math.min(right, x + width) > Math.max(left, x) &&
        Math.min(bottom, y + height) > Math.max(top, y)
      );
    };

    const runWhenVisible: Preview["runWhenVisible"] = (start, cancel) => {
      if (!active) cancel();
      else if (canDraw()) start();
      else pendingRenderer = { start, cancel };
    };

    function syncVisibility() {
      if (!active) return;
      const visible = canDraw();
      if (visible && !requested) {
        requested = true;
        void import("./GalleryRosePreviewRenderer").then(
          ({ RosePreviewCanvas }) => {
            Canvas = RosePreviewCanvas;
            syncVisibility();
          },
          () => {
            if (active) setPreview("unavailable");
          },
        );
      }
      if (!Canvas) return;

      if (visible && pendingRenderer) {
        const { start } = pendingRenderer;
        pendingRenderer = undefined;
        start();
      }
      if (visible === publishedVisible) return;
      publishedVisible = visible;
      setPreview({ Canvas, visible, canDraw, runWhenVisible });
    }

    function syncPendingAdmission() {
      // A scroll away and back can happen between observer samples. Only
      // revisit the geometry on native scroll when admission might be waiting.
      if (pendingRenderer || (Canvas && !publishedVisible)) syncVisibility();
    }

    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[entries.length - 1];
        intersecting =
          entry.isIntersecting &&
          entry.intersectionRect.width > 0 &&
          entry.intersectionRect.height > 0;
        syncVisibility();
      },
      // Edge contact alone must not start loading.
      { threshold: [0, Number.EPSILON] },
    );
    observer.observe(pane);
    window.addEventListener("scroll", syncPendingAdmission, { passive: true });
    document.addEventListener("visibilitychange", syncVisibility);
    viewport?.addEventListener("scroll", syncVisibility, { passive: true });
    viewport?.addEventListener("resize", syncVisibility);
    return () => {
      active = false;
      pendingRenderer?.cancel();
      pendingRenderer = undefined;
      observer.disconnect();
      window.removeEventListener("scroll", syncPendingAdmission);
      document.removeEventListener("visibilitychange", syncVisibility);
      viewport?.removeEventListener("scroll", syncVisibility);
      viewport?.removeEventListener("resize", syncVisibility);
    };
  }, []);

  return (
    <div ref={frame} data-gallery-rose-preview="" style={studioStyle}>
      {preview === "unavailable" ? (
        <p role="status" style={unavailableStyle}>
          The 3D rose preview could not load. You can still open the Rose study.
        </p>
      ) : preview ? (
        <preview.Canvas
          visible={preview.visible}
          canDraw={preview.canDraw}
          runWhenVisible={preview.runWhenVisible}
        />
      ) : null}
    </div>
  );
}
