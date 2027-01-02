#!/usr/bin/env node
import { runCatalog, runDoctor } from "../src/commands/run.mjs";

const command = process.argv[2];
if (command === "doctor") {
  runDoctor(process.argv.slice(3), "lc");
} else if (command === "catalog") {
  runCatalog(process.argv.slice(3), "lc");
} else if (command === "download") {
  const { runDownload } = await import("../src/commands/download.mjs");
  await runDownload(process.argv.slice(3));
} else if (command === "generate") {
  const { runGenerate } = await import("../src/commands/generate.mjs");
  await runGenerate(process.argv.slice(3));
} else if (command === "export") {
  const { runExport } = await import("../src/commands/export.mjs");
  await runExport(process.argv.slice(3));
} else if (command === "render") {
  const { runRender } = await import("../src/commands/render.mjs");
  await runRender(process.argv.slice(3));
} else if (
  command === undefined ||
  (process.argv.length === 3 && (command === "--help" || command === "-h"))
) {
  process.stdout.write(
    "Usage: lc <command> [options]\n\n" +
      "Commands:\n" +
      "  doctor    Report read-only host observations without executing tools.\n" +
      "  catalog   Query pinned local metadata offline.\n" +
      "  download  Copy one exact verified artifact from the selected local release.\n" +
      "  generate  Evaluate an authored Rose pose into a private local candidate.\n" +
      "  export    Export the authored open Rose as a private, static GLB.\n" +
      "  render    Render a private Rose PNG with an explicit local Blender executable.\n\n" +
      "Run lc <command> --help for command usage.\n",
  );
} else {
  process.stderr.write("Unknown command. See lc --help.\n");
  process.exitCode = 2;
}
