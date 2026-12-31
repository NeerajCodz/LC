import {
  lookupAuthoredSpecimen,
  searchAuthoredSpecimens,
  type AuthoredSlug,
} from "@lc/taxonomy/preview/catalog";

/** Consume authored labels without executing any V1 specimen locator. */
export function probeTaxonomyCatalog(slug: AuthoredSlug, query: string) {
  return {
    specimen: lookupAuthoredSpecimen(slug),
    matches: searchAuthoredSpecimens(query),
  };
}
