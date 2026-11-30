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
  specimenClusterPoint,
  specimenGeometry,
  specimenOrganGeometry,
} from "../lib/three/specimenModel";
import {
  createSurfaceBatch,
  surfaceBatchGroups,
} from "../lib/three/surfaceBatch";
import { createOrganBatch, organBatchGroups } from "../lib/three/organBatch";
import {
  BAT_FLOWER_HUB,
  BAT_FLOWER_HEAD_CENTER,
  BAT_FLOWER_MODEL,
  BAT_FLOWER_PEDICELS,
  batFlowerPerianth,
} from "../components/flowers/bat-flower/batFlowerGeometry";
import {
  BAT_FLOWER_LEAF,
  BAT_FLOWER_LEAF_NODES,
  BAT_FLOWER_LEAF_TILT,
  BAT_FLOWER_PETIOLE,
  createBatFlowerLeaf,
} from "../components/flowers/bat-flower/batFlowerLeaf";
import { batFlowerStructure } from "../components/flowers/bat-flower/BatFlower";
import { verifySpecimen } from "./specimen-checks";

verifySpecimen("bat-flower", BAT_FLOWER_MODEL);
verifySpecimen("bat-flower plicate leaf", {
  clusters: [SINGLE_CLUSTER],
  surfaces: [BAT_FLOWER_LEAF],
  organs: [],
});

test("bat-flower has a unique typed catalog entry and structure configuration", () => {
  assert.ok(FLOWER_TYPES.includes("bat-flower"));
  const entries = FLOWERS.filter((f) => f.type === "bat-flower");
  assert.equal(entries.length, 1);
  assert.equal(entries[0].name, "Black Bat Flower");
  assert.equal(entries[0].latin, "Tacca chantrieri");
  assert.equal(entries[0].family, "Dioscoreaceae");
  assert.equal(batFlowerStructure.simulatedSurfaces, true);
  assert.equal(batFlowerStructure.airbornePollen, false);
  assert.equal(batFlowerStructure.layers.length, 0);
  assert.deepEqual(batFlowerStructure.headCenter, BAT_FLOWER_HEAD_CENTER);
});

test("bat-flower keeps 4 involucral bracts, 6 nodding 6-parted flowers, 16 whiskers, 6 hooded stamens and 3-lobed stigmas per flower", () => {
  const innerWings = BAT_FLOWER_MODEL.surfaces.filter((s) =>
    s.name.startsWith("broad winged involucral bract"),
  );
  const outerEars = BAT_FLOWER_MODEL.surfaces.filter((s) =>
    s.name.startsWith("outer upright involucral bract"),
  );
  const perianths = BAT_FLOWER_MODEL.surfaces.filter((s) => s.role === "tube");
  assert.equal(innerWings.length, 2);
  assert.equal(outerEars.length, 2);
  assert.equal(perianths.length, 6);
  assert.equal(BAT_FLOWER_MODEL.clusters.length, 7);

  // Verify open perianth forms 6 distinct lobes with 3 inner lobes broader than 3 outer lobes.
  const openPerianth = batFlowerPerianth(false);
  const sampleCount = 600;
  const radii = Array.from({ length: sampleCount }, (_, i) => {
    const p = openPerianth(i / sampleCount, 1, 1);
    return Math.hypot(p[0], p[2]);
  });
  let peaks = 0;
  for (let i = 0; i < sampleCount; i++) {
    if (
      radii[i] > radii[(i + sampleCount - 1) % sampleCount] &&
      radii[i] > radii[(i + 1) % sampleCount]
    )
      peaks++;
  }
  assert.equal(peaks, 6, "continuous perianth separates into six tepal lobes");

  const outerFlank = openPerianth(1 / 24, 1, 1);
  const innerFlank = openPerianth(1 / 6 + 1 / 24, 1, 1);
  assert.ok(
    Math.hypot(innerFlank[0], innerFlank[2]) >
      Math.hypot(outerFlank[0], outerFlank[2]),
    "inner tepal whorl is broader than outer whorl",
  );

  // Periodic seam continuity across u=0 and u=1.
  for (const open of [0, 0.5, 1]) {
    for (const v of [0, 0.24, 0.46, 0.75, 1]) {
      const a = openPerianth(0, v, open);
      const b = openPerianth(1, v, open);
      assert.ok(
        Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) < 1e-10,
        "periodic perianth closes seamlessly",
      );
    }
  }

  const whiskers = BAT_FLOWER_MODEL.organs.filter(
    (o) => o.name === "filiform whisker bracteole",
  );
  assert.equal(whiskers.length, 16);
  for (const whisker of whiskers) {
    assert.equal(whisker.bloomMorph, true);
    assert.ok(
      whisker.foldedPoints &&
        whisker.foldedPoints.length === whisker.points.length,
    );
    assert.ok(
      whisker.points.at(-1)![1] < -0.65,
      "whisker cascades below umbel",
    );
  }

  for (let cluster = 1; cluster <= 6; cluster++) {
    assert.equal(
      BAT_FLOWER_MODEL.organs.filter(
        (o) => o.cluster === cluster && o.name === "hooded stamen filament",
      ).length,
      6,
    );
    assert.equal(
      BAT_FLOWER_MODEL.organs.filter(
        (o) => o.cluster === cluster && o.name === "hooded anther theca",
      ).length,
      6,
    );
    assert.equal(
      BAT_FLOWER_MODEL.organs.filter(
        (o) => o.cluster === cluster && o.name === "central pistil style",
      ).length,
      1,
    );
    assert.equal(
      BAT_FLOWER_MODEL.organs.filter(
        (o) => o.cluster === cluster && o.name === "trilobed notched stigma",
      ).length,
      3,
    );
  }
});

test("bat-flower pedicels converge at the umbel hub and arrive collinearly while bud organs stay enclosed", () => {
  assert.equal(BAT_FLOWER_PEDICELS.length, 6);
  BAT_FLOWER_PEDICELS.forEach((pedicel, i) => {
    const cluster = BAT_FLOWER_MODEL.clusters[i + 1];
    assert.deepEqual(pedicel.points[0], BAT_FLOWER_HUB);
    assert.deepEqual(pedicel.points.at(-1), cluster.position);
    const preTip = pedicel.points.at(-2)!;
    const tip = pedicel.points.at(-1)!;
    const incoming = new Vector3(
      tip[0] - preTip[0],
      tip[1] - preTip[1],
      tip[2] - preTip[2],
    ).normalize();
    const axis = new Vector3(...specimenClusterPoint(cluster, [0, 1, 0]))
      .sub(new Vector3(...tip))
      .normalize();
    assert.ok(
      incoming.distanceTo(axis) < 1e-5,
      `pedicel ${i + 1} arrives aligned with its nodding flower axis`,
    );
  });

  // Closed-bud containment: folded stamens, anthers, style, and stigmas stay strictly inside bud dome.
  const budShell = batFlowerPerianth(false);
  for (const organ of BAT_FLOWER_MODEL.organs) {
    if (organ.cluster < 1 || !organ.foldedPoints) continue;
    for (const p of organ.foldedPoints) {
      assert.ok(
        p[1] >= 0.085 && p[1] <= 0.21,
        `${organ.name} axial bud containment`,
      );
      const vApprox = Math.min(
        1,
        Math.max(0.24, 0.46 + ((p[1] - 0.17) / 0.095) * 0.54),
      );
      const wall = budShell(0, vApprox, 0);
      const wallR = Math.hypot(wall[0], wall[2]);
      assert.ok(
        Math.hypot(p[0], p[2]) < wallR - 0.01,
        `${organ.name} radial bud containment (${Math.hypot(p[0], p[2]).toFixed(4)} < ${wallR.toFixed(4)})`,
      );
    }
  }
});

test("bat-flower plicate basal leaves attach to curved petioles, keep upward green adaxial orientation, and fit portrait bounds", () => {
  const leafBase = BAT_FLOWER_LEAF.sample(0.5, 0, 1);
  const petioleTip = BAT_FLOWER_PETIOLE.points.at(-1)!;
  assert.ok(
    Math.hypot(
      leafBase[0] - petioleTip[0],
      leafBase[1] - petioleTip[1],
      leafBase[2] - petioleTip[2],
    ) < 1e-6,
    "blade joins cleanly at curved petiole tip",
  );

  // Verify plicate lateral corrugations produce real surface ripples across v.
  const pleats = Array.from({ length: 49 }, (_, i) => {
    const v = 0.08 + (i / 48) * 0.84;
    return BAT_FLOWER_LEAF.sample(0.76, v, 1)[2];
  });
  const extrema = pleats.filter(
    (z, idx) =>
      idx > 0 &&
      idx < pleats.length - 1 &&
      ((z > pleats[idx - 1] && z > pleats[idx + 1]) ||
        (z < pleats[idx - 1] && z < pleats[idx + 1])),
  );
  assert.ok(
    extrema.length >= 6,
    "leaf blade preserves corrugated plicate ribs",
  );

  const leafGeom = createBatFlowerLeaf("low");
  const normal = leafGeom.getAttribute("normal");
  const foldedNormal = leafGeom.morphAttributes.normal![0];
  const sides = leafGeom.getAttribute("tissueSide");
  const half = normal.count / 2;
  const flip = new Euler(0, Math.PI, 0);
  for (const node of BAT_FLOWER_LEAF_NODES) {
    for (const attr of [normal, foldedNormal]) {
      for (const row of [6, 10]) {
        const original = row * 13 + 6;
        const upper = sides.getX(original) > 0 ? original : original + half;
        const n = new Vector3(
          attr.getX(upper),
          attr.getY(upper),
          attr.getZ(upper),
        )
          .applyEuler(flip)
          .applyEuler(new Euler(BAT_FLOWER_LEAF_TILT, node.angle, 0.1, "YXZ"));
        assert.ok(
          n.y > 0.3,
          `green adaxial tissue faces upward in every basal leaf pose (${n.y.toFixed(3)})`,
        );
      }
    }
  }

  // Empirical portraitBounds across all open & folded head surfaces, organs, stem, and foliage.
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
  const clusters = BAT_FLOWER_MODEL.clusters.map((c) => tf(c));
  for (const s of BAT_FLOWER_MODEL.surfaces) {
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
  for (const o of BAT_FLOWER_MODEL.organs) {
    const g = specimenOrganGeometry(o, "high");
    g.computeBoundingBox();
    box.union(g.boundingBox!.clone().applyMatrix4(clusters[o.cluster]));
    if (g.morphAttributes.position?.[0]) {
      const f = g.morphAttributes.position[0];
      for (let i = 0; i < f.count; i++) {
        box.expandByPoint(
          new Vector3(f.getX(i), f.getY(i), f.getZ(i)).applyMatrix4(
            clusters[o.cluster],
          ),
        );
      }
    }
    g.dispose();
  }
  const highLeaf = createBatFlowerLeaf("high");
  const petioleGeom = specimenOrganGeometry(BAT_FLOWER_PETIOLE, "high");
  const flipMat = new Matrix4().makeRotationY(Math.PI);
  for (const node of BAT_FLOWER_LEAF_NODES) {
    dummy.rotation.order = "YXZ";
    dummy.position.set(
      0.025 * Math.sin(node.t * Math.PI) + (node.offset?.[0] ?? 0),
      -batFlowerStructure.stemLength +
        batFlowerStructure.stemLength * node.t +
        (node.offset?.[1] ?? 0),
      node.offset?.[2] ?? 0,
    );
    dummy.rotation.set(BAT_FLOWER_LEAF_TILT, node.angle, 0.1);
    dummy.scale.setScalar(node.scale);
    dummy.updateMatrix();
    const m = new Matrix4().multiplyMatrices(dummy.matrix, flipMat);
    for (const g of [highLeaf, petioleGeom]) {
      const pos = g.getAttribute("position");
      for (let i = 0; i < pos.count; i++) {
        box.expandByPoint(
          new Vector3(pos.getX(i), pos.getY(i), pos.getZ(i)).applyMatrix4(m),
        );
      }
      if (g.morphAttributes.position?.[0]) {
        const f = g.morphAttributes.position[0];
        for (let i = 0; i < f.count; i++) {
          box.expandByPoint(
            new Vector3(f.getX(i), f.getY(i), f.getZ(i)).applyMatrix4(m),
          );
        }
      }
    }
  }
  leafGeom.dispose();
  highLeaf.dispose();
  petioleGeom.dispose();
  box.expandByPoint(new Vector3(0, -batFlowerStructure.stemLength, 0));

  const declared = new Box3(
    new Vector3(...FLOWER_STRUCTURES["bat-flower"].portraitBounds!.min),
    new Vector3(...FLOWER_STRUCTURES["bat-flower"].portraitBounds!.max),
  );
  assert.ok(
    declared.containsBox(box),
    `portraitBounds excludes plant geometry: actual=${JSON.stringify({ min: box.min.toArray(), max: box.max.toArray() })}`,
  );
});

test("bat-flower stays within the 13,500 overview dedicated-head indexed-input budget", (t) => {
  let submitted = 0;
  for (const batch of surfaceBatchGroups(BAT_FLOWER_MODEL)) {
    const geometry = createSurfaceBatch(batch.entries);
    submitted += geometry.index!.count;
    geometry.dispose();
  }
  for (const group of organBatchGroups(BAT_FLOWER_MODEL)) {
    const geometry = createOrganBatch(BAT_FLOWER_MODEL, group);
    submitted += geometry.index!.count;
    geometry.dispose();
  }
  t.diagnostic(
    `bat-flower overview dedicated-head indexed inputs: ${submitted}`,
  );
  assert.ok(
    submitted <= 13500,
    `bat-flower overview indexed inputs (${submitted}) exceed 13,500`,
  );
});

test("bat-flower optical material shares specimen-shared-tissue-v6 with fwidth antialiasing and non-negative pow bases", () => {
  const bractMat = createSpecimenMaterial("bat-flower", "bract");
  const tubeMat = createSpecimenMaterial(
    "bat-flower",
    "tube",
    undefined,
    "inner",
  );
  const reference = createSpecimenMaterial("gloriosa", "petal");
  try {
    assert.equal(bractMat.customProgramCacheKey(), "specimen-shared-tissue-v6");
    assert.equal(tubeMat.customProgramCacheKey(), "specimen-shared-tissue-v6");
    assert.equal(
      bractMat.customProgramCacheKey(),
      reference.customProgramCacheKey(),
    );

    const compile = (m: ReturnType<typeof createSpecimenMaterial>) => {
      const shader = {
        uniforms: {},
        vertexShader: ShaderLib.physical.vertexShader,
        fragmentShader: ShaderLib.physical.fragmentShader,
      } as unknown as Parameters<typeof m.onBeforeCompile>[0];
      m.onBeforeCompile(shader, {} as WebGLRenderer);
      return shader;
    };

    const bractShader = compile(bractMat);
    const tubeShader = compile(tubeMat);
    assert.equal(bractShader.fragmentShader, tubeShader.fragmentShader);
    assert.equal(bractShader.uniforms.uSpecimenRegion.value, 0);
    assert.equal(tubeShader.uniforms.uSpecimenRegion.value, 1);

    const body = bractShader.uniforms.uPigmentBody?.value as Color;
    assert.ok(
      body.r < 0.08 && body.g < 0.05 && body.r > body.g,
      "bat-flower keeps dark plum-black diffuse pigment",
    );
    const relief = bractShader.uniforms.uSpecimenRelief?.value as Vector3;
    assert.ok(relief instanceof Vector3 && relief.x > 0 && relief.z >= 3);

    const glslDefault = specimenTissueShader("bat-flower");
    const glslInner = specimenTissueShader("bat-flower", "inner");
    for (const snippet of [glslDefault, glslInner]) {
      assert.match(snippet, /fwidth\(/);
      const powCalls = [...snippet.matchAll(/pow\(/g)];
      assert.ok(powCalls.length > 0);
      for (const call of powCalls) {
        const argSlice = snippet.slice(call.index!);
        assert.match(
          argSlice,
          /^pow\(max\(0\.,/,
          `pow base must clamp >= 0: ${argSlice.slice(0, 24)}`,
        );
      }
    }
  } finally {
    bractMat.dispose();
    tubeMat.dispose();
    reference.dispose();
  }
});
