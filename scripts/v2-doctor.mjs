import { runDoctor } from "../packages/cli/src/commands/run.mjs";

runDoctor(process.argv.slice(2), "script");
