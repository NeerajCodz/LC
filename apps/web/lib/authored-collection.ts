import { authoredCatalog } from "@lc/taxonomy/preview/catalog";

export interface AuthoredCollectionQuery {
  q?: string | string[];
  page?: string | string[];
}

interface AuthoredCollectionRecord {
  slug: string;
  displayName: string;
  authoredScientificLabel: string;
  authoredFamilyLabel: string;
  studyHref: "/flower/rose/" | null;
}

export interface AuthoredCollectionResult {
  query: string;
  page: number;
  pageCount: number;
  total: number;
  records: readonly AuthoredCollectionRecord[];
}

const PAGE_SIZE = 10;
const MAX_QUERY_LENGTH = 80;

function normalizeQuery(value: AuthoredCollectionQuery["q"]) {
  if (typeof value !== "string") return "";
  // Match the native single-line search input's value sanitization.
  const trimmed = value.replace(/[\r\n]/g, "").trim();
  if (trimmed.length <= MAX_QUERY_LENGTH) return trimmed;
  // Keep the truncated query stable when encoded in a pagination URL.
  return trimmed
    .slice(0, MAX_QUERY_LENGTH)
    .replace(/[\uD800-\uDBFF]$/, "")
    .trimEnd();
}

function readPage(value: AuthoredCollectionQuery["page"]) {
  if (typeof value !== "string") return 1;
  const page = Number(value);
  return Number.isSafeInteger(page) && page > 0 && String(page) === value
    ? page
    : 1;
}

export function readAuthoredCollection({
  q,
  page: requestedPage,
}: AuthoredCollectionQuery): AuthoredCollectionResult {
  const query = normalizeQuery(q);
  const key = query.toLowerCase();
  const matches = key
    ? authoredCatalog.filter(
        (row) =>
          row.slug.toLowerCase().includes(key) ||
          row.displayName.toLowerCase().includes(key) ||
          row.authoredScientificLabel.toLowerCase().includes(key) ||
          row.authoredFamilyLabel.toLowerCase().includes(key),
      )
    : authoredCatalog;
  const total = matches.length;
  const pageCount = Math.ceil(total / PAGE_SIZE);
  const page = Math.min(readPage(requestedPage), pageCount || 1);
  const start = (page - 1) * PAGE_SIZE;
  const end = Math.min(start + PAGE_SIZE, total);
  const records: AuthoredCollectionRecord[] = [];
  for (let index = start; index < end; index += 1) {
    const { slug, displayName, authoredScientificLabel, authoredFamilyLabel } =
      matches[index];
    records.push({
      slug,
      displayName,
      authoredScientificLabel,
      authoredFamilyLabel,
      studyHref: slug === "rose" ? "/flower/rose/" : null,
    });
  }
  return { query, page, pageCount, total, records };
}

export function collectionHref(
  path: "/" | "/gallery/",
  query: string,
  page: number,
) {
  const params = new URLSearchParams();
  const normalizedQuery = normalizeQuery(query);
  if (normalizedQuery) params.set("q", normalizedQuery);
  if (page !== 1) params.set("page", String(page));
  const search = params.toString();
  return search ? `${path}?${search}` : path;
}
