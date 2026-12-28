import type { RegistryRecords } from "../../packages/registry/src/manifest-schema";

const schema = "lc.registry-records/1";

export const targetOnlyRecordsFixture = {
  schema,
  targets: [
    {
      authority: "fixture-taxonomy",
      snapshot: "fixture-snapshot-1",
      taxonId: "fixture-taxon-unresolved",
      scientificName: "Fictiflora exemplaris",
      mapping: { status: "unresolved" },
    },
  ],
  authored: [],
  published: [],
} as const satisfies RegistryRecords;

const noCapabilities = {
  master: false,
  glb: false,
  usd: false,
  react: false,
  bloom: false,
  wind: false,
  contact: false,
  wilting: false,
} as const;

// These synthetic source identifiers are not Git commits or approval evidence.
export const authoredOnlyRecordsFixture = {
  schema,
  targets: [],
  authored: [
    {
      specimenId: "fixture-authored-specimen",
      slug: "fixture-authored",
      sourceCommit: "197d790fff095f9c854d4dcbe8be5d3500ec12c3",
      status: "authored",
      variants: ["open", "closed"],
      capabilities: noCapabilities,
    },
  ],
  published: [],
} as const satisfies RegistryRecords;

const releaseSource = {
  specimenId: "fixture-release-specimen",
  slug: "fixture-release",
  sourceCommit: "1b643cadf1bab2177b738243244ba8262debf04b",
  status: "authored",
  variants: ["open", "closed"],
  capabilities: noCapabilities,
} as const;

const releaseBinding = {
  specimenId: releaseSource.specimenId,
  version: "0.0.0-fixture.1",
  profile: "fixture-profile",
  profileRevision: "fixture-profile-rev-1",
  format: "glb",
  variant: "open",
  // SHA-256 of UTF-8 `fixture master bytes; not LC material`, without a newline.
  masterRevision:
    "65db3fa11b21a9bda31e4391d559bd2493b19126853ec00304e850904c389be6",
  // The release pins an earlier source than the current authored record.
  sourceCommit: "85e6ea98d0980572fc2afe53013f65cc19507faf",
} as const;

// SHA-256 and byte count of UTF-8 `fixture artifact bytes; not LC material`
// without a trailing newline. No artifact file exists at the fixture path.
const fixtureBytes = {
  sha256: "c8ca9668f763444c03b69b6a0a10fb14d51cb1eda96046c27eea01c7b1debf85",
  byteLength: 39,
} as const;

export const registryRecordsFixture = {
  schema,
  targets: targetOnlyRecordsFixture.targets,
  authored: [...authoredOnlyRecordsFixture.authored, releaseSource],
  published: [
    {
      ...releaseBinding,
      artifact: { path: "fixtures/not-lc-material.glb", ...fixtureBytes },
      rights: {
        license: "LicenseRef-LC-Registry-Fixture",
        attribution: "Synthetic registry test fixture; not LC material.",
      },
      receipt: {
        ...releaseBinding,
        ...fixtureBytes,
        // Synthetic branch coverage only; no checks were performed on LC material.
        checks: {
          anatomy: { status: "not-applicable", reason: "Inert fixture bytes." },
          geometry: {
            status: "not-applicable",
            reason: "No geometry present.",
          },
          optics: { status: "not-applicable", reason: "No optical material." },
          animation: { status: "not-applicable", reason: "No animation data." },
          importer: { status: "pass" },
          performance: {
            status: "not-applicable",
            reason: "No runtime asset.",
          },
          license: { status: "pass" },
        },
      },
      capabilities: { ...noCapabilities, glb: true },
    },
  ],
} as const satisfies RegistryRecords;
