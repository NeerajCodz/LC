import { runCatalog } from "../packages/cli/src/commands/run.mjs";

runCatalog(process.argv.slice(2), "script");
