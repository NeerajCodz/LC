import "server-only";
import type { ReactNode } from "react";
import {
  collectionHref,
  type AuthoredCollectionResult,
} from "../lib/authored-collection";

const accentText = { color: "var(--lc-accent)" };
const mutedText = { color: "var(--lc-muted)" };
const recordStyle = {
  borderBlockStart: "1px solid var(--lc-line)",
  paddingBlock: "1rem",
};
const searchControlStyle = {
  background: "var(--lc-panel)",
  border: "1px solid var(--lc-muted)",
  borderRadius: "0.25rem",
  color: "inherit",
  font: "inherit",
};
const searchInputStyle = {
  ...searchControlStyle,
  flex: "1 1 16rem",
  minWidth: 0,
  padding: "0.4rem 0.6rem",
};
const searchButtonStyle = { ...searchControlStyle, padding: "0.4rem 0.8rem" };

export function AuthoredCollection({
  path,
  collection: { query, page, pageCount, total, records },
  rosePreview,
}: {
  path: "/" | "/gallery/";
  collection: AuthoredCollectionResult;
  rosePreview?: ReactNode;
}) {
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
          Authored collection
        </h1>
        <p style={{ margin: 0, color: "var(--lc-muted)" }}>
          Browse specimens authored for Living Colors. Only Rose has an
          interactive study in this preview.
        </p>
      </header>

      <form role="search" method="get" action={path}>
        <label htmlFor="collection-search" style={{ fontWeight: 600 }}>
          Search authored specimens
        </label>
        <div
          style={{
            display: "flex",
            flexWrap: "wrap",
            gap: "0.5rem",
            marginBlockStart: "0.25rem",
          }}
        >
          <input
            id="collection-search"
            type="search"
            name="q"
            defaultValue={query}
            style={searchInputStyle}
          />
          <button type="submit" style={searchButtonStyle}>
            Search
          </button>
        </div>
      </form>

      {total === 0 ? (
        <p>No authored specimens match your search.</p>
      ) : (
        <>
          <p style={mutedText}>
            {total} authored {total === 1 ? "specimen" : "specimens"}
          </p>
          <ul role="list" style={{ listStyle: "none", padding: 0 }}>
            {records.map((record) => (
              <li key={record.slug} style={recordStyle}>
                <h2
                  style={{ font: "400 1.75rem/1.2 Georgia, serif", margin: 0 }}
                >
                  {record.displayName}
                </h2>
                <dl style={{ margin: "0.5rem 0", color: "var(--lc-muted)" }}>
                  <div>
                    <dt style={{ display: "inline", fontWeight: 600 }}>
                      Authored scientific label:
                    </dt>{" "}
                    <dd style={{ display: "inline", margin: 0 }}>
                      {record.authoredScientificLabel}
                    </dd>
                  </div>
                  <div>
                    <dt style={{ display: "inline", fontWeight: 600 }}>
                      Authored family label:
                    </dt>{" "}
                    <dd style={{ display: "inline", margin: 0 }}>
                      {record.authoredFamilyLabel}
                    </dd>
                  </div>
                </dl>
                {record.studyHref ? (
                  <>
                    <a href={record.studyHref} style={accentText}>
                      Open {record.displayName} study
                    </a>
                    {record.slug === "rose" ? rosePreview : null}
                  </>
                ) : (
                  <p style={{ margin: 0, color: "var(--lc-muted)" }}>
                    Study unavailable in this preview
                  </p>
                )}
              </li>
            ))}
          </ul>
        </>
      )}

      {pageCount > 1 ? (
        <nav
          aria-label="Collection pagination"
          style={{ display: "flex", flexWrap: "wrap", gap: "1rem" }}
        >
          {page > 1 ? (
            <a href={collectionHref(path, query, page - 1)} style={accentText}>
              Previous
            </a>
          ) : null}
          <span>
            Page {page} of {pageCount}
          </span>
          {page < pageCount ? (
            <a href={collectionHref(path, query, page + 1)} style={accentText}>
              Next
            </a>
          ) : null}
        </nav>
      ) : null}
    </main>
  );
}
