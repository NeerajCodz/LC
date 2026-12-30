// Compile-only strict NodeNext consumer of the installed metadata declaration.
import { roseStudyMetadata } from "@lc/species/rose/metadata";

type ExpectedMetadata = Readonly<{
  slug: "rose";
  title: "Rose study";
  kind: "authored-study";
  seed: 1234;
  bloom: readonly [0, 0.5, 1];
  motion: false;
  taxonIdentity: "unverified";
  distributionRights: "unresolved";
  publicArtifact: "not-established";
}>;

type Equal<A, B> =
  (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2
    ? true
    : false;
type Assert<T extends true> = T;
export type ExactMetadata = Assert<
  Equal<typeof roseStudyMetadata, ExpectedMetadata>
>;
