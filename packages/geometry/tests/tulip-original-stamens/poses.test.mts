import assert from "node:assert/strict";
import { test } from "node:test";
import { buildTulipOriginalPose } from "../../src/tulip/original-pose/index.mjs";
import { axes, normal } from "../tulip-original-inner-whorl/fixture.mjs";
import { profiles } from "../tulip-original-inner-whorl/section.mjs";
import {
  custody,
  dot,
  size,
  sub,
  topology,
  xyz,
  type P,
} from "../tulip-original-rooted/audit.mjs";
import { build } from "./fixture.mjs";

const trials = ["cup-inward-1", "cup-inward-2"] as const;
const streams = ["referencePosition", "position"] as const;
const regions = new Set([
  "throat",
  "skin/back",
  "skin/front",
  "rim/left",
  "rim/right",
  "tip",
]);

test("selecting r4 returns the exact original R4 shell, including both coordinate streams", () => {
  const { poseCandidate, ...shell } = buildTulipOriginalPose("r4");
  assert.equal(poseCandidate, "r4");
  assert.deepEqual(shell, build());
});

test("unknown and non-string pose selectors cannot silently select a shape", () => {
  type Candidate = Parameters<typeof buildTulipOriginalPose>[0];
  for (const value of [
    "",
    "cup-inward-3",
    "toString",
    "__proto__",
    0.5,
    null,
    undefined,
    ["r4"],
  ])
    assert.throws(() => buildTulipOriginalPose(value as Candidate));
});

test("both distinct inward trials preserve the R4 attachments and real six-tepal shell", () => {
  const r4 = build();
  assert.equal(r4.tepals.length, 3);
  assert.equal(r4.innerTepals.length, 3);
  assert.equal(r4.stamens.length, 6);
  assert.deepEqual(r4.head.ports, []);

  const movable = new Set<number>();
  const charts = [
    ...r4.tepals.map((tepal) => ({ tepal, inner: false })),
    ...r4.innerTepals.map((tepal) => ({ tepal, inner: true })),
  ].map(({ tepal, inner }) => {
    const { owner, sections, tip, rim, throat } = tepal;
    for (const i of [...sections.flat(), tip]) {
      assert.equal(r4.vertexOwners[i], owner);
      movable.add(i);
    }
    for (const i of [...rim, ...throat])
      assert.ok(!movable.has(i), "movable tepal attachment " + r4.vertexIds[i]);
    const faces: number[] = [],
      seen = new Set<string>();
    for (const [f, o] of r4.faceOwners.entries()) {
      if (o !== owner) continue;
      faces.push(f);
      const [part, side] = r4.faceIds[f].slice(owner.length + 3).split("/", 2);
      seen.add(part === "skin" || part === "rim" ? `${part}/${side}` : part);
    }
    assert.deepEqual(seen, regions, "missing owner chart regions: " + owner);
    return { tepal, inner, faces };
  });

  const variants = trials.map((candidate) => buildTulipOriginalPose(candidate));
  for (const [j, m] of variants.entries()) {
    const { poseCandidate } = m;
    assert.equal(poseCandidate, trials[j]);
    assert.deepEqual(
      m,
      {
        ...r4,
        poseCandidate,
        referencePosition: m.referencePosition,
        position: m.position,
      },
      poseCandidate + " changed R4 topology or metadata",
    );
    custody(m);
    // The existing section audit only reads head frame and raw mesh data;
    // its parameter carries the R2 stage literal from its original callers.
    type SectionGeometry = Parameters<typeof profiles>[0];
    const sectionShell: Pick<
      SectionGeometry,
      "head" | "index" | "faceOwners" | "faceIds"
    > = m;
    for (const stream of streams) {
      const p: P = m[stream];
      const before: P = r4[stream];
      const label: string = `${poseCandidate} ${stream}`;
      topology(m, p);
      for (const [i, id] of m.vertexIds.entries()) {
        if (movable.has(i)) {
          assert.ok(
            size(sub(xyz(p, i), xyz(before, i))) < 0.25,
            `${label}: excessive travel ${id}`,
          );
        } else {
          for (let k = 3 * i; k < 3 * i + 3; k++)
            if (!Object.is(p[k], before[k]))
              assert.equal(
                p[k],
                before[k],
                `${label}: moved protected vertex ${id}`,
              );
        }
      }
      for (const { tepal, inner, faces } of charts) {
        const { owner, rim, sections, tip } = tepal;
        const local: ReturnType<typeof axes>["local"] = axes(
          m,
          before,
          rim,
        ).local;
        const distal: number[] = sections[Math.floor(sections.length * 0.75)];
        let bladeTravel = 0;
        for (const i of distal)
          bladeTravel += local(xyz(before, i))[0] - local(xyz(p, i))[0];
        const tipTravel: number =
          local(xyz(before, tip))[0] - local(xyz(p, tip))[0];
        assert.ok(
          tipTravel > 0.002 && bladeTravel / distal.length > 0.001,
          `${label}: no inward blade and tip travel for ${owner}`,
        );
        for (const f of faces)
          assert.ok(
            dot(normal(r4, before, f), normal(m, p, f)) > 0,
            `${label}: reversed face ${m.faceIds[f]}`,
          );
        // Across each real owner section: two separate skins, solid between
        // them, air on both sides, and finite thickness at three stations.
        profiles(sectionShell as SectionGeometry, p, 0.6, owner, rim, inner);
      }
    }
  }
  for (const stream of streams) {
    const a: P = variants[0][stream];
    const b: P = variants[1][stream];
    let k = 0;
    while (k < a.length && Math.abs(a[k] - b[k]) <= 0.001) k++;
    assert.ok(
      k < a.length,
      `${stream}: the two trials represent the same shape`,
    );
  }
});
