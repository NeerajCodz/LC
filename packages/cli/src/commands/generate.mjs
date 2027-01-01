import { runOfflineRose } from "./rose-offline.mjs";

const command = {
  usage:
    "Usage: lc generate rose --seed 1234 --stage <bud|opening|open>\n" +
    "  --quality authored-static --out <absolute-new-file.lcrose> --json [--offline]\n\n" +
    "Evaluate one authored Rose pose offline and report a JSON receipt.\n" +
    "Choose a new file in an existing local directory outside the project and installed packages.\n" +
    "The output is a private candidate, not a release or an export. No overwriting.\n" +
    "Use --help or -h alone.\n",
  stages: ["bud", "opening", "open"],
  extension: ".lcrose",
  failureCode: "GENERATION_FAILED",
  messages: {
    USAGE: "Invalid generation arguments. See lc generate --help.",
    GENERATION_FAILED:
      "Could not generate the authored Rose candidate. Check the pinned private @lc/species installation.",
    UNSAFE_OUTPUT:
      "Choose a new .lcrose file in an existing local directory outside the project and installed packages, without path aliases.",
    OUTPUT_EXISTS: "The output path already exists. Choose a new .lcrose file.",
    OUTPUT_IO:
      "Could not write the Rose candidate. Check that the destination directory is writable and supports hard links.",
    ABORTED: "Generation interrupted before the output was committed.",
  },
  async loadBuilder() {
    return (await import("./rose-candidate.mjs")).buildRoseCandidate;
  },
  receipt({ request, product, runtime, output }) {
    const { bytes, sha256, payloadSha256 } = product;
    return {
      schemaVersion: 1,
      status: "generated",
      mode: "offline",
      artifact: {
        schema: "lc-rose-evaluated-candidate/1",
        species: "rose",
        seed: 1234,
        stage: request.stage,
        quality: "authored-static",
        sha256,
        payloadSha256,
        byteLength: bytes.byteLength,
      },
      runtime,
      output,
    };
  },
};

/** @param {string[]} args */
export async function runGenerate(args) {
  return runOfflineRose(args, command);
}
