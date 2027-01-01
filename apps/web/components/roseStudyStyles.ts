import type { CSSProperties } from "react";

export const studioBackground = "#eee9e4";

export const studioStyle: CSSProperties = {
  marginBlockStart: "1rem",
  border: "1px solid var(--lc-line)",
  borderRadius: "0.5rem",
  background: studioBackground,
  position: "relative",
  aspectRatio: "4 / 3",
};

export const statusSurfaceStyle = {
  background: "var(--lc-panel)",
  color: "var(--lc-ink)",
  borderRadius: "0.25rem",
};

export const unavailableStyle = {
  ...statusSurfaceStyle,
  margin: "1rem",
  padding: "1rem",
};

export const controlStyle = {
  background: "var(--lc-panel)",
  border: "1px solid var(--lc-muted)",
  borderRadius: "0.25rem",
  color: "inherit",
  font: "inherit",
  padding: "0.45rem 0.6rem",
};
