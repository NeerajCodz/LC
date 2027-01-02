import { runOfflineRose } from "./rose-offline.mjs";

const blenderPin = "Blender 4.5.18 LTS (build 4b433dc91dcc)";
const glbAlternative = "For a static GLB without Blender, use lc export rose (see lc export --help).";

const command = {
  usage:
    "Usage: lc render rose --seed 1234 --stage open --quality authored-static\n" +
    "  --camera front --light neutral --resolution 256x256 --device cpu\n" +
    "  [--blender <absolute-trusted-local-executable>] --out <absolute-new-file.png> --json [--offline]\n\n" +
    "Render a private, transparent Rose PNG offline with Cycles CPU.\n" +
    `Supply ${blenderPin} explicitly via --blender; no discovery or installation.\n` +
    `${glbAlternative}\n` +
    "Choose a new file in an existing local directory outside the project and installed packages.\n" +
    "The output is private, not a release. No overwriting.\n" +
    "Use --help or -h alone.\n",
  stages: ["open"],
  extension: ".png",
  optionFlags: ["--camera", "--light", "--resolution", "--device", "--blender"],
  readOptions(values) {
    const camera = values.get("--camera");
    const light = values.get("--light");
    const resolution = values.get("--resolution");
    const device = values.get("--device");
    if (
      camera !== "front" ||
      light !== "neutral" ||
      resolution !== "256x256" ||
      !["cpu", "gpu", "cuda", "optix"].includes(device)
    ) {
      return null;
    }
    return { camera, light, resolution, device, blender: values.get("--blender") };
  },
  failureCode: "RENDER_FAILED",
  builderErrorCodes: ["DCC_REQUIRED", "DCC_INCOMPATIBLE", "DEVICE_UNAVAILABLE"],
  messages: {
    USAGE: "Invalid render arguments. See lc render --help.",
    DCC_REQUIRED: `Pass an absolute path to a usable, trusted local ${blenderPin} executable via --blender. ${glbAlternative}`,
    DCC_INCOMPATIBLE: `The selected executable did not report ${blenderPin}. Pass the pinned executable via --blender. ${glbAlternative}`,
    DEVICE_UNAVAILABLE: `Render requires a working Cycles backend with --device cpu. GPU, CUDA, and OptiX are not supported. ${glbAlternative}`,
    RENDER_FAILED:
      "Could not render or read back the authored open Rose with the selected Blender executable. No PNG was written.",
    UNSAFE_OUTPUT:
      "Choose a new .png file in an existing local directory outside the project and installed packages, without path aliases.",
    OUTPUT_EXISTS: "The output path already exists. Choose a new .png file.",
    OUTPUT_IO:
      "Could not write the Rose PNG. Check that the destination directory is writable and supports hard links.",
    ABORTED: "Render interrupted before the output was committed.",
  },
  loadBuilder() {
    return async (_stage, { options, signal }) => {
      if (options.device !== "cpu") {
        throw Object.assign(new Error("This render only supports the Cycles CPU device."), {
          code: "DEVICE_UNAVAILABLE",
        });
      }
      const { renderOpenRose } = await import("./rose-render.mjs");
      signal.throwIfAborted();
      return renderOpenRose({ blender: options.blender, signal });
    };
  },
  receipt({ request, product, runtime, output }) {
    const { bytes, sha256, source, inputSha256, actual } = product;
    const { camera, light, resolution, device } = request.options;
    return {
      schemaVersion: 1,
      status: "rendered",
      mode: "offline",
      artifact: {
        format: "png",
        profile: "authored-static",
        species: "rose",
        seed: 1234,
        stage: request.stage,
        sha256,
        byteLength: bytes.byteLength,
      },
      source,
      input: { format: "glb", sha256: inputSha256 },
      requested: { device, camera, light, resolution },
      actual,
      runtime,
      output,
    };
  },
};

/** @param {string[]} args */
export async function runRender(args) {
  return runOfflineRose(args, command);
}
