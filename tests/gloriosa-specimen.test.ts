import test from "node:test";
import assert from "node:assert/strict";
import {
  Box3,
  Color,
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
import {
  SINGLE_CLUSTER,
  specimenClusterPoint,
  specimenGeometry,
  specimenOrganGeometry,
} from "../lib/three/specimenModel";
import {
  GLORIOSA_MODEL,
  GLORIOSA_HEAD_CENTER,
  GLORIOSA_STALKS,
  gloriosaTepal,
} from "../components/flowers/gloriosa/gloriosaGeometry";
import {
  GLORIOSA_FOLIAGE_NODES,
  GLORIOSA_LEAF,
  GLORIOSA_LEAF_COLLAR,
  GLORIOSA_LEAF_TILT,
  GLORIOSA_TENDRIL,
} from "../components/flowers/gloriosa/gloriosaLeaf";
import { gloriosaStructure } from "../components/flowers/gloriosa/Gloriosa";
import { verifySpecimen } from "./specimen-checks";

verifySpecimen("gloriosa", GLORIOSA_MODEL);
verifySpecimen("gloriosa caudate leaf", {
  clusters: [SINGLE_CLUSTER],
  surfaces: [GLORIOSA_LEAF],
  organs: [],
});

test("gloriosa has a unique typed catalog entry and support-anchored structure", () => {
  assert.ok(FLOWER_TYPES.includes("gloriosa"));
  const entries = FLOWERS.filter((f) => f.type === "gloriosa");
  assert.equal(entries.length, 1);
  assert.equal(entries[0].latin, "Gloriosa superba");
  assert.equal(entries[0].family, "Colchicaceae");
  assert.ok((gloriosaStructure.supportHeight ?? 0) > 0.4);
  assert.deepEqual(gloriosaStructure.headCenter, GLORIOSA_HEAD_CENTER);
});

test("gloriosa keeps six free crisped reflexed tepals, three-lobed ovary, bent trifid style and six versatile anthers", () => {
  assert.equal(GLORIOSA_MODEL.surfaces.length, 6);
  for (let i = 0; i < 6; i++) {
    const sample = gloriosaTepal(i);
    // Open tepals sweep backward past horizontal into a reflexed crown.
    assert.ok(sample(0.5, 1, 1)[1] < -0.15, `tepal ${i} reflexes upward`);
    // Bud tepals converge cleanly around +Y without crossing the axis.
    const budTip = sample(0.5, 1, 0);
    assert.ok(budTip[1] > 0.65 && Math.hypot(budTip[0], budTip[2]) < 0.08);
    // Crisped edges form genuine 3D waves orthogonal to the tepal midline.
    const edgeRipples = Array.from({ length: 37 }, (_, k) => {
      const v = 0.18 + (k / 36) * 0.72;
      const edge = sample(1, v, 1);
      const mid = sample(0.5, v, 1);
      return Math.hypot(edge[0], edge[2]) - Math.hypot(mid[0], mid[2]);
    });
    const extrema = edgeRipples.filter(
      (d, idx) =>
        idx > 0 &&
        idx < edgeRipples.length - 1 &&
        ((d > edgeRipples[idx - 1] && d > edgeRipples[idx + 1]) ||
          (d < edgeRipples[idx - 1] && d < edgeRipples[idx + 1])),
    );
    assert.ok(extrema.length >= 5, `tepal ${i} preserves crisped waves`);
  }

  assert.equal(
    GLORIOSA_MODEL.organs.filter((o) => o.name === "three-lobed superior ovary")
      .length,
    3,
  );
  assert.equal(
    GLORIOSA_MODEL.organs.filter(
      (o) => o.name === "abruptly bent gloriosa style",
    ).length,
    1,
  );
  assert.equal(
    GLORIOSA_MODEL.organs.filter((o) => o.name === "trifid stigma branch")
      .length,
    3,
  );
  assert.equal(
    GLORIOSA_MODEL.organs.filter(
      (o) => o.name === "spreading gloriosa filament",
    ).length,
    6,
  );
  assert.equal(
    GLORIOSA_MODEL.organs.filter((o) => o.name === "versatile anther theca")
      .length,
    12,
  );
  assert.equal(
    GLORIOSA_MODEL.organs.filter(
      (o) => o.name === "dorsifixed anther connective",
    ).length,
    6,
  );
});

test("gloriosa pedicel arrives collinearly at the nodding flower base and reproductive bud organs stay inside the bud", () => {
  const pedicel = GLORIOSA_STALKS[0];
  assert.deepEqual(pedicel.points.at(-1), GLORIOSA_MODEL.clusters[1].position);
  const preTip = pedicel.points.at(-2)!;
  const tip = pedicel.points.at(-1)!;
  const incoming = new Vector3(
    tip[0] - preTip[0],
    tip[1] - preTip[1],
    tip[2] - preTip[2],
  ).normalize();
  const clusterAxis = new Vector3(
    ...specimenClusterPoint(GLORIOSA_MODEL.clusters[1], [0, 1, 0]),
  )
    .sub(new Vector3(...tip))
    .normalize();
  assert.ok(
    incoming.distanceTo(clusterAxis) < 0.01,
    "pedicel arrives aligned with the nodding floral axis",
  );

  // Check closed-bud containment: folded stamens, style, and stigmas stay within tepal bud radius.
  for (const organ of GLORIOSA_MODEL.organs) {
    if (organ.cluster !== 1 || !organ.foldedPoints) continue;
    for (const p of organ.foldedPoints) {
      assert.ok(
        Math.hypot(p[0], p[2]) < 0.1,
        `${organ.name} stays radially inside bud`,
      );
      assert.ok(
        p[1] > 0 && p[1] < 0.6,
        `${organ.name} stays axially inside bud`,
      );
    }
  }
});

test("gloriosa tendril-tipped blades connect cleanly to their helical tendrils and fit portrait bounds", () => {
  const apex = GLORIOSA_LEAF.sample(0.5, 1, 1);
  const tendrilStart = GLORIOSA_TENDRIL.points[0];
  assert.ok(
    Math.hypot(
      tendrilStart[0] - apex[0],
      tendrilStart[1] - apex[1],
      tendrilStart[2] - apex[2],
    ) < 0.025,
    "coiled tendril emerges from the caudate leaf apex",
  );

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
  const clusters = GLORIOSA_MODEL.clusters.map((c) => tf(c));
  for (const s of GLORIOSA_MODEL.surfaces) {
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
  for (const o of GLORIOSA_MODEL.organs) {
    const g = specimenOrganGeometry(o, "high");
    g.computeBoundingBox();
    box.union(g.boundingBox!.clone().applyMatrix4(clusters[o.cluster]));
    g.dispose();
  }
  const leafGeom = specimenGeometry(GLORIOSA_LEAF, "high");
  const tendrilGeom = specimenOrganGeometry(GLORIOSA_TENDRIL, "high");
  const collarGeom = specimenOrganGeometry(GLORIOSA_LEAF_COLLAR, "high");
  const flip = new Matrix4().makeRotationY(Math.PI);
  for (const node of GLORIOSA_FOLIAGE_NODES) {
    dummy.rotation.order = "YXZ";
    dummy.position.set(
      0.025 * Math.sin(node.t * Math.PI) + (node.offset?.[0] ?? 0),
      -gloriosaStructure.stemLength + gloriosaStructure.stemLength * node.t,
      node.offset?.[2] ?? 0,
    );
    dummy.rotation.set(GLORIOSA_LEAF_TILT, node.angle, 0.1);
    dummy.scale.setScalar(node.scale);
    dummy.updateMatrix();
    const m = new Matrix4().multiplyMatrices(dummy.matrix, flip);
    for (const g of [leafGeom, tendrilGeom, collarGeom]) {
      const pos = g.getAttribute("position");
      for (let i = 0; i < pos.count; i++) {
        box.expandByPoint(
          new Vector3(pos.getX(i), pos.getY(i), pos.getZ(i)).applyMatrix4(m),
        );
      }
    }
  }
  leafGeom.dispose();
  tendrilGeom.dispose();
  collarGeom.dispose();
  box.expandByPoint(new Vector3(0, -gloriosaStructure.stemLength, 0));
  box.expandByPoint(
    new Vector3(-0.15, -gloriosaStructure.stemLength * 0.1, 0.05),
  );
  box.expandByPoint(new Vector3(-0.15, -gloriosaStructure.stemLength, -0.02));

  const declared = new Box3(
    new Vector3(...FLOWER_STRUCTURES.gloriosa.portraitBounds!.min),
    new Vector3(...FLOWER_STRUCTURES.gloriosa.portraitBounds!.max),
  );
  assert.ok(
    declared.containsBox(box),
    `portraitBounds excludes plant geometry: actual=${JSON.stringify({ min: box.min.toArray(), max: box.max.toArray() })}`,
  );
});

test("gloriosa optical material uses shared tissue program with flame-and-gold gradients and anti-aliased relief", () => {
  const material = createSpecimenMaterial("gloriosa", "petal");
  const reference = createSpecimenMaterial("gazania", "petal");
  try {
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
    const body = shader.uniforms.uPigmentBody?.value as Color;
    const root = shader.uniforms.uPigmentRoot?.value as Color;
    assert.ok(body.r > body.b * 2, "gloriosa body keeps warm scarlet pigment");
    assert.ok(root.g > root.b, "gloriosa claw keeps yellow-green base pigment");
    const relief = shader.uniforms.uSpecimenRelief?.value as Vector3;
    assert.ok(relief instanceof Vector3 && relief.x > 0 && relief.z >= 3);
    assert.match(shader.fragmentShader, /fwidth\(gloPhase\)/);
  } finally {
    material.dispose();
    reference.dispose();
  }
});
