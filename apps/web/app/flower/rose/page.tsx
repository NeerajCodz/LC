import type { Metadata } from "next";
import { RoseStudyCanvas } from "../../../components/RoseStudyCanvas";

export const metadata: Metadata = {
  title: "Rose study | Living Colors",
  description: "A private study of three authored Rose poses in Living Colors.",
};

export default function RoseStudyPage() {
  return (
    <main
      style={{
        maxWidth: "40rem",
        marginInline: "auto",
        padding: "clamp(1rem, 5vw, 3rem)",
      }}
    >
      <header style={{ marginBlockEnd: "1.5rem" }}>
        <p style={{ margin: 0, color: "var(--lc-accent)", fontWeight: 600 }}>
          Living Colors · Private V2 candidate
        </p>
        <h1
          style={{
            font: "400 clamp(2.75rem, 8vw, 4.5rem)/1.05 Georgia, serif",
            margin: "0.25em 0",
          }}
        >
          Rose study
        </h1>
        <p style={{ margin: 0, color: "var(--lc-muted)" }}>
          Seed 1234 · Three authored poses
        </p>
      </header>
      <p>
        This private study shows a rose at three fixed bloom stages: bud,
        half-open, and open.
      </p>
      <p>
        Use Rose close-up to switch between the full rose and a closer view of
        the flower crown.
      </p>
      <RoseStudyCanvas />
      <p style={{ color: "var(--lc-muted)" }}>
        The poses do not animate between stages. This is not a core release or a
        claim of feature parity with the legacy viewer.
      </p>
    </main>
  );
}
