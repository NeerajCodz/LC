import {
  buildDoctorReport,
  inspectCandidate,
  parseDoctorArgs,
} from "../packages/cli/src/commands/doctor.mjs";

function run() {
  let options;
  try {
    options = parseDoctorArgs(process.argv.slice(2), process.platform);
  } catch (error) {
    process.stderr.write(
      (error instanceof Error
        ? error.message
        : "Invalid arguments. See --help.") + "\n",
    );
    process.exitCode = 2;
    return;
  }
  const { help, locations } = options;
  if (help) {
    process.stdout.write(
      "Usage: node scripts/v2-doctor.mjs [--json] " +
        "[--blender <path>] [--gltfpack <path>] [--toktx <path>]\n" +
        "Outputs JSON with read-only checkout observations. Optional paths " +
        "must be absolute files (.exe on Windows). Encoders are candidates, " +
        "not supported toolchain selections. No tools are executed.\n",
    );
  } else {
    const report = buildDoctorReport(
      {
        nodeVersion: process.versions.node,
        platform: process.platform,
        path: process.env.PATH ?? "",
        probe: (candidate) => inspectCandidate(candidate, process.platform),
      },
      locations,
    );
    process.stdout.write(JSON.stringify(report, null, 2) + "\n");
  }
}

try {
  run();
} catch {
  process.stderr.write("Unable to run checkout doctor.\n");
  process.exitCode = 1;
}
