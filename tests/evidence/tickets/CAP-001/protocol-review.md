# CAP-001 author checklist — 2026-12-13

Base: public `b7577531c9dc0f55f91bed28803308c50b015464`. This is a **new candidate**, not a restoration of the lost Dec 12 private patch. Independent review is **pending**. This checklist is only an author mapping to #28, not an acceptance/signoff record.

| Criterion | Candidate location | Remaining boundary |
| --- | --- | --- |
| AC1 | `docs/capture/protocol.md` §1; separate permission objects in blank record | Opaque IDs are not legally verified; no actual grants. |
| AC2 | Protocol §2 and `acquisition` dictionary | No actual calibrated physical capture. |
| AC3 | Protocol §3, 11 blank scene rows, availability/reason | No raw-linear scene, HDR, animation or wet/dry comparison produced. |
| AC4 | Protocol §4, 18 blank board rows and contact-sheet fields | No board or contact sheet produced. |
| AC5 | Protocol §5, claim schema and negative tests | E0–E4 are per claim, not scientific validation. |
| AC6 | Protocol §6, 11 blank axes, critical-failure test | QA-001 tolerances and held-out acceptance remain separate. |

Run `node --test tests/evidence/tickets/CAP-001/check.test.mjs` and `npm run docs:check` from the checkout. Tests must explicitly reject malformed permissions, missing scene metadata/HDR/timebase, E0 assertions, E1 numeric arrays, empty or infinite E3 measurements, invalid availability and typed critical flags. Successful checks confirm structure only. Do not mark CAP-002/003, captures, rights or release approved from this checklist.
