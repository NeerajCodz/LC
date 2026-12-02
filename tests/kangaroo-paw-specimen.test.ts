import test from "node:test";
import assert from "node:assert/strict";
import {
  Box3,
  Color,
  Euler,
  Matrix4,
  Object3D,
  Quaternion,
  ShaderLib,
  Vector3,
  type WebGLRenderer,
} from "three";
import { FLOWER_TYPES } from "../lib/flowers/types";
import { FLOWERS } from "../lib/flowers/catalog";
import { FLOWER_STRUCTURES } from "../lib/flowers/structures";
import { createSpecimenMaterial } from "../lib/three/specimenMaterials";
import { specimenTissueShader } from "../lib/three/specimenTissue";
import {
  SINGLE_CLUSTER,
  applySpecimenPins,
  specimenCages,
  specimenGeometry,
  specimenOrganGeometry,
} from "../lib/three/specimenModel";
import { PetalDynamics } from "../lib/three/petalDynamics";
import { petalOpenness } from "../lib/three/easing";
import { createSurfaceBatch, surfaceBatchGroups } from "../lib/three/surfaceBatch";
import { createOrganBatch, organBatchGroups } from "../lib/three/organBatch";
import {
  KANGAROO_PAW_BRANCHES,
  KANGAROO_PAW_BRACTS,
  KANGAROO_PAW_HEAD_CENTER,
  KANGAROO_PAW_MODEL,
  KANGAROO_PAW_PEDICELS,
  kangarooPawPerianth,
  perianthSpine,
} from "../components/flowers/kangaroo-paw/kangarooPawGeometry";
import {
  KANGAROO_PAW_LEAF,
  KANGAROO_PAW_LEAF_POSES,
  KANGAROO_PAW_LEAF_TILT,
  createKangarooPawLeaf,
} from "../components/flowers/kangaroo-paw/kangarooPawLeaf";
import { kangarooPawStructure } from "../components/flowers/kangaroo-paw/KangarooPaw";
import { verifySpecimen } from "./specimen-checks";

verifySpecimen("kangaroo-paw", KANGAROO_PAW_MODEL);
verifySpecimen("kangaroo-paw equitant strap leaf", {
  clusters: [SINGLE_CLUSTER],
  surfaces: [KANGAROO_PAW_LEAF],
  organs: [],
});

test("kangaroo-paw has a unique typed catalog entry and authored structure", () => {
  assert.ok(FLOWER_TYPES.includes("kangaroo-paw"));
  const entries = FLOWERS.filter((f) => f.type === "kangaroo-paw");
  assert.equal(entries.length, 1);
  assert.equal(entries[0].name, "Red Kangaroo Paw");
  assert.equal(entries[0].latin, "Anigozanthos manglesii");
  assert.equal(entries[0].family, "Haemodoraceae");
  assert.deepEqual(kangarooPawStructure.headCenter, KANGAROO_PAW_HEAD_CENTER);
  assert.equal(kangarooPawStructure.simulatedSurfaces, true);
});

test("kangaroo-paw preserves branched stalks, 7 split 6-lobed perianths, 42 stamens, 7 styles and ovaries", () => {
  assert.equal(KANGAROO_PAW_MODEL.clusters.length, 8);
  assert.equal(KANGAROO_PAW_BRANCHES.length, 3);
  assert.equal(KANGAROO_PAW_PEDICELS.length, 7);
  assert.equal(KANGAROO_PAW_BRACTS.length, 7);
  assert.equal(KANGAROO_PAW_MODEL.surfaces.length, 7);
  for (const s of KANGAROO_PAW_MODEL.surfaces) {
    assert.equal(s.periodic, false);
    assert.equal(s.flexible, true);
  }
  assert.equal(
    KANGAROO_PAW_MODEL.organs.filter(
      (o) => o.name === "crimson inferior kangaroo paw ovary",
    ).length,
    7,
  );
  assert.equal(
    KANGAROO_PAW_MODEL.organs.filter(
      (o) => o.name === "exserted kangaroo paw filament",
    ).length,
    42,
  );
  assert.equal(
    KANGAROO_PAW_MODEL.organs.filter(
      (o) => o.name === "basifixed yellow kangaroo paw anther",
    ).length,
    42,
  );
  assert.equal(
    KANGAROO_PAW_MODEL.organs.filter(
      (o) => o.name === "long exserted kangaroo paw style",
    ).length,
    7,
  );

  // Mature perianth splits ventrally and flares six distinct reflexed tepal claws.
  const openGap = Math.hypot(
    ...kangarooPawPerianth(0, 0.85, 1).map(
      (v, k) => v - kangarooPawPerianth(1, 0.85, 1)[k],
    ),
  );
  const budGap = Math.hypot(
    ...kangarooPawPerianth(0, 0.85, 0).map(
      (v, k) => v - kangarooPawPerianth(1, 0.85, 0)[k],
    ),
  );
  assert.ok(openGap > 0.08, `open ventral split ${openGap}`);
  assert.ok(budGap < 0.025, `closed bud seam ${budGap}`);

  const lobeExtents = Array.from({ length: 6 }, (_, k) =>
    kangarooPawPerianth((k + 0.5) / 6, 1, 1),
  );
  const sinusExtents = Array.from({ length: 5 }, (_, k) =>
    kangarooPawPerianth((k + 1) / 6, 1, 1),
  );
  for (const peak of lobeExtents) {
    const spineMid = perianthSpine(0.75, 1);
    const peakDist = Math.hypot(
      peak[0],
      peak[1] - spineMid.y,
      peak[2] - spineMid.z,
    );
    for (const cleft of sinusExtents) {
      const cleftDist = Math.hypot(
        cleft[0],
        cleft[1] - spineMid.y,
        cleft[2] - spineMid.z,
      );
      assert.ok(
        peakDist > cleftDist + 0.04,
        "reflexed claw lobes extend beyond inter-tepal sinuses",
      );
    }
  }

  // Verify exterior side (tissueSide > 0) sits outside the inner lining on the mid-tube.
  const perianthGeom = specimenGeometry(KANGAROO_PAW_MODEL.surfaces[0], "low");
  try {
    const pos = perianthGeom.getAttribute("position");
    const norm = perianthGeom.getAttribute("normal");
    const uv = perianthGeom.getAttribute("uv");
    const side = perianthGeom.getAttribute("tissueSide");
    const midSpine = perianthSpine(0.5, 1);
    let checked = 0;
    for (let i = 0; i < pos.count; i++) {
      if (Math.abs(uv.getY(i) - 0.5) < 0.04 && Math.abs(uv.getX(i) - 0.5) < 0.1) {
        const radial = new Vector3(
          pos.getX(i),
          pos.getY(i) - midSpine.y,
          pos.getZ(i) - midSpine.z,
        ).normalize();
        const normalVec = new Vector3(norm.getX(i), norm.getY(i), norm.getZ(i));
        if (side.getX(i) > 0) assert.ok(radial.dot(normalVec) > 0.7);
        else assert.ok(radial.dot(normalVec) < -0.7);
        checked++;
      }
    }
    assert.ok(checked >= 2);
  } finally {
    perianthGeom.dispose();
  }
});

test("kangaroo-paw pedicels insert collinearly and enclosed bud organs stay inside the bud", () => {
  KANGAROO_PAW_PEDICELS.forEach((pedicel, i) => {
    const cluster = KANGAROO_PAW_MODEL.clusters[i + 1];
    assert.deepEqual(pedicel.points.at(-1), cluster.position);
    const preTip = new Vector3(...pedicel.points.at(-2)!);
    const tip = new Vector3(...pedicel.points.at(-1)!);
    const incoming = tip.clone().sub(preTip).normalize();
    const axis = new Vector3(0, 1, 0).applyEuler(new Euler(...cluster.rotation));
    assert.ok(
      incoming.dot(axis) > 0.99999,
      `pedicel ${i + 1} arrives collinear with flower axis`,
    );
    const root = new Vector3(...pedicel.points[0]);
    const mid = new Vector3(...pedicel.points[1]).sub(root);
    const chord = tip.clone().sub(root);
    assert.ok(mid.cross(chord).length() > 0.0005, "pedicel curves naturally");
  });

  for (const organ of KANGAROO_PAW_MODEL.organs) {
    if (organ.cluster === 0 || !organ.foldedPoints) continue;
    for (const p of organ.foldedPoints) {
      const along = Math.max(0.1, Math.min(0.9, p[1] / 0.72));
      const spine = perianthSpine(along, 0);
      const radial = Math.hypot(p[0], p[2] - spine.z);
      assert.ok(
        radial < 0.032,
        `${organ.name} folded radial ${radial} stays inside closed bud`,
      );
      assert.ok(
        p[1] > 0.08 && p[1] < 0.68,
        `${organ.name} axial y=${p[1]} stays inside closed bud`,
      );
    }
  }

  // Developing terminal buds (clusters 4 and 7) keep compact closed posture even at bloom=1.
  for (const budCluster of [4, 7]) {
    const budSurface = KANGAROO_PAW_MODEL.surfaces.find(
      (s) => s.cluster === budCluster,
    )!;
    const tipGap = Math.hypot(
      ...budSurface
        .sample(0, 0.9, 1)
        .map((v, k) => v - budSurface.sample(1, 0.9, 1)[k]),
    );
    assert.ok(tipGap < 0.03, `terminal bud cluster ${budCluster} stays closed`);
  }
});

test("kangaroo-paw basal equitant leaf fan aligns in two opposing ranks and fits portraitBounds", () => {
  assert.equal(KANGAROO_PAW_LEAF_POSES.length, 8);
  for (let i = 0; i < KANGAROO_PAW_LEAF_POSES.length; i++) {
    const pose = KANGAROO_PAW_LEAF_POSES[i];
    const side = i % 2 === 0 ? 1 : -1;
    assert.equal(Math.sign(pose.position[0]), side);
    assert.ok(Math.abs(Math.abs(pose.rotation[1]) - Math.PI / 2) < 0.12);
    assert.ok(pose.rotation[0] > 0.08 && pose.rotation[0] < 0.65);
  }
  const leafSample = createKangarooPawLeaf("high");
  assert.ok(leafSample.morphAttributes.position?.length === 1);
  assert.ok(leafSample.morphAttributes.normal?.length === 1);
  leafSample.dispose();

  const box = new Box3();
  const dummy = new Object3D();
  const tf = (p: {
    position: [number, number, number];
    rotation: [number, number, number];
    scale: number;
  }) => {
    dummy.position.set(...p.position);
    dummy.rotation.set(...p.rotation);
    dummy.scale.setScalar(p.scale);
    dummy.updateMatrix();
    return dummy.matrix.clone();
  };
  const clusters = KANGAROO_PAW_MODEL.clusters.map((c) => tf(c));
  for (const s of KANGAROO_PAW_MODEL.surfaces) {
    const g = specimenGeometry(s, "high");
    g.computeBoundingBox();
    box.union(g.boundingBox!.clone().applyMatrix4(clusters[s.cluster]));
    const f = g.morphAttributes.position![0];
    for (let i = 0; i < f.count; i++) {
      box.expandByPoint(
        new Vector3(f.getX(i), f.getY(i), f.getZ(i)).applyMatrix4(
          clusters[s.cluster],
        ),
      );
    }
    g.dispose();
  }
  for (const o of KANGAROO_PAW_MODEL.organs) {
    const g = specimenOrganGeometry(o, "high");
    g.computeBoundingBox();
    box.union(g.boundingBox!.clone().applyMatrix4(clusters[o.cluster]));
    g.dispose();
  }
  const leafGeom = createKangarooPawLeaf("high");
  const leafPos = leafGeom.getAttribute("position");
  const leafFold = leafGeom.morphAttributes.position![0];
  const nodeT = 0.012;
  const stemNode = new Matrix4().compose(
    new Vector3(
      0,
      -kangarooPawStructure.stemLength + kangarooPawStructure.stemLength * nodeT,
      0,
    ),
    new Quaternion().setFromEuler(new Euler(KANGAROO_PAW_LEAF_TILT, 0, 0.1, "YXZ")),
    new Vector3(1, 1, 1),
  );
  const fanGroup = new Matrix4().makeRotationFromEuler(
    new Euler(0, 0.24, -0.1),
  );
  const baseMatrix = new Matrix4().multiplyMatrices(stemNode, fanGroup);
  for (const pose of KANGAROO_PAW_LEAF_POSES) {
    const poseMatrix = new Matrix4().multiplyMatrices(baseMatrix, tf(pose));
    for (const attr of [leafPos, leafFold]) {
      for (let i = 0; i < attr.count; i++) {
        box.expandByPoint(
          new Vector3(attr.getX(i), attr.getY(i), attr.getZ(i)).applyMatrix4(
            poseMatrix,
          ),
        );
      }
    }
  }
  leafGeom.dispose();
  box.expandByPoint(new Vector3(0, -kangarooPawStructure.stemLength, 0));

  const declared = new Box3(
    new Vector3(...FLOWER_STRUCTURES["kangaroo-paw"].portraitBounds!.min),
    new Vector3(...FLOWER_STRUCTURES["kangaroo-paw"].portraitBounds!.max),
  );
  assert.ok(
    declared.containsBox(box),
    `portraitBounds excludes plant geometry: actual=${JSON.stringify({ min: box.min.toArray(), max: box.max.toArray() })}`,
  );
});

test("kangaroo-paw tissue shader shares specimen-shared-tissue-v6 with velvety crimson-to-emerald gradient and overview budgets", (t) => {
  const material = createSpecimenMaterial("kangaroo-paw", "tube");
  const budMaterial = createSpecimenMaterial(
    "kangaroo-paw",
    "tube",
    undefined,
    "guide",
  );
  const reference = createSpecimenMaterial("gloriosa", "petal");
  try {
    assert.equal(
      material.customProgramCacheKey(),
      "specimen-shared-tissue-v6",
    );
    assert.equal(
      budMaterial.customProgramCacheKey(),
      "specimen-shared-tissue-v6",
    );
    assert.equal(
      material.customProgramCacheKey(),
      reference.customProgramCacheKey(),
    );
    const shader = {
      uniforms: {},
      vertexShader: ShaderLib.physical.vertexShader,
      fragmentShader: ShaderLib.physical.fragmentShader,
    } as unknown as Parameters<typeof material.onBeforeCompile>[0];
    material.onBeforeCompile(shader, {} as WebGLRenderer);
    const budShader = {
      uniforms: {},
      vertexShader: ShaderLib.physical.vertexShader,
      fragmentShader: ShaderLib.physical.fragmentShader,
    } as unknown as Parameters<typeof budMaterial.onBeforeCompile>[0];
    budMaterial.onBeforeCompile(budShader, {} as WebGLRenderer);
    assert.equal(shader.fragmentShader, budShader.fragmentShader);
    assert.equal(shader.uniforms.uSpecimenRegion.value, 0);
    assert.equal(budShader.uniforms.uSpecimenRegion.value, 2);
    const root = shader.uniforms.uPigmentRoot?.value as Color;
    const body = shader.uniforms.uPigmentBody?.value as Color;
    assert.ok(root.r > root.g * 2, "crimson ovary base pigment");
    assert.ok(body.g > body.r * 1.5, "emerald green perianth body pigment");
    const relief = shader.uniforms.uSpecimenRelief?.value as Vector3;
    assert.ok(relief instanceof Vector3 && relief.x > 0 && relief.z === 6);
    assert.match(shader.fragmentShader, /fwidth\(kpRibPhase\)/);
    assert.match(shader.fragmentShader, /fwidth\(kpHairUv\.x\)/);
    for (const rawSource of [
      specimenTissueShader("kangaroo-paw"),
      specimenTissueShader("kangaroo-paw", "guide"),
    ]) {
      for (const match of rawSource.matchAll(/pow\(([^,]+),/g)) {
        assert.match(
          match[1],
          /max\(0\./,
          `pow base must be guarded non-negative: ${match[1]}`,
        );
      }
    }
  } finally {
    material.dispose();
    budMaterial.dispose();
    reference.dispose();
  }

  let overviewInputs = 0;
  for (const group of surfaceBatchGroups(KANGAROO_PAW_MODEL)) {
    const g = createSurfaceBatch(group.entries);
    overviewInputs += g.index!.count;
    g.dispose();
  }
  for (const group of organBatchGroups(KANGAROO_PAW_MODEL)) {
    const g = createOrganBatch(KANGAROO_PAW_MODEL, group);
    overviewInputs += g.index!.count;
    g.dispose();
  }
  assert.ok(
    overviewInputs <= 13500,
    `overview indexed inputs ${overviewInputs} must stay <= 13500`,
  );
  const desktop = specimenCages(KANGAROO_PAW_MODEL, false).patches.reduce(
    (sum, p) => sum + (p.periodic ? p.columns : p.columns + 1) * (p.rows + 1),
    0,
  );
  const mobile = specimenCages(KANGAROO_PAW_MODEL, true).patches.reduce(
    (sum, p) => sum + (p.periodic ? p.columns : p.columns + 1) * (p.rows + 1),
    0,
  );
  assert.ok(desktop <= 2048, `desktop cage nodes ${desktop} <= 2048`);
  assert.ok(mobile <= 512, `mobile cage nodes ${mobile} <= 512`);
  t.diagnostic(
    `kangaroo-paw overview=${overviewInputs} indexed inputs, cages=${desktop} desktop / ${mobile} mobile`,
  );
});

test("kangaroo-paw cages stay pinned, finite and bounded through wind, pulse and reverse bloom", () => {
  for (const constrained of [false, true]) {
    const { indices, patches } = specimenCages(KANGAROO_PAW_MODEL, constrained);
    const sim = new PetalDynamics(patches, constrained);
    applySpecimenPins(sim, KANGAROO_PAW_MODEL, indices);
    const matrices = KANGAROO_PAW_MODEL.clusters.map((c) => {
      const obj = new Object3D();
      obj.position.set(...c.position);
      obj.rotation.set(...c.rotation);
      obj.scale.setScalar(c.scale);
      obj.updateMatrix();
      return obj.matrix.clone();
    });
    const setBloom = (b: number) =>
      indices.forEach((idx, patch) => {
        const s = KANGAROO_PAW_MODEL.surfaces[idx];
        sim.setRest(
          patch,
          petalOpenness(b, s.delay ?? 0, idx * 0.31),
          matrices[s.cluster].elements,
        );
      });
    setBloom(1);
    sim.reset();
    for (const [b, wind, pulse] of [
      [1, 1.8, 0.5],
      [0.5, 0.8, 0],
      [0, 0.4, 0],
      [1, 0, 0],
    ] as const) {
      setBloom(b);
      for (let f = 0; f < 10; f++) {
        sim.step(1 / 60, {
          wind,
          pulse,
          time: f / 60,
          x: 0.1,
          y: 0.4,
          z: 0.3,
          proximity: 0.6,
        });
      }
      for (let node = 0; node < sim.inverseMass.length; node++) {
        const k = node * 3;
        assert.ok(
          Number.isFinite(sim.positions[k]) &&
            Math.hypot(
              sim.positions[k] - sim.rest[k],
              sim.positions[k + 1] - sim.rest[k + 1],
              sim.positions[k + 2] - sim.rest[k + 2],
            ) < 0.325,
        );
        if (!sim.inverseMass[node]) {
          assert.equal(sim.positions[k], sim.rest[k]);
          assert.equal(sim.positions[k + 1], sim.rest[k + 1]);
          assert.equal(sim.positions[k + 2], sim.rest[k + 2]);
        }
      }
    }
  }
});
