import { sourceRows, type AuthoredSlug } from "./generated/authored-catalog.js";

export type { AuthoredSlug } from "./generated/authored-catalog.js";

/** Labels preserve authoring copy. They are not reviewed taxonomic treatments. */
export interface AuthoredSpecimenRecord<Slug extends string = string> {
  readonly kind: "authored";
  readonly slug: Slug;
  readonly displayName: string;
  readonly authoredScientificLabel: string;
  readonly authoredFamilyLabel: string;
  readonly entrypoint: {
    readonly kind: "legacy-v1-module";
    readonly path: string;
    readonly exportName: string;
  };
}

export const authoredCatalog: readonly AuthoredSpecimenRecord<AuthoredSlug>[] =
  Object.freeze(
    sourceRows.map(
      ([
        slug,
        displayName,
        authoredScientificLabel,
        authoredFamilyLabel,
        path,
        exportName,
      ]) =>
        Object.freeze({
          kind: "authored" as const,
          slug,
          displayName,
          authoredScientificLabel,
          authoredFamilyLabel,
          entrypoint: Object.freeze({
            kind: "legacy-v1-module" as const,
            path,
            exportName,
          }),
        }),
    ),
  );

const bySlug = new Map<string, AuthoredSpecimenRecord<AuthoredSlug>>(
  authoredCatalog.map((row) => [row.slug, row]),
);

/** Exact authored slug selection. Taxonomic names and aliases are not slug guesses. */
export function lookupAuthoredSpecimen(slug: string) {
  return bySlug.get(slug) ?? null;
}

/** Search authoring copy only, in source order, with a bounded result set. */
export function searchAuthoredSpecimens(query: string, limit = 25) {
  if (!Number.isInteger(limit) || limit < 0 || limit > 100) {
    throw new RangeError(
      "Authored search limit must be an integer between 0 and 100.",
    );
  }
  const key = query.trim().toLowerCase();
  if (!key || limit === 0) return [];
  const matches = [];
  for (const entry of authoredCatalog) {
    if (
      [
        entry.slug,
        entry.displayName,
        entry.authoredScientificLabel,
        entry.authoredFamilyLabel,
      ].some((label) => label.toLowerCase().includes(key))
    ) {
      matches.push(entry);
      if (matches.length === limit) break;
    }
  }
  return matches;
}
