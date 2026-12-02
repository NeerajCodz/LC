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
import { FLOWER_TYPES } from "../lib/flowers/types";
import { FLOWERS } from "../lib/flowers/catalog";
import { FLOWER_STRUCTURES } from "../lib/flowers/structures";
import { createSpecimenMaterial } from "../lib/three/specimenMaterials";
import { specimenTissueShader } from "../lib/three/specimenTissue";
import {
  SINGLE_CLUSTER,
  specimenCages,
  specimenClusterPoint,
  specimenGeometry,
  specimenOrganGeometry,
} from "../lib/three/specimenModel";
import {
  createSurfaceBatch,
  surfaceBatchGroups,
} from "../lib/three/surfaceBatch";
import { createOrganBatch, organBatchGroups } from "../lib/three/organBatch";
import { joinOrgans } from "../lib/three/floralOrgans";
import { createOrganicTube } from "../lib/three/organicTube";
import {
  JADE_VINE_FLOWER_POSITIONS,
  JADE_VINE_HEAD_CENTER,
  JADE_VINE_MODEL,
  JADE_VINE_STEM_LENGTH,
  JADE_VINE_SUPPORT_HEIGHT,
  jadeVineBanner,
  jadeVineKeel,
  jadeVineKeelSpine,
  jadeVineWing,
} from "../components/flowers/jade-vine/jadeVineGeometry";
import {
  JADE_VINE_FOLIAGE_NODES,
  JADE_VINE_LATERAL_PETIOLULES,
  JADE_VINE_LEAFLET,
  JADE_VINE_LEAF_POSES,
  JADE_VINE_LEAF_TILT,
  JADE_VINE_PETIOLE,
  JADE_VINE_SHOOT_POINTS,
  JADE_VINE_TERMINAL_PETIOLULE,
  createJadeVineLeaflet,
} from "../components/flowers/jade-vine/jadeVineLeaf";
import { jadeVineStructure } from "../components/flowers/jade-vine/JadeVine";
import { verifySpecimen } from "./specimen-checks";

verifySpecimen("jade-vine", JADE_VINE_MODEL);
verifySpecimen("jade-vine trifoliate leaflet", {
  clusters: [SINGLE_CLUSTER],
  surfaces: [JADE_VINE_LEAFLET],
  organs: [],
});

test("jade-vine has a unique typed catalog entry and support-anchored structure", () => {
  assert.ok(FLOWER_TYPES.includes("jade-vine"));
  const entries = FLOWERS.filter((f) => f.type === "jade-vine");
  assert.equal(entries.length, 1);
  assert.equal(entries[0].latin, "Strongylodon macrobotrys");
  assert.equal(entries[0].family, "Fabaceae");
  assert.equal(jadeVineStructure.supportHeight, JADE_VINE_SUPPORT_HEIGHT);
  assert.ok((jadeVineStructure.supportHeight ?? 0) > 0.5);
  assert.deepEqual(jadeVineStructure.headCenter, JADE_VINE_HEAD_CENTER);
});

test("jade-vine retains twelve raceme clusters with reflexed banners, short wings, curved beak keels, round-toothed calyces and ten diadelphous stamens", () => {
  assert.equal(JADE_VINE_MODEL.clusters.length, 13);

  for (let cluster = 1; cluster <= 12; cluster++) {
    const young = cluster > 9;
    const surfaces = JADE_VINE_MODEL.surfaces.filter(
      (s) => s.cluster === cluster,
    );
    assert.equal(surfaces.filter((s) => s.role === "banner").length, 1);
    assert.equal(surfaces.filter((s) => s.role === "wing").length, 2);
    assert.equal(surfaces.filter((s) => s.role === "keel").length, 2);
    assert.equal(surfaces.filter((s) => s.role === "calyx").length, 1);
    assert.equal(
      surfaces.filter((s) => s.flexible).length,
      young ? 0 : 5,
    );

    const stamens = JADE_VINE_MODEL.organs.filter(
      (o) =>
        o.cluster === cluster &&
        /^(united stamen|free tenth stamen)$/.test(o.name),
    );
    assert.equal(stamens.length, 10);
    assert.equal(
      stamens.filter((o) => o.name === "free tenth stamen").length,
      1,
    );
    assert.equal(
      JADE_VINE_MODEL.organs.filter(
        (o) => o.cluster === cluster && o.name === "included curved style",
      ).length,
      1,
    );
  }

  // Verify signature papilionoid proportions of Strongylodon macrobotrys.
  const bannerTip = jadeVineBanner(0.5, 1, 1);
  assert.ok(bannerTip[1] > 0.3 && bannerTip[2] < 0.08, "banner reflexes up and back");
  const wingTip = jadeVineWing(1)(0.5, 1, 1);
  const keelBelly = jadeVineKeel(1)(0, 0.35, 1);
  const keelBeak = jadeVineKeel(1)(0.5, 1, 1);
  assert.ok(keelBelly[1] < -0.15, "keel sweeps downward into a deep curved belly");
  assert.ok(keelBeak[1] > 0.25 && keelBeak[2] > 0.72, "keel curves upward into a long hooked beak");
  assert.ok(wingTip[2] < keelBeak[2] * 0.58, "lateral wings remain conspicuously shorter than keel");
});

test("jade-vine stays within contact cage budgets and the 13,500 overview indexed-input ceiling", (t) => {
  const desktop = specimenCages(JADE_VINE_MODEL, false).patches.reduce(
    (sum, p) => sum + p.open.length / 3,
    0,
  );
  const mobile = specimenCages(JADE_VINE_MODEL, true).patches.reduce(
    (sum, p) => sum + p.open.length / 3,
    0,
  );
  assert.ok(desktop <= 2048, `desktop cage nodes ${desktop} <= 2048`);
  assert.ok(mobile <= 512, `mobile cage nodes ${mobile} <= 512`);

  let overviewInputs = 0;
  for (const batch of surfaceBatchGroups(JADE_VINE_MODEL)) {
    const g = createSurfaceBatch(batch.entries);
    overviewInputs += g.index!.count;
    g.dispose();
  }
  for (const group of organBatchGroups(JADE_VINE_MODEL)) {
    const g = createOrganBatch(JADE_VINE_MODEL, group);
    overviewInputs += g.index!.count;
    g.dispose();
  }
  t.diagnostic(
    `jade-vine overviewInputs=${overviewInputs}, desktopCages=${desktop}, mobileCages=${mobile}`,
  );
  assert.ok(
    overviewInputs <= 13500,
    `overview dedicated-head indexed inputs ${overviewInputs} <= 13500`,
  );
});

test("jade-vine pedicels stay attached to flower insertions during wind and contact, and bud organs stay inside buds", () => {
  const pedicels = JADE_VINE_MODEL.organs.filter(
    (o) => o.name === "raceme flower pedicel",
  );
  assert.equal(pedicels.length, 12);
  pedicels.forEach((pedicel, i) => {
    const end = specimenClusterPoint(
      JADE_VINE_MODEL.clusters[0],
      pedicel.points.at(-1)!,
    );
    end.forEach((value, axis) =>
      assert.ok(Math.abs(value - JADE_VINE_FLOWER_POSITIONS[i][axis]) < 1e-10),
    );
  });

  const rachis = JADE_VINE_MODEL.organs.find(
    (o) => o.name === "pendant jade-vine raceme rachis",
  )!;
  assert.ok(
    specimenClusterPoint(JADE_VINE_MODEL.clusters[0], rachis.points.at(-1)!)[1] <
      -1.65,
  );

  for (const time of [0.3, 1.7, 4.1]) {
    for (const wind of [0, 1]) {
      for (const contact of [0, 0.45]) {
        const frameCluster = (index: number) => {
          const c = JADE_VINE_MODEL.clusters[index];
          return {
            ...c,
            rotation: [
              c.rotation[0] +
                Math.sin(time * 1.3 + index * 0.9) * c.nod * 0.4 * wind,
              c.rotation[1],
              c.rotation[2] +
                Math.sin(time * 1.6 + index * 1.7) * c.nod * wind +
                contact * c.nod,
            ] as [number, number, number],
          };
        };
        pedicels.forEach((pedicel, i) => {
          const endpoint = new Vector3(
            ...specimenClusterPoint(frameCluster(0), pedicel.points.at(-1)!),
          );
          const insertion = new Vector3(
            ...specimenClusterPoint(frameCluster(i + 1), [0, 0, 0]),
          );
          assert.ok(
            endpoint.distanceTo(insertion) < 1e-10,
            `flower ${i + 1} detached under wind ${wind} / contact ${contact}`,
          );
        });
      }
    }
  }

  // Check closed-bud containment across all clusters: folded stamens and styles sit inside the bud keel envelope.
  const budTipZ = jadeVineKeelSpine(1, 0).z;
  for (const organ of JADE_VINE_MODEL.organs) {
    if (organ.cluster < 1 || !organ.foldedPoints) continue;
    for (const p of organ.foldedPoints) {
      assert.ok(
        Math.abs(p[0]) < 0.045,
        `${organ.name} stays laterally inside closed bud`,
      );
      assert.ok(
        p[2] > 0.03 && p[2] < budTipZ - 0.03,
        `${organ.name} stays axially inside closed bud (${p[2]} < ${budTipZ})`,
      );
      assert.ok(
        p[1] > -0.09 && p[1] < 0.06,
        `${organ.name} stays vertically inside closed bud`,
      );
    }
  }
});

test("jade-vine supported woody shoot, trifoliate leaf transforms and empirical portrait bounds hold", (t) => {
  assert.deepEqual(JADE_VINE_SHOOT_POINTS[0], [0, -JADE_VINE_STEM_LENGTH, 0]);
  assert.ok(
    JADE_VINE_SHOOT_POINTS.at(-1)!.every((value) => Math.abs(value) < 1e-10),
  );
  const a = JADE_VINE_SHOOT_POINTS[12];
  const b = JADE_VINE_SHOOT_POINTS[13];
  assert.ok(b[1] > a[1]);
  assert.ok(
    (a[0] + 0.12) * (b[2] - 0.015) - (a[2] - 0.015) * (b[0] + 0.12) < 0,
    "woody climbing shoot winds counter-clockwise around support",
  );

  // Trifoliate leaf: 2 symmetric lateral leaflets and 1 terminal leaflet seated at petiolule tips.
  assert.equal(JADE_VINE_LEAF_POSES.length, 3);
  assert.equal(JADE_VINE_LATERAL_PETIOLULES.length, 2);
  assert.deepEqual(
    JADE_VINE_LEAF_POSES[0].position,
    JADE_VINE_LATERAL_PETIOLULES[0].points.at(-1),
  );
  assert.deepEqual(
    JADE_VINE_LEAF_POSES[1].position,
    JADE_VINE_LATERAL_PETIOLULES[1].points.at(-1),
  );
  assert.deepEqual(
    JADE_VINE_LEAF_POSES[2].position,
    JADE_VINE_TERMINAL_PETIOLULE.points.at(-1),
  );
  assert.ok(
    JADE_VINE_LEAF_POSES[0].rotation[2] * JADE_VINE_LEAF_POSES[1].rotation[2] < 0,
    "lateral leaflets spread oppositely",
  );
  assert.ok(
    JADE_VINE_LEAF_POSES[2].position[1] > JADE_VINE_LEAF_POSES[0].position[1],
    "terminal leaflet extends beyond lateral leaflets",
  );

  // Verify upper adaxial leaflet side faces upward across all three trifoliate leaflets after shoot pitch.
  const leafGeom = createJadeVineLeaflet("high");
  const side = leafGeom.getAttribute("tissueSide");
  const normal = leafGeom.getAttribute("normal");
  const position = leafGeom.getAttribute("position");
  const half = position.count / 2;
  const sampleVertex = 180;
  const upper = side.getX(sampleVertex) > 0 ? sampleVertex : sampleVertex + half;
  const lower = upper < half ? upper + half : upper - half;
  for (const node of JADE_VINE_FOLIAGE_NODES) {
    const shoot = new Euler(JADE_VINE_LEAF_TILT, node.angle, 0.1, "YXZ");
    for (const pose of JADE_VINE_LEAF_POSES) {
      const blade = new Euler(...pose.rotation);
      const n = new Vector3()
        .fromBufferAttribute(normal, upper)
        .applyEuler(blade)
        .applyEuler(shoot);
      const p = new Vector3()
        .fromBufferAttribute(position, upper)
        .applyEuler(blade)
        .applyEuler(shoot);
      const below = new Vector3()
        .fromBufferAttribute(position, lower)
        .applyEuler(blade)
        .applyEuler(shoot);
      assert.ok(n.y > 0.5, `upper leaflet normal faces upward (${n.y})`);
      assert.ok(p.y > below.y, "upper adaxial face sits above underside");
    }
  }

  // Empirical portraitBounds across open/bud surfaces, organs, woody shoot, support stake and trifoliate foliage.
  const box = new Box3();
  const dummy = new Object3D();
  const poseDummy = new Object3D();
  const tf = (p: {
    position: [number, number, number];
    rotation: [number, number, number];
    scale: number;
  }) => {
    poseDummy.position.set(...p.position);
    poseDummy.rotation.set(...p.rotation);
    poseDummy.scale.setScalar(p.scale);
    poseDummy.updateMatrix();
    return poseDummy.matrix.clone();
  };
  const clusters = JADE_VINE_MODEL.clusters.map((c) => tf(c));
  for (const s of JADE_VINE_MODEL.surfaces) {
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
  for (const o of JADE_VINE_MODEL.organs) {
    const g = specimenOrganGeometry(o, "high");
    g.computeBoundingBox();
    box.union(g.boundingBox!.clone().applyMatrix4(clusters[o.cluster]));
    g.dispose();
  }
  const stalksGeom = joinOrgans(
    [
      JADE_VINE_PETIOLE,
      JADE_VINE_TERMINAL_PETIOLULE,
      ...JADE_VINE_LATERAL_PETIOLULES,
    ].map((organ) =>
      createOrganicTube({
        points: organ.points,
        radius: organ.radius,
        endRadius: organ.endRadius,
        color: organ.color,
        segments: 20,
        sides: 10,
      }),
    ),
  );
  const shootGeom = createOrganicTube({
    points: JADE_VINE_SHOOT_POINTS,
    radius: 0.032,
    endRadius: 0.018,
    segments: 80,
    sides: 18,
  });
  const shootPos = shootGeom.getAttribute("position");
  for (let i = 0; i < shootPos.count; i++) {
    box.expandByPoint(
      new Vector3(shootPos.getX(i), shootPos.getY(i), shootPos.getZ(i)),
    );
  }
  shootGeom.dispose();
  for (const node of JADE_VINE_FOLIAGE_NODES) {
    dummy.rotation.order = "YXZ";
    dummy.position.set(
      0.025 * Math.sin(node.t * Math.PI) + (node.offset?.[0] ?? 0),
      -JADE_VINE_STEM_LENGTH + JADE_VINE_STEM_LENGTH * node.t,
      node.offset?.[2] ?? 0,
    );
    dummy.rotation.set(JADE_VINE_LEAF_TILT, node.angle, 0.1);
    dummy.scale.setScalar(node.scale);
    dummy.updateMatrix();
    const nodeMatrix = dummy.matrix.clone();
    const stalkPos = stalksGeom.getAttribute("position");
    for (let i = 0; i < stalkPos.count; i++) {
      box.expandByPoint(
        new Vector3(
          stalkPos.getX(i),
          stalkPos.getY(i),
          stalkPos.getZ(i),
        ).applyMatrix4(nodeMatrix),
      );
    }
    for (const pose of JADE_VINE_LEAF_POSES) {
      const bladeMatrix = new Matrix4().multiplyMatrices(
        nodeMatrix,
        tf(pose),
      );
      for (let i = 0; i < position.count; i++) {
        box.expandByPoint(
          new Vector3(
            position.getX(i),
            position.getY(i),
            position.getZ(i),
          ).applyMatrix4(bladeMatrix),
        );
      }
    }
  }
  leafGeom.dispose();
  stalksGeom.dispose();
  box.expandByPoint(new Vector3(0, -JADE_VINE_STEM_LENGTH, 0));
  box.expandByPoint(new Vector3(-0.15, -JADE_VINE_STEM_LENGTH * 0.1, 0.05));
  box.expandByPoint(new Vector3(-0.15, -JADE_VINE_STEM_LENGTH, -0.02));

  const declared = new Box3(
    new Vector3(...FLOWER_STRUCTURES["jade-vine"].portraitBounds!.min),
    new Vector3(...FLOWER_STRUCTURES["jade-vine"].portraitBounds!.max),
  );
  t.diagnostic(
    `actual Box3=${JSON.stringify({ min: box.min.toArray().map((v) => +v.toFixed(4)), max: box.max.toArray().map((v) => +v.toFixed(4)) })}`,
  );
  assert.ok(
    declared.containsBox(box),
    `portraitBounds excludes plant geometry: actual=${JSON.stringify({ min: box.min.toArray(), max: box.max.toArray() })}`,
  );
});

test("jade-vine optical material uses shared tissue program with turquoise-jade gradients and fwidth relief", () => {
  const banner = createSpecimenMaterial("jade-vine", "banner", undefined, "guide");
  const wing = createSpecimenMaterial("jade-vine", "wing");
  const keel = createSpecimenMaterial("jade-vine", "keel", undefined, "inner");
  const reference = createSpecimenMaterial("gazania", "petal");
  try {
    for (const mat of [banner, wing, keel]) {
      assert.equal(
        mat.customProgramCacheKey(),
        "specimen-shared-tissue-v6",
      );
      assert.equal(
        mat.customProgramCacheKey(),
        reference.customProgramCacheKey(),
      );
    }
    const shader = {
      uniforms: {},
      vertexShader: ShaderLib.physical.vertexShader,
      fragmentShader: ShaderLib.physical.fragmentShader,
    } as unknown as Parameters<typeof wing.onBeforeCompile>[0];
    wing.onBeforeCompile(shader, {} as WebGLRenderer);
    const body = shader.uniforms.uPigmentBody?.value as Color;
    const root = shader.uniforms.uPigmentRoot?.value as Color;
    assert.ok(
      body.g > body.r * 2 && body.b > body.r * 1.5,
      "jade-vine body keeps luminous turquoise-jade pigment",
    );
    assert.ok(
      root.g > body.g,
      "jade-vine root keeps paler seafoam-celadon base pigment",
    );
    const relief = shader.uniforms.uSpecimenRelief?.value as Vector3;
    assert.ok(relief instanceof Vector3 && relief.x > 0 && relief.z >= 3);
    assert.match(shader.fragmentShader, /fwidth\(jvBannerPhase\)/);
    assert.match(shader.fragmentShader, /fwidth\(jvKeelPhase\)/);
    assert.match(shader.fragmentShader, /fwidth\(jvWingPhase\)/);
    for (const tissue of [undefined, "guide", "inner"] as const) {
      const glsl = specimenTissueShader("jade-vine", tissue);
      const powCalls = glsl.match(/pow\([^;]+/g) ?? [];
      assert.ok(powCalls.length >= 1, "jade-vine tissue uses pow for veining");
      assert.ok(
        powCalls.every((call) => call.startsWith("pow(max(0.,")),
        `every pow() in jade-vine ${tissue ?? "wing"} guards non-negative base: ${powCalls.join(", ")}`,
      );
    }
  } finally {
    banner.dispose();
    wing.dispose();
    keel.dispose();
    reference.dispose();
  }
});
