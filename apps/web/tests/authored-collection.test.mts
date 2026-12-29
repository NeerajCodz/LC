import assert from "node:assert/strict";
import { test } from "node:test";
import { authoredCatalog } from "@lc/taxonomy/preview/catalog";
import {
  collectionHref,
  readAuthoredCollection,
} from "../lib/authored-collection.ts";

const PAGE_SIZE = 10;

test("browse pages cover the catalog in authored order and expose only Rose's study", () => {
  const pageCount = Math.ceil(authoredCatalog.length / PAGE_SIZE);
  const records = [];
  for (let page = 1; page <= pageCount; page += 1) {
    const result = readAuthoredCollection({ page: String(page) });
    assert.equal(result.page, page);
    assert.equal(result.pageCount, pageCount);
    assert.equal(result.total, authoredCatalog.length);
    assert.equal(
      result.records.length,
      Math.min(PAGE_SIZE, authoredCatalog.length - (page - 1) * PAGE_SIZE),
    );
    records.push(...result.records);
  }

  assert.equal(
    new Set(records.map(({ slug }) => slug)).size,
    authoredCatalog.length,
  );
  assert.deepEqual(
    records,
    authoredCatalog.map(
      ({
        slug,
        displayName,
        authoredScientificLabel,
        authoredFamilyLabel,
      }) => ({
        slug,
        displayName,
        authoredScientificLabel,
        authoredFamilyLabel,
        studyHref: slug === "rose" ? "/flower/rose/" : null,
      }),
    ),
  );
  assert.deepEqual(
    records
      .filter(({ studyHref }) => studyHref !== null)
      .map(({ slug }) => slug),
    ["rose"],
  );
});

test("invalid or repeated options fall back independently, and safe overflow clamps", () => {
  const first = readAuthoredCollection({});
  for (const page of [
    "",
    "0",
    "-2",
    "02",
    "+2",
    "2.0",
    "2e0",
    "0x2",
    " 2",
    "2\n",
    "9007199254740992",
    ["2"],
    ["2", "3"],
  ]) {
    assert.deepEqual(
      readAuthoredCollection({ page }),
      first,
      JSON.stringify(page),
    );
  }
  assert.deepEqual(readAuthoredCollection({ q: " \t " }), first);

  const second = readAuthoredCollection({ page: "2" });
  assert.deepEqual(readAuthoredCollection({ q: ["rose"], page: "2" }), second);
  assert.deepEqual(
    readAuthoredCollection({ q: ["rose", "lotus"], page: "2" }),
    second,
  );
  assert.deepEqual(
    readAuthoredCollection({ q: "lotus", page: ["2", "3"] }),
    readAuthoredCollection({ q: "lotus" }),
  );
  assert.deepEqual(
    readAuthoredCollection({ page: String(Number.MAX_SAFE_INTEGER) }),
    readAuthoredCollection({ page: String(first.pageCount) }),
  );
});

test("search matches each authored label and slug case-insensitively", () => {
  for (const [q, slugs] of [
    ["OF-THE-VALL", ["lily-of-the-valley"]],
    ["Of The Vall", ["lily-of-the-valley"]],
    ["  ROSA × HYB  ", ["rose"]],
    ["ROSACEAE", ["rose", "cherry-blossom"]],
  ] as const) {
    const result = readAuthoredCollection({ q });
    assert.equal(result.query, q.trim());
    assert.deepEqual(
      result.records.map(({ slug }) => slug),
      slugs,
    );
  }
});

test("pasted URL line breaks cannot change the displayed search or its results", () => {
  const origin = "https://example.test";
  const original = new URL(
    "/gallery/?q=+Ro%0Dsa+%C3%97+hy%0D%0Abr%0Aida+",
    origin,
  );
  const q = original.searchParams.get("q");
  assert(q);
  const result = readAuthoredCollection({ q });
  assert.equal(result.query, "Rosa × hybrida");
  assert.deepEqual(
    result.records.map(({ slug }) => slug),
    ["rose"],
  );

  const href = collectionHref("/gallery/", result.query, result.page);
  assert.equal(href, "/gallery/?q=Rosa+%C3%97+hybrida");
  assert.equal(collectionHref("/gallery/", q, result.page), href);
  const regenerated = new URL(href, origin);
  assert.deepEqual(
    readAuthoredCollection(Object.fromEntries(regenerated.searchParams)),
    result,
  );
});

test("filtering determines totals and the last page before projection", () => {
  const slugs = authoredCatalog
    .filter(({ authoredFamilyLabel }) => authoredFamilyLabel.endsWith("aceae"))
    .map(({ slug }) => slug);
  const pageCount = Math.ceil(slugs.length / PAGE_SIZE);

  const second = readAuthoredCollection({ q: "ACEAE", page: "2" });
  assert.equal(second.page, 2);
  assert.equal(second.total, slugs.length);
  assert.equal(second.pageCount, pageCount);
  assert.deepEqual(
    second.records.map(({ slug }) => slug),
    slugs.slice(10, 20),
  );

  const last = readAuthoredCollection({ q: "ACEAE", page: "1000" });
  assert.equal(last.page, pageCount);
  assert.deepEqual(
    last.records.map(({ slug }) => slug),
    slugs.slice((pageCount - 1) * PAGE_SIZE),
  );
});

test("empty search results stay on page one and the trimmed query is bounded", () => {
  const q = "X".repeat(80);
  assert.deepEqual(
    readAuthoredCollection({
      q: `  ${q.slice(0, 79)}\r\nXextra  `,
      page: "99",
    }),
    {
      query: q,
      page: 1,
      pageCount: 0,
      total: 0,
      records: [],
    },
  );
});

test("collection links omit defaults and preserve one escaped search value", () => {
  assert.equal(collectionHref("/", "", 1), "/");
  assert.equal(collectionHref("/gallery/", "", 1), "/gallery/");
  assert.equal(collectionHref("/", "", 2), "/?page=2");
  assert.equal(collectionHref("/", "Rose", 1), "/?q=Rose");
  assert.equal(
    collectionHref("/gallery/", "A + B/&=# ×", 2),
    "/gallery/?q=A+%2B+B%2F%26%3D%23+%C3%97&page=2",
  );

  const prefix = "x".repeat(79);
  for (const raw of [`${prefix} extra`, `${prefix}🌹extra`]) {
    const { query, page } = readAuthoredCollection({ q: raw });
    const url = new URL(
      collectionHref("/gallery/", query, page),
      "https://example.test",
    );
    assert.equal(url.searchParams.get("q"), prefix);
  }
});
