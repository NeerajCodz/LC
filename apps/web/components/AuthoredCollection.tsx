import "server-only";
import {
  collectionHref,
  type AuthoredCollectionResult,
} from "../lib/authored-collection";

export function AuthoredCollection({
  path,
  collection: { query, page, pageCount, total, records },
}: {
  path: "/" | "/gallery/";
  collection: AuthoredCollectionResult;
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
        <p style={{ margin: 0, color: "#6b374e", fontWeight: 600 }}>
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
        <p style={{ margin: 0, color: "#614f48" }}>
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
            style={{
              flex: "1 1 16rem",
              minWidth: 0,
              font: "inherit",
              padding: "0.4rem 0.6rem",
            }}
          />
          <button
            type="submit"
            style={{ font: "inherit", padding: "0.4rem 0.8rem" }}
          >
            Search
          </button>
        </div>
      </form>

      {total === 0 ? (
        <p>No authored specimens match your search.</p>
      ) : (
        <>
          <p style={{ color: "#614f48" }}>
            {total} authored {total === 1 ? "specimen" : "specimens"}
          </p>
          <ul role="list" style={{ listStyle: "none", padding: 0 }}>
            {records.map((record) => (
              <li
                key={record.slug}
                style={{
                  borderBlockStart: "1px solid #d9cfc8",
                  paddingBlock: "1rem",
                }}
              >
                <h2
                  style={{ font: "400 1.75rem/1.2 Georgia, serif", margin: 0 }}
                >
                  {record.displayName}
                </h2>
                <dl style={{ margin: "0.5rem 0", color: "#614f48" }}>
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
                  <a href={record.studyHref} style={{ color: "#6b374e" }}>
                    Open {record.displayName} study
                  </a>
                ) : (
                  <p style={{ margin: 0, color: "#614f48" }}>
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
            <a
              href={collectionHref(path, query, page - 1)}
              style={{ color: "#6b374e" }}
            >
              Previous
            </a>
          ) : null}
          <span>
            Page {page} of {pageCount}
          </span>
          {page < pageCount ? (
            <a
              href={collectionHref(path, query, page + 1)}
              style={{ color: "#6b374e" }}
            >
              Next
            </a>
          ) : null}
        </nav>
      ) : null}
    </main>
  );
}
