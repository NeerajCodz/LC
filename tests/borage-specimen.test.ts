import test from "node:test";
import assert from "node:assert/strict";
import {
  Box3,
  Color,
  Euler,
  Matrix4,
  Object3D,
  ShaderLib,
  Vector3,
  type WebGLRenderer,
} from "three";
import { FLOWER_TYPES, type Quality } from "../lib/flowers/types";
import { FLOWERS } from "../lib/flowers/catalog";
import { FLOWER_STRUCTURES } from "../lib/flowers/structures";
import { createOrganicTube } from "../lib/three/organicTube";
import { createSpecimenMaterial } from "../lib/three/specimenMaterials";
import { specimenTissueShader } from "../lib/three/specimenTissue";
import { surfaceBatchGroups, createSurfaceBatch } from "../lib/three/surfaceBatch";
import { organBatchGroups, createOrganBatch } from "../lib/three/organBatch";
import {
  SINGLE_CLUSTER,
  specimenCages,
  specimenClusterPoint,
  specimenGeometry,
  specimenOrganGeometry,
  specimenOrganParts,
} from "../lib/three/specimenModel";
import { PetalDynamics } from "../lib/three/petalDynamics";
import {
  BORAGE_HEAD_CENTER,
  BORAGE_MODEL,
  BORAGE_STALKS,
  borageCalyxLobe,
  borageCorollaLobe,
  borageCymeAxis,
  borageFaucalScale,
  borageStemHairs,
} from "../components/flowers/borage/borageGeometry";
import {
  BORAGE_FOLIAGE_NODES,
  BORAGE_LEAF,
  BORAGE_LEAF_FACE_ROTATION,
  BORAGE_LEAF_TILT,
  BORAGE_PETIOLE,
  borageLeafHairs,
  createBorageLeaf,
} from "../components/flowers/borage/borageLeaf";
import { borageStructure } from "../components/flowers/borage/Borage";
import { verifySpecimen } from "./specimen-checks";

const QUALITIES: Quality[] = ["overview", "low", "medium", "high", "ultra"];

verifySpecimen("borage", BORAGE_MODEL);
verifySpecimen("borage bristly ovate leaf", {
  clusters: [SINGLE_CLUSTER],
  surfaces: [BORAGE_LEAF],
  organs: [],
});

test("borage has a unique typed catalog entry and framing structure", () => {
  assert.ok(FLOWER_TYPES.includes("borage"));
  const entries = FLOWERS.filter((f) => f.type === "borage");
  assert.equal(entries.length, 1);
  assert.equal(entries[0].latin, "Borago officinalis");
  assert.equal(entries[0].family, "Boraginaceae");
  assert.deepEqual(borageStructure.headCenter, BORAGE_HEAD_CENTER);
  assert.equal(borageStructure.simulatedSurfaces, true);
  assert.equal(borageStructure.calyx, false);
  assert.equal(borageStructure.airbornePollen, false);
});

test("borage preserves six cyme clusters with 5-lobed star corollas, 5 white faucal scales, 5 connivent anthers with appendages, style, and 5 calyx lobes", () => {
  assert.equal(BORAGE_MODEL.clusters.length, 7);

  for (let c = 1; c <= 6; c++) {
    const young = c >= 5;
    const surfaces = BORAGE_MODEL.surfaces.filter((s) => s.cluster === c);
    const organs = BORAGE_MODEL.organs.filter((o) => o.cluster === c);

    assert.equal(
      surfaces.filter((s) => s.name === "short fused borage corolla tube").length,
      1,
    );
    assert.equal(
      surfaces.filter((s) => s.name === "pointed borage star corolla lobe").length,
      5,
    );
    assert.equal(
      surfaces.filter((s) => s.name === "white notched borage faucal scale").length,
      5,
    );
    assert.equal(
      surfaces.filter((s) => s.name === "hairy persistent borage calyx lobe").length,
      5,
    );

    assert.equal(
      organs.filter((o) => o.name === "dilated borage stamen filament").length,
      5,
    );
    assert.equal(
      organs.filter((o) => o.name === "borage anther basal appendage").length,
      5,
    );
    assert.equal(
      organs.filter((o) => o.name === "connivent dark borage anther").length,
      5,
    );
    assert.equal(
      organs.filter((o) => o.name === "central borage style and stigma").length,
      1,
    );
    assert.equal(
      organs.filter((o) => o.name === "four-parted superior borage ovary").length,
      1,
    );
    assert.equal(
      organs.filter((o) => o.name === "borage calyx bristle hair").length,
      young ? 3 : 5,
    );

    // Every non-fine anatomical organ survives overview and low organ partitioning.
    for (const quality of ["overview", "low"] as const) {
      const included = specimenOrganParts(BORAGE_MODEL, c, quality, true);
      const fixed = specimenOrganParts(BORAGE_MODEL, c, quality, false);
      try {
        assert.equal(
          included.filter((p) => p.organ.name === "connivent dark borage anther")
            .length,
          5,
        );
        assert.equal(
          included.filter((p) => p.organ.name === "borage anther basal appendage")
            .length,
          5,
        );
        assert.equal(
          included.filter((p) => p.organ.name === "dilated borage stamen filament")
            .length,
          5,
        );
        assert.equal(
          fixed.filter(
            (p) => p.organ.name === "four-parted superior borage ovary",
          ).length,
          1,
        );
      } finally {
        [...included, ...fixed].forEach((p) => p.geometry.dispose());
      }
    }
  }

  // Open star lobes spread and reflex slightly; white faucal scales retain notched apices.
  for (let i = 0; i < 5; i++) {
    const lobe = borageCorollaLobe(i, false);
    const openTip = lobe(0.5, 1, 1);
    const budTip = lobe(0.5, 1, 0);
    assert.ok(Math.hypot(openTip[0], openTip[2]) > 0.35 && openTip[1] < 0.01);
    assert.ok(Math.hypot(budTip[0], budTip[2]) < 0.04 && budTip[1] > 0.28);

    const scale = borageFaucalScale(i, false);
    const shoulder = scale(0.15, 1, 1);
    const notch = scale(0.5, 1, 1);
    assert.ok(
      shoulder[1] - notch[1] > 0.012,
      `faucal scale ${i} retains emarginate notch`,
    );

    const calyx = borageCalyxLobe(i, false);
    const calyxOpen = calyx(0.5, 1, 1);
    assert.ok(
      Math.hypot(calyxOpen[0], calyxOpen[2]) > 0.28 && calyxOpen[1] < -0.05,
    );
  }
});

test("borage scorpioid cyme axis coils cleanly and pedicels arrive collinearly at each flower base with bud containment", () => {
  const axis = BORAGE_STALKS[0];
  assert.deepEqual(axis.points[0], [0, 0, 0]);
  assert.ok(
    axis.points[4][1] > axis.points.at(-1)![1],
    "scorpioid cyme arches up and curls downward toward its coiled tip",
  );
  assert.ok(
    axis.points[5][0] > axis.points.at(-1)![0],
    "scorpioid cyme tip curls inward like a scorpion tail",
  );

  const pedicels = BORAGE_STALKS.filter(
    (s) => s.name === "nodding borage floral pedicel",
  );
  assert.equal(pedicels.length, 6);
  const cymeNodes = [0.14, 0.3, 0.46, 0.63, 0.8, 0.94];

  pedicels.forEach((pedicel, i) => {
    const cluster = BORAGE_MODEL.clusters[i + 1];
    assert.deepEqual(pedicel.points[0], borageCymeAxis(cymeNodes[i]));
    assert.deepEqual(pedicel.points.at(-1), cluster.position);

    const preTip = pedicel.points.at(-2)!;
    const tip = pedicel.points.at(-1)!;
    const incoming = new Vector3(
      tip[0] - preTip[0],
      tip[1] - preTip[1],
      tip[2] - preTip[2],
    ).normalize();
    const clusterAxis = new Vector3(
      ...specimenClusterPoint(cluster, [0, 1, 0]),
    )
      .sub(new Vector3(...tip))
      .normalize();
    assert.ok(
      incoming.distanceTo(clusterAxis) < 0.01,
      `pedicel ${i} arrives aligned with its nodding flower axis`,
    );
  });

  // Closed-bud containment: faucal scales, filaments, appendages, anthers, and style stay inside the closed corolla and calyx bud,
  // while calyx bristle hairs remain rooted on the outer calyx surface pointing outward.
  for (let c = 1; c <= 6; c++) {
    for (const organ of BORAGE_MODEL.organs) {
      if (organ.cluster !== c || !organ.foldedPoints) continue;
      if (organ.name === "borage calyx bristle hair") {
        const root = organ.foldedPoints[0];
        const tip = organ.foldedPoints.at(-1)!;
        assert.ok(
          Math.hypot(tip[0], tip[2]) > Math.hypot(root[0], root[2]),
          "calyx bristle hair points outward on the bud calyx",
        );
        continue;
      }
      for (const p of organ.foldedPoints) {
        assert.ok(
          Math.hypot(p[0], p[2]) < 0.048,
          `${organ.name} stays radially inside bud`,
        );
        assert.ok(
          p[1] > 0.01 && p[1] < 0.25,
          `${organ.name} stays axially inside bud`,
        );
      }
    }
    for (let i = 0; i < 5; i++) {
      const scaleMid = borageFaucalScale(i, c >= 5)(0.5, 1, 0);
      const lobeMid = borageCorollaLobe(i, c >= 5)(0.5, 0.35, 0);
      const calyxMid = borageCalyxLobe(i, c >= 5)(0.5, 0.5, 0);
      assert.ok(
        Math.hypot(scaleMid[0], scaleMid[2]) <
          Math.hypot(lobeMid[0], lobeMid[2]),
        "folded faucal scale sits inside folded corolla bud",
      );
      assert.ok(
        Math.hypot(calyxMid[0], calyxMid[2]) >
          Math.hypot(lobeMid[0], lobeMid[2]),
        "closed calyx wraps outside closed corolla bud",
      );
    }
  }
});

test("borage leaf and stem trichomes scale by quality, stay sealed, and root on actual vertices inside portraitBounds", () => {
  assert.deepEqual(BORAGE_PETIOLE.points.at(-1), BORAGE_LEAF.sample(0.5, 0, 1));

  let prevLeafHairs = 0;
  let prevStemHairs = 0;
  for (const quality of QUALITIES) {
    const leafHairs = borageLeafHairs(quality);
    const stemHairs = borageStemHairs(
      quality,
      borageStructure.stemLength,
      borageStructure.stemRadius,
    );
    assert.deepEqual(leafHairs, borageLeafHairs(quality));
    assert.deepEqual(
      stemHairs,
      borageStemHairs(
        quality,
        borageStructure.stemLength,
        borageStructure.stemRadius,
      ),
    );
    assert.ok(leafHairs.length > prevLeafHairs);
    assert.ok(stemHairs.length > prevStemHairs);
    prevLeafHairs = leafHairs.length;
    prevStemHairs = stemHairs.length;

    const leaf = createBorageLeaf(quality);
    try {
      const openPos = leaf.getAttribute("position");
      const foldedPos = leaf.morphAttributes.position![0];
      const probe = new Vector3();

      for (const hair of leafHairs) {
        for (const [attr, pts] of [
          [openPos, hair.points],
          [foldedPos, hair.foldedPoints!],
        ] as const) {
          const root = new Vector3(...pts[0]);
          let nearest = Infinity;
          for (let i = 0; i < attr.count; i++) {
            nearest = Math.min(
              nearest,
              root.distanceTo(probe.fromBufferAttribute(attr, i)),
            );
          }
          assert.ok(
            nearest < 0.0004,
            `${quality}: leaf trichome must root on a real leaf vertex (${nearest})`,
          );
        }

        const g = specimenOrganGeometry(
          hair,
          quality === "high" || quality === "ultra" ? "low" : "overview",
        );
        try {
          const ix = g.index!.array;
          const edges = new Map<string, number>();
          for (let i = 0; i < ix.length; i += 3) {
            for (let edge = 0; edge < 3; edge++) {
              const a = ix[i + edge];
              const b = ix[i + ((edge + 1) % 3)];
              const key = a < b ? `${a}:${b}` : `${b}:${a}`;
              edges.set(key, (edges.get(key) ?? 0) + 1);
            }
          }
          assert.ok(
            [...edges.values()].every((count) => count === 2),
            "leaf trichomes are sealed solids",
          );
          assert.ok(g.morphAttributes.position?.length === 1);
          assert.ok(g.morphAttributes.normal?.length === 1);
        } finally {
          g.dispose();
        }
      }
    } finally {
      leaf.dispose();
    }
  }

  // Empirical portraitBounds check across full cyme, stem, stem hairs, petioles, blades, and leaf hairs.
  const box = new Box3();
  const dummy = new Object3D();
  const pt = new Vector3();
  const tf = (c: {
    position: [number, number, number];
    rotation: [number, number, number];
    scale: number;
  }) => {
    dummy.position.set(...c.position);
    dummy.rotation.set(...c.rotation);
    dummy.scale.setScalar(c.scale);
    dummy.updateMatrix();
    return dummy.matrix.clone();
  };
  const clusters = BORAGE_MODEL.clusters.map(tf);
  const addGeom = (
    g: ReturnType<typeof specimenGeometry>,
    m: Matrix4,
  ) => {
    const pos = g.getAttribute("position");
    for (let i = 0; i < pos.count; i++) {
      box.expandByPoint(pt.fromBufferAttribute(pos, i).applyMatrix4(m));
    }
    const folded = g.morphAttributes.position?.[0];
    if (folded) {
      for (let i = 0; i < folded.count; i++) {
        box.expandByPoint(pt.fromBufferAttribute(folded, i).applyMatrix4(m));
      }
    }
  };
  for (const s of BORAGE_MODEL.surfaces) {
    const g = specimenGeometry(s, "high");
    addGeom(g, clusters[s.cluster]);
    g.dispose();
  }
  for (const o of BORAGE_MODEL.organs) {
    const g = specimenOrganGeometry(o, "high");
    addGeom(g, clusters[o.cluster]);
    g.dispose();
  }
  const stem = createOrganicTube({
    points: [
      [0, -borageStructure.stemLength, 0],
      [0.025, -borageStructure.stemLength * 0.55, 0],
      [0, 0, 0],
    ],
    radius: borageStructure.stemRadius * 1.2,
    endRadius: borageStructure.stemRadius,
    segments: 80,
    sides: 18,
    grain: 0.05,
  });
  addGeom(stem, new Matrix4());
  stem.dispose();
  for (const h of borageStemHairs(
    "high",
    borageStructure.stemLength,
    borageStructure.stemRadius,
  )) {
    const g = specimenOrganGeometry(h, "high");
    addGeom(g, new Matrix4());
    g.dispose();
  }
  const leafGeom = createBorageLeaf("high");
  const petioleGeom = specimenOrganGeometry(BORAGE_PETIOLE, "high");
  const hairGeoms = borageLeafHairs("high").map((h) =>
    specimenOrganGeometry(h, "low"),
  );
  const flip = new Matrix4().makeRotationFromEuler(
    new Euler(...BORAGE_LEAF_FACE_ROTATION),
  );
  for (const node of BORAGE_FOLIAGE_NODES) {
    dummy.rotation.order = "YXZ";
    dummy.position.set(
      0.025 * Math.sin(node.t * Math.PI),
      -borageStructure.stemLength * (1 - node.t),
      0,
    );
    dummy.rotation.set(BORAGE_LEAF_TILT, node.angle, 0.1);
    dummy.scale.setScalar(node.scale);
    dummy.updateMatrix();
    const m = new Matrix4().multiplyMatrices(dummy.matrix, flip);
    for (const g of [leafGeom, petioleGeom, ...hairGeoms]) {
      addGeom(g, m);
    }
  }
  [leafGeom, petioleGeom, ...hairGeoms].forEach((g) => g.dispose());

  const declared = new Box3(
    new Vector3(...FLOWER_STRUCTURES.borage.portraitBounds!.min),
    new Vector3(...FLOWER_STRUCTURES.borage.portraitBounds!.max),
  );
  assert.ok(
    declared.containsBox(box),
    `portraitBounds excludes borage geometry: actual=${JSON.stringify({ min: box.min.toArray(), max: box.max.toArray() })}`,
  );
});

test("borage stays within the dedicated overview indexed-input and contact-cage budgets", (t) => {
  let overviewInputs = 0;
  for (const batch of surfaceBatchGroups(BORAGE_MODEL)) {
    const g = createSurfaceBatch(batch.entries);
    overviewInputs += g.index!.count;
    g.dispose();
  }
  for (const group of organBatchGroups(BORAGE_MODEL)) {
    const g = createOrganBatch(BORAGE_MODEL, group);
    overviewInputs += g.index!.count;
    g.dispose();
  }
  assert.ok(
    overviewInputs > 0 && overviewInputs <= 13500,
    `borage overview indexed inputs ${overviewInputs} must remain <= 13500`,
  );

  for (const constrained of [false, true]) {
    const { patches } = specimenCages(BORAGE_MODEL, constrained);
    const sim = new PetalDynamics(patches, constrained);
    assert.ok(
      sim.inverseMass.length <= (constrained ? 512 : 2048),
      `${constrained ? "mobile" : "desktop"} nodes ${sim.inverseMass.length}`,
    );
  }
  t.diagnostic(`borage overview dedicated-head indexed inputs: ${overviewInputs}`);
});

test("borage optical material shares specimen-shared-tissue-v6 with cobalt lobes, white faucal scales, and anti-aliased GLSL", () => {
  const petal = createSpecimenMaterial("borage", "petal");
  const scale = createSpecimenMaterial("borage", "petal", undefined, "inner");
  const reference = createSpecimenMaterial("gloriosa", "petal");
  try {
    assert.equal(petal.customProgramCacheKey(), "specimen-shared-tissue-v6");
    assert.equal(scale.customProgramCacheKey(), "specimen-shared-tissue-v6");
    assert.equal(
      petal.customProgramCacheKey(),
      reference.customProgramCacheKey(),
    );

    const compile = (material: ReturnType<typeof createSpecimenMaterial>) => {
      const shader = {
        uniforms: {},
        vertexShader: ShaderLib.physical.vertexShader,
        fragmentShader: ShaderLib.physical.fragmentShader,
      } as unknown as Parameters<typeof material.onBeforeCompile>[0];
      material.onBeforeCompile(shader, {} as WebGLRenderer);
      return shader;
    };

    const petalShader = compile(petal);
    const scaleShader = compile(scale);
    const petalBody = petalShader.uniforms.uPigmentBody?.value as Color;
    const scaleBody = scaleShader.uniforms.uPigmentBody?.value as Color;
    assert.ok(
      petalBody.b > petalBody.r * 2,
      "borage corolla keeps vivid cobalt-blue pigment",
    );
    assert.ok(
      scaleBody.r > 0.8 && scaleBody.g > 0.8 && scaleBody.b > 0.8,
      "faucal scales preserve bright ivory-white throat pigment",
    );
    const relief = petalShader.uniforms.uSpecimenRelief?.value as Vector3;
    assert.ok(relief instanceof Vector3 && relief.x > 0 && relief.z >= 3);
    assert.match(petalShader.fragmentShader, /fwidth\(borPhase\)/);

    const source = specimenTissueShader("borage");
    assert.doesNotMatch(source, /pow\(-/);
    assert.match(source, /pow\(max\(0\.,\.5\+\.5\*cos\(borPhase\)\)/);
  } finally {
    petal.dispose();
    scale.dispose();
    reference.dispose();
  }
});
