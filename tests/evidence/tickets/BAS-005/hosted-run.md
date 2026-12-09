# Hosted frozen CPU run (Refs #18)

The branch-scoped workflow runs automatically on this repository’s `ci/bas005-frozen-cpu` PR to main when the workflow changes. It does not dispatch, deploy, publish, or benchmark the PR head. The immutable V1 checkout supplies the application and lockfile; the separately pinned #552 evidence supplies the expected inputs and untimed replay. The clean installation must execute the existing Fiber lifecycle patch.

On the PR’s **Checks** tab, open **BAS-005 frozen CPU evidence**. For one day the **bas005-frozen-cpu** artifact contains separate stdout, stderr, exit codes and UTC start/end times for the two prescribed commands. Benchmark stdout is the original JSON, including host information. The replay directory contains ten untimed trajectory records; the workflow checks repeatability on this runner and checks input identity against #552. The comparator does not require identical timing or cross-host bitwise floating-point outputs.

For ticket acceptance, preserve reviewed evidence before the artifact expires. Verify the run URL, frozen revision, runner, both exit statuses, 21 passing behavioral tests and the validated 600-sample matrix. A skipped job, failed setup, empty artifact, or supplemental loader run does not meet this gate. No browser, hardware, or release claim follows from this CPU-only check.
