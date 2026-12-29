import { roseStudyMetadata } from "@lc/species/rose/metadata";
import { lookupAuthoredSpecimen } from "@lc/taxonomy/preview/catalog";
import type { Metadata } from "next";
import { RoseStudyCanvas } from "../../../components/RoseStudyCanvas";

export const metadata: Metadata = {
  title: "Rose study | Living Colors",
  description: "A private study of three authored Rose poses in Living Colors.",
};

function formatStatus(status: string) {
  return status.charAt(0).toUpperCase() + status.slice(1).replaceAll("-", " ");
}

function StudyDetail({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt style={{ display: "inline", fontWeight: 600 }}>{label}:</dt>{" "}
      <dd style={{ display: "inline", margin: 0 }}>{value}</dd>
    </div>
  );
}

export default function RoseStudyPage() {
  const specimen = lookupAuthoredSpecimen(roseStudyMetadata.slug);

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
      <details>
        <summary>Study details</summary>
        <dl style={{ margin: "0.5rem 0", color: "var(--lc-muted)" }}>
          {specimen ? (
            <>
              <StudyDetail
                label="Authored scientific label"
                value={specimen.authoredScientificLabel}
              />
              <StudyDetail
                label="Authored family label"
                value={specimen.authoredFamilyLabel}
              />
            </>
          ) : null}
          <StudyDetail
            label="Taxon identity"
            value={formatStatus(roseStudyMetadata.taxonIdentity)}
          />
          <StudyDetail
            label="Distribution rights"
            value={formatStatus(roseStudyMetadata.distributionRights)}
          />
          <StudyDetail
            label="Public artifact"
            value={formatStatus(roseStudyMetadata.publicArtifact)}
          />
          <StudyDetail
            label="Motion"
            value={roseStudyMetadata.motion ? "Supported" : "Not supported"}
          />
        </dl>
      </details>
    </main>
  );
}
