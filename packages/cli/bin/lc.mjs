#!/usr/bin/env node
import { runCatalog, runDoctor } from "../src/commands/run.mjs";

const command = process.argv[2];
if (command === "doctor") {
  runDoctor(process.argv.slice(3), "lc");
} else if (command === "catalog") {
  runCatalog(process.argv.slice(3), "lc");
} else if (
  command === undefined ||
  (process.argv.length === 3 && (command === "--help" || command === "-h"))
) {
  process.stdout.write(
    "Usage: lc <command> [options]\n\n" +
      "Commands:\n" +
      "  doctor   Report read-only host observations without executing tools.\n" +
      "  catalog  Query pinned local metadata offline.\n\n" +
      "Run lc <command> --help for command usage.\n",
  );
} else {
  process.stderr.write("Unknown command. See lc --help.\n");
  process.exitCode = 2;
}
