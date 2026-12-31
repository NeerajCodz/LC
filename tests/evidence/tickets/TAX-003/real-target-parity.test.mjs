/** Optional exact published-source replay, not part of the offline synthetic fixture suite. */
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import test from "node:test";
import { tsImport } from "tsx/esm/api";

const targetPath = process.env.LC_TAX003_TARGET_INDEX;
const candidatePath = process.env.LC_TAX003_WFO_CANDIDATES;
const sha256 = (bytes) => createHash("sha256").update(bytes).digest("hex");
const source = {
  authority: "WFO",
  version: "2026-06",
  archiveSha256:
    "75f1ad1f371978c9e46f3044152c07ed276fe57be9fb9a15b3621b19cf231987",
  documentSha256:
    "bc6de815e0f3e4c30e78dbccd400ece0b6259528b04a10c69997ee82b94ec9be",
};
const expected = {
  count: 396788,
  membershipSha256:
    "4bf5cf610a2f94b6dca3d0a6ef7ee22d5cfcedd281e849d406aa710f2f69c728",
  exactTargetFileSha256:
    "fb101fd966d921021b654abfdf464ce1d191bbbc8041139191c706af92dec33f",
  exactCandidatesSha256:
    "470e8ab2713a3f6964d7ef7085b8a589f7d553aa2f5f2062e31508bdd6e50457",
};

test(
  "actual WFO target membership agrees row-for-row with canonical Markdown and does not imply authorship or release",
  {
    skip: !targetPath || !candidatePath,
  },
  async () => {
    const { createAuthoredCatalog, publishedArtifacts, readTargetCatalog } =
      process.env.LC_TAXONOMY_EMITTED === "1"
        ? await import("../../../../packages/taxonomy/dist/catalog-views.js")
        : await tsImport(
            "../../../../packages/taxonomy/src/catalog-views.ts",
            import.meta.url,
          );
    const document = readFileSync(
      new URL("../../../../docs/FLOWERS.md", import.meta.url),
    );
    assert.equal(sha256(document), source.documentSha256);
    const marker = "\n## Complete accepted flowering-plant inventory\n";
    const [, section, unexpected] = document.toString("utf8").split(marker);
    assert(section && unexpected === undefined);
    const canonical = new Map();
    for (const line of section.split("\n")) {
      if (!line || line.startsWith("### ")) continue;
      const match =
        /^- .+ — `(wfo-[0-9]{10})`(?: · (form|prole|subform|subspecies|subvariety|variety))?(?: · source flags extinct)?(?: · authored study: `[a-z0-9-]+`)?$/.exec(
          line,
        );
      assert(match && !canonical.has(match[1]), line);
      canonical.set(match[1], match[2] ?? "species");
    }
    assert.equal(canonical.size, expected.count);
    const witness = [...canonical]
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
      .map(([id, rank]) => `${id}\t${rank}\n`)
      .join("");
    assert.equal(
      sha256(Buffer.from(witness, "utf8")),
      expected.membershipSha256,
    );

    const body = readFileSync(targetPath);
    assert.equal(sha256(body), expected.exactTargetFileSha256);
    const index = readTargetCatalog(body, {
      source,
      sha256,
      count: expected.count,
      membershipSha256: expected.membershipSha256,
    });
    assert.equal(index.count, canonical.size);
    for (const { taxonId, rank } of index.members)
      assert.equal(canonical.get(taxonId), rank, taxonId);
    const candidates = readFileSync(candidatePath);
    assert.equal(sha256(candidates), expected.exactCandidatesSha256);
    const candidateIds = new Set(
      JSON.parse(candidates.toString("utf8")).studies.flatMap(
        ({ candidateTaxonIds }) => candidateTaxonIds,
      ),
    );
    assert.equal(candidateIds.size, 97);
    assert([...candidateIds].every((id) => index.lookup(id) !== null));

    const targetOnly = index.lookup("wfo-0000743296");
    assert.equal(targetOnly.kind, "taxonomy-target");
    assert.equal(targetOnly.implemented, false);
    assert.equal(targetOnly.downloadable, false);
    assert(!candidateIds.has(targetOnly.taxonId));

    const authored = createAuthoredCatalog();
    assert.equal(authored.entries.length, 87);
    assert.equal(authored.lookup(targetOnly.taxonId).status, "not-found");
    assert(
      authored.entries.every(
        ({ slug }) => authored.lookup(slug).identity === null,
      ),
    );
    assert.deepEqual(publishedArtifacts, []);
  },
);
