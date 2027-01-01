import { runOfflineRose } from "./rose-offline.mjs";

const command = {
  usage:
    "Usage: lc export rose --format glb --seed 1234 --stage open\n" +
    "  --quality authored-static --out <absolute-new-file.glb> --json [--offline]\n\n" +
    "Export the authored open Rose pose offline as an opaque, vertex-colored GLB.\n" +
    "No UVs, textures, tangents, translucency, or animation.\n" +
    "Choose a new file in an existing local directory outside the project and installed packages.\n" +
    "The output is private, not a release. No overwriting.\n" +
    "Use --help or -h alone.\n",
  stages: ["open"],
  extension: ".glb",
  format: "glb",
  failureCode: "EXPORT_FAILED",
  messages: {
    USAGE: "Invalid export arguments. See lc export --help.",
    EXPORT_FAILED:
      "Could not export the authored open Rose. Check the pinned private @lc/species installation.",
    UNSAFE_OUTPUT:
      "Choose a new .glb file in an existing local directory outside the project and installed packages, without path aliases.",
    OUTPUT_EXISTS: "The output path already exists. Choose a new .glb file.",
    OUTPUT_IO:
      "Could not write the Rose GLB. Check that the destination directory is writable and supports hard links.",
    ABORTED: "Export interrupted before the output was committed.",
  },
  async loadBuilder() {
    const { buildOpenRoseGlb } = await import("./rose-glb.mjs");
    return () => buildOpenRoseGlb();
  },
  receipt({ request, product, runtime, output }) {
    const { bytes, sha256, source } = product;
    return {
      schemaVersion: 1,
      status: "exported",
      mode: "offline",
      artifact: {
        format: "glb",
        profile: "authored-static",
        seed: 1234,
        stage: request.stage,
        species: "rose",
        sha256,
        byteLength: bytes.byteLength,
      },
      source,
      runtime,
      capabilities: {
        opaqueVertexColors: true,
        texture: false,
        tangents: false,
        translucency: false,
        animation: false,
      },
      output,
    };
  },
};

/** @param {string[]} args */
export async function runExport(args) {
  return runOfflineRose(args, command);
}
