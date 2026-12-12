/**
 * Evidence-only projection of caller-supplied historical bindings through TAX-001.
 * A route or source candidate never supplies a specimen ID on its own.
 */
const emitted = process.env.LC_TAXONOMY_EMITTED === "1";
const {
  lookupIdentityRoute,
  readIdentityRegister,
  validateIdentityRegisterTransition,
} = await import(
  emitted
    ? "../../../../packages/taxonomy/dist/index.js"
    : "../../../../packages/taxonomy/src/index.ts"
);

function exactText(value, field) {
  if (typeof value !== "string" || !value || value.trim() !== value) {
    throw new TypeError(`${field} must be exact non-empty text`);
  }
  return value;
}

function ordinal(a, b) {
  return a === b ? 0 : a < b ? -1 : 1;
}

function sources(record) {
  return record.treatments.map(
    ({ source: { authority, version, identifier } }) => ({
      authority,
      version,
      identifier,
    }),
  );
}

export function auditHistoricalWfoBindings({
  previous,
  current,
  assignments,
  candidateSlugs,
}) {
  const before = readIdentityRegister(previous);
  const after = validateIdentityRegisterTransition(before, current);
  if (!Array.isArray(candidateSlugs) || !Array.isArray(assignments)) {
    throw new TypeError(
      "explicit historical assignments and candidate slugs must be arrays",
    );
  }

  const routes = new Set();
  for (const candidate of candidateSlugs) {
    const slug = exactText(candidate, "candidate slug");
    if (routes.has(slug))
      throw new TypeError(`duplicate candidate slug: ${slug}`);
    routes.add(slug);
  }

  const boundBySlug = new Map();
  const boundIds = new Set();
  for (const row of assignments) {
    if (!row || Object.keys(row).sort().join(",") !== "slug,specimenId") {
      throw new TypeError(
        "explicit historical assignment requires exactly slug and specimenId",
      );
    }
    const slug = exactText(row.slug, "explicit historical slug");
    const specimenId = exactText(
      row.specimenId,
      "explicit historical specimenId",
    );
    if (boundBySlug.has(slug) || boundIds.has(specimenId)) {
      throw new TypeError(
        "duplicate assignment of a historical slug or stable specimen ID",
      );
    }
    boundBySlug.set(slug, specimenId);
    boundIds.add(specimenId);
  }
  for (const [slug, specimenId] of boundBySlug) {
    if (!routes.has(slug))
      throw new TypeError(
        `explicit historical assignment is not a candidate slug: ${slug}`,
      );
    for (const register of [before, after]) {
      const found = lookupIdentityRoute(register, slug);
      if (found.status !== "canonical" || found.specimenId !== specimenId) {
        throw new TypeError(
          `explicit historical assignment is not the exact canonical binding: ${slug}`,
        );
      }
    }
  }

  const authored = (register) =>
    new Map(
      register.records
        .filter((record) => record.kind === "authored-specimen")
        .map((record) => [record.history.specimen.id, record]),
    );
  const previousById = authored(before);
  const currentById = authored(after);
  for (const {
    history: {
      specimen: { slug, id },
    },
  } of previousById.values()) {
    if (boundBySlug.get(slug) !== id) {
      throw new TypeError(
        `missing explicit historical assignment for canonical route: ${slug}`,
      );
    }
  }

  return {
    schema: "lc-tax002-historical-binding-witness/1",
    routes: [...routes].sort(ordinal).map((slug) => {
      const specimenId = boundBySlug.get(slug);
      if (!specimenId)
        return {
          slug,
          status: "unbound-no-verified-stable-lc-id",
          specimenId: null,
        };
      const previousRecord = previousById.get(specimenId);
      const currentRecord = currentById.get(specimenId);
      return {
        slug,
        status: "explicit-historical-binding",
        specimenId,
        previousSources: sources(previousRecord),
        currentSources: sources(currentRecord),
        previousIdentity: previousRecord.identity.status,
        currentIdentity: currentRecord.identity.status,
      };
    }),
    retainedAliases: (before.aliases.status === "declared"
      ? before.aliases.rows
      : []
    )
      .map(({ alias }) => alias)
      .sort(ordinal)
      .map((alias) => ({
        alias,
        lookup: lookupIdentityRoute(after, alias),
      })),
  };
}
