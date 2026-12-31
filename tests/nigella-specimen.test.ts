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
import { specimenInstanceGeometry } from "../lib/three/floretInstances";
import {
  specimenGeometry,
  specimenOrganGeometry,
} from "../lib/three/specimenModel";
import { createSurfaceBatch, surfaceBatchGroups } from "../lib/three/surfaceBatch";
import { createOrganBatch, organBatchGroups } from "../lib/three/organBatch";
import {
  NIGELLA_BRACT_COUNT,
  NIGELLA_CARPEL_COUNT,
  NIGELLA_HEAD_CENTER,
  NIGELLA_MODEL,
  NIGELLA_NECTARY_COUNT,
  NIGELLA_SEPAL_COUNT,
  NIGELLA_STAMEN_COUNT,
  nigellaBractAxisPoint,
  nigellaCapsuleSample,
  nigellaSepal,
} from "../components/flowers/nigella/nigellaGeometry";
import {
  NIGELLA_FOLIAGE_NODES,
  NIGELLA_LEAF_TILT,
  createNigellaLeaf,
  nigellaStemPoint,
} from "../components/flowers/nigella/nigellaLeaf";
import { nigellaStructure } from "../components/flowers/nigella/Nigella";
import { verifySpecimen } from "./specimen-checks";

verifySpecimen("nigella", NIGELLA_MODEL);

for (const group of NIGELLA_MODEL.instances ?? []) {
  verifySpecimen(`nigella ${group.name} prototypes`, {
    clusters: [],
    surfaces: group.surfaces,
    organs: group.organs,
  });
}

test("nigella has a unique typed catalog entry and matching headCenter", () => {
  assert.ok(FLOWER_TYPES.includes("nigella"));
  const entries = FLOWERS.filter((f) => f.type === "nigella");
  assert.equal(entries.length, 1);
  assert.equal(entries[0].name, "Love-in-a-Mist");
  assert.equal(entries[0].latin, "Nigella damascena");
  assert.equal(entries[0].family, "Ranunculaceae");
  assert.deepEqual(nigellaStructure.headCenter, NIGELLA_HEAD_CENTER);
});

test("nigella keeps five clawed starry sepals, eight bilabiate nectaries, thirty spiraled stamens, five-carpellate capsule, five styles and five feathery bracts", () => {
  const m = NIGELLA_MODEL;
  assert.equal(
    m.surfaces.filter((s) => s.name === "petaloid sepal").length,
    NIGELLA_SEPAL_COUNT,
  );
  assert.equal(
    m.surfaces.filter((s) => s.name === "swollen 5-carpellate capsule").length,
    1,
  );
  assert.equal(
    m.surfaces.filter((s) => s.name === "floral receptacle").length,
    1,
  );

  const nectaries = m.instances!.find(
    (g) => g.name === "bilabiate nectar petals",
  )!;
  assert.ok(nectaries);
  assert.equal(nectaries.poses.length, NIGELLA_NECTARY_COUNT);
  assert.equal(
    nectaries.surfaces.filter(
      (s) => s.name === "two-lipped tubular nectar petal",
    ).length,
    1,
  );
  assert.equal(
    nectaries.organs.filter((o) => o.name === "pseudonectary").length,
    2,
  );

  assert.equal(
    m.organs.filter((o) => o.name === "stamen filament").length,
    NIGELLA_STAMEN_COUNT,
  );
  assert.equal(
    m.organs.filter((o) => o.name === "stamen anther").length,
    NIGELLA_STAMEN_COUNT,
  );
  assert.equal(
    m.organs.filter((o) => o.name === "carpel style").length,
    NIGELLA_CARPEL_COUNT,
  );
  assert.equal(
    m.organs.filter((o) => o.name === "involucral bract axis").length,
    NIGELLA_BRACT_COUNT,
  );
  assert.equal(
    m.organs.filter((o) => o.name === "involucral bract segment" && !o.fine)
      .length,
    25,
  );
  assert.equal(
    m.organs.filter((o) => o.name === "involucral bract segment" && o.fine)
      .length,
    25,
  );

  for (let i = 0; i < NIGELLA_SEPAL_COUNT; i++) {
    const sample = nigellaSepal(i);
    const clawLeft = sample(0, 0.1, 1);
    const clawRight = sample(1, 0.1, 1);
    const bladeLeft = sample(0, 0.55, 1);
    const bladeRight = sample(1, 0.55, 1);
    const tipLeft = sample(0, 1, 1);
    const tipRight = sample(1, 1, 1);
    const clawWidth = Math.hypot(
      clawRight[0] - clawLeft[0],
      clawRight[1] - clawLeft[1],
      clawRight[2] - clawLeft[2],
    );
    const bladeWidth = Math.hypot(
      bladeRight[0] - bladeLeft[0],
      bladeRight[1] - bladeLeft[1],
      bladeRight[2] - bladeLeft[2],
    );
    const tipWidth = Math.hypot(
      tipRight[0] - tipLeft[0],
      tipRight[1] - tipLeft[1],
      tipRight[2] - tipLeft[2],
    );
    assert.ok(
      clawWidth < bladeWidth * 0.35,
      `sepal ${i} preserves a slender basal claw`,
    );
    assert.ok(
      tipWidth < 0.015,
      `sepal ${i} tapers to a starry pointed apex`,
    );

    const openTip = sample(0.5, 1, 1);
    assert.ok(Math.hypot(openTip[0], openTip[2]) > 0.72);
    const budTip = sample(0.5, 1, 0);
    assert.ok(budTip[1] > 0.65 && Math.hypot(budTip[0], budTip[2]) < 0.045);
  }
});

test("nigella closed bud encloses all nectaries, stamens, capsule and styles", () => {
  const sepalSample = nigellaSepal(0);
  // Radial profile of the ovoid bud shell at each height sample.
  const budShellPoints = Array.from({ length: 41 }, (_, k) =>
    sepalSample(0.5, k / 40, 0),
  );
  const maxSepBudRadiusAtY = (y: number) => {
    let best = 0;
    for (let i = 0; i < budShellPoints.length - 1; i++) {
      const a = budShellPoints[i];
      const b = budShellPoints[i + 1];
      if ((y >= a[1] && y <= b[1]) || (y >= b[1] && y <= a[1])) {
        const t = Math.abs(b[1] - a[1]) < 1e-6 ? 0 : (y - a[1]) / (b[1] - a[1]);
        const r =
          Math.hypot(a[0], a[2]) +
          (Math.hypot(b[0], b[2]) - Math.hypot(a[0], a[2])) * t;
        best = Math.max(best, r);
      }
    }
    return best;
  };
  const budApexY = budShellPoints.at(-1)![1];

  for (const organ of NIGELLA_MODEL.organs) {
    if (organ.name.startsWith("involucral bract") || !organ.foldedPoints)
      continue;
    for (const p of organ.foldedPoints) {
      assert.ok(p[1] > 0 && p[1] < budApexY - 0.1, `${organ.name} axial bud containment`);
      const shellR = maxSepBudRadiusAtY(p[1]);
      assert.ok(
        Math.hypot(p[0], p[2]) < shellR - 0.015,
        `${organ.name} radial bud containment at y=${p[1].toFixed(3)}`,
      );
    }
  }

  for (let u = 0; u < 20; u++) {
    for (let v = 1; v <= 10; v++) {
      const p = nigellaCapsuleSample(u / 20, v / 10, 0);
      assert.ok(p[1] < budApexY - 0.15);
      assert.ok(Math.hypot(p[0], p[2]) < maxSepBudRadiusAtY(p[1]) - 0.025);
    }
  }

  const nectaries = NIGELLA_MODEL.instances![0];
  const necSurf = specimenInstanceGeometry(nectaries, "high");
  const dummy = new Object3D();
  for (const pose of nectaries.poses) {
    dummy.position.set(...(pose.foldedPosition ?? pose.position));
    dummy.rotation.set(...pose.rotation);
    dummy.scale.setScalar(pose.scale);
    dummy.updateMatrix();
    for (const geom of [...necSurf.surfaces, ...necSurf.organs]) {
      const fp = geom.morphAttributes.position![0];
      for (let i = 0; i < fp.count; i++) {
        const pt = new Vector3(fp.getX(i), fp.getY(i), fp.getZ(i)).applyMatrix4(
          dummy.matrix,
        );
        assert.ok(pt.y > 0 && pt.y < budApexY - 0.2);
        assert.ok(
          Math.hypot(pt.x, pt.z) < maxSepBudRadiusAtY(pt.y) - 0.015,
          `folded nectary escapes bud at y=${pt.y.toFixed(3)}`,
        );
      }
    }
  }
  [...necSurf.surfaces, ...necSurf.organs].forEach((g) => g.dispose());
});

test("nigella involucral bracts attach cleanly to receptacle and branching segments, and styles crown the 5-carpellate capsule", () => {
  const axes = NIGELLA_MODEL.organs.filter(
    (o) => o.name === "involucral bract axis",
  );
  const primaries = NIGELLA_MODEL.organs.filter(
    (o) => o.name === "involucral bract segment" && !o.fine,
  );
  const forklets = NIGELLA_MODEL.organs.filter(
    (o) => o.name === "involucral bract segment" && o.fine,
  );

  for (let k = 0; k < NIGELLA_BRACT_COUNT; k++) {
    const axis = axes[k];
    for (const pts of [axis.points, axis.foldedPoints!]) {
      const root = pts[0];
      assert.ok(
        Math.hypot(root[0], root[2]) >= 0.045 &&
          Math.hypot(root[0], root[2]) <= 0.065,
        `bract ${k} root seats cleanly on receptacle collar`,
      );
      assert.ok(Math.abs(root[1] - -0.024) < 0.005);
    }
    const openTip = axis.points.at(-1)!;
    assert.ok(
      Math.hypot(openTip[0], openTip[2]) > 0.85,
      `bract ${k} frames beyond open sepals`,
    );

    const sampleAxisCurve = (s: number, open: number) =>
      nigellaBractAxisPoint(k, s, open);
    for (let pIdx = 0; pIdx < 5; pIdx++) {
      const pinna = primaries[k * 5 + pIdx];
      const fork = forklets[k * 5 + pIdx];
      for (const [open, pinnaPts, forkPts] of [
        [1, pinna.points, fork.points],
        [0, pinna.foldedPoints!, fork.foldedPoints!],
      ] as const) {
        let minAxisDist = Infinity;
        for (let step = 0; step <= 200; step++) {
          const ap = sampleAxisCurve(step / 200, open);
          minAxisDist = Math.min(
            minAxisDist,
            Math.hypot(
              pinnaPts[0][0] - ap[0],
              pinnaPts[0][1] - ap[1],
              pinnaPts[0][2] - ap[2],
            ),
          );
        }
        assert.ok(
          minAxisDist < 0.004,
          `primary pinna ${pIdx} on bract ${k} attaches cleanly (open=${open}, dist=${minAxisDist})`,
        );

        let minPinnaDist = Infinity;
        for (let step = 0; step <= 20; step++) {
          const t = step / 20;
          const u = 1 - t;
          const px =
            u * u * pinnaPts[0][0] +
            2 * u * t * pinnaPts[1][0] +
            t * t * pinnaPts[2][0];
          const py =
            u * u * pinnaPts[0][1] +
            2 * u * t * pinnaPts[1][1] +
            t * t * pinnaPts[2][1];
          const pz =
            u * u * pinnaPts[0][2] +
            2 * u * t * pinnaPts[1][2] +
            t * t * pinnaPts[2][2];
          minPinnaDist = Math.min(
            minPinnaDist,
            Math.hypot(
              forkPts[0][0] - px,
              forkPts[0][1] - py,
              forkPts[0][2] - pz,
            ),
          );
        }
        assert.ok(
          minPinnaDist < 0.004,
          `forklet ${pIdx} on bract ${k} attaches cleanly (open=${open}, dist=${minPinnaDist})`,
        );
      }
    }
  }

  // Verify 5-carpellate horns meet the 5 twisting style roots in open and folded states.
  const styles = NIGELLA_MODEL.organs.filter((o) => o.name === "carpel style");
  for (let k = 0; k < NIGELLA_CARPEL_COUNT; k++) {
    const hornOpen = nigellaCapsuleSample(k / NIGELLA_CARPEL_COUNT, 0.95, 1);
    const hornBud = nigellaCapsuleSample(k / NIGELLA_CARPEL_COUNT, 0.95, 0);
    assert.ok(
      Math.hypot(
        styles[k].points[0][0] - hornOpen[0],
        styles[k].points[0][1] - hornOpen[1],
        styles[k].points[0][2] - hornOpen[2],
      ) < 0.015,
    );
    assert.ok(
      Math.hypot(
        styles[k].foldedPoints![0][0] - hornBud[0],
        styles[k].foldedPoints![0][1] - hornBud[1],
        styles[k].foldedPoints![0][2] - hornBud[2],
      ) < 0.015,
    );
  }
});

test("nigella pinnatisect cauline leaves remain sealed, deterministic, finite and fit empirical portraitBounds", () => {
  for (const quality of ["overview", "low", "high"] as const) {
    const a = createNigellaLeaf(quality);
    const b = createNigellaLeaf(quality);
    const pos = a.getAttribute("position");
    const norm = a.getAttribute("normal");
    const mpos = a.morphAttributes.position![0];
    const mnorm = a.morphAttributes.normal![0];
    assert.deepEqual(pos.array, b.getAttribute("position").array);
    assert.ok(a.getAttribute("tissueSide"));
    assert.ok(
      Array.from(a.getAttribute("color").array).every((c) => c === 1),
    );
    for (const attr of [pos, norm, mpos, mnorm]) {
      assert.equal(attr.count, pos.count);
      assert.ok(Array.from(attr.array).every(Number.isFinite));
    }
    for (const n of [norm, mnorm]) {
      for (let i = 0; i < n.count; i++) {
        assert.ok(
          Math.abs(Math.hypot(n.getX(i), n.getY(i), n.getZ(i)) - 1) < 0.002,
        );
      }
    }
    const edges = new Map<string, number>();
    const ix = a.index!.array;
    for (let i = 0; i < ix.length; i += 3) {
      for (let j = 0; j < 3; j++) {
        const u = ix[i + j];
        const v = ix[i + ((j + 1) % 3)];
        const key = u < v ? `${u}:${v}` : `${v}:${u}`;
        edges.set(key, (edges.get(key) ?? 0) + 1);
      }
    }
    assert.ok([...edges.values()].every((count) => count === 2));
    a.dispose();
    b.dispose();
  }

  // Empirical full-plant portraitBounds validation.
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
  const clusters = NIGELLA_MODEL.clusters.map((c) => tf(c));
  for (const s of NIGELLA_MODEL.surfaces) {
    const g = specimenGeometry(s, "high");
    for (const attr of [g.getAttribute("position"), g.morphAttributes.position![0]]) {
      for (let i = 0; i < attr.count; i++) {
        box.expandByPoint(
          new Vector3(attr.getX(i), attr.getY(i), attr.getZ(i)).applyMatrix4(
            clusters[s.cluster],
          ),
        );
      }
    }
    g.dispose();
  }
  for (const o of NIGELLA_MODEL.organs) {
    const g = specimenOrganGeometry(o, "high");
    const attrs = [
      g.getAttribute("position"),
      ...(g.morphAttributes.position ?? []),
    ];
    for (const attr of attrs) {
      for (let i = 0; i < attr.count; i++) {
        box.expandByPoint(
          new Vector3(attr.getX(i), attr.getY(i), attr.getZ(i)).applyMatrix4(
            clusters[o.cluster],
          ),
        );
      }
    }
    g.dispose();
  }
  for (const group of NIGELLA_MODEL.instances ?? []) {
    const parts = specimenInstanceGeometry(group, "high");
    for (const g of [...parts.surfaces, ...parts.organs]) {
      for (const pose of group.poses) {
        const m = new Matrix4().multiplyMatrices(
          clusters[group.cluster],
          tf(pose),
        );
        const mf = new Matrix4().multiplyMatrices(
          clusters[group.cluster],
          tf({ ...pose, position: pose.foldedPosition ?? pose.position }),
        );
        const pos = g.getAttribute("position");
        for (let i = 0; i < pos.count; i++) {
          box.expandByPoint(
            new Vector3(pos.getX(i), pos.getY(i), pos.getZ(i)).applyMatrix4(m),
          );
        }
        const fpos = g.morphAttributes.position?.[0];
        if (fpos) {
          for (let i = 0; i < fpos.count; i++) {
            box.expandByPoint(
              new Vector3(fpos.getX(i), fpos.getY(i), fpos.getZ(i)).applyMatrix4(mf),
            );
          }
        }
      }
      g.dispose();
    }
  }
  const leafGeom = createNigellaLeaf("high");
  const leafPos = leafGeom.getAttribute("position");
  for (const node of NIGELLA_FOLIAGE_NODES) {
    dummy.rotation.order = "YXZ";
    dummy.position.set(
      0.025 * Math.sin(node.t * Math.PI) + (node.offset?.[0] ?? 0),
      -nigellaStructure.stemLength +
        nigellaStructure.stemLength * node.t +
        (node.offset?.[1] ?? 0),
      node.offset?.[2] ?? 0,
    );
    dummy.rotation.set(NIGELLA_LEAF_TILT, node.angle, 0.1);
    dummy.scale.setScalar(node.scale);
    dummy.updateMatrix();
    for (let i = 0; i < leafPos.count; i++) {
      box.expandByPoint(
        new Vector3(
          leafPos.getX(i),
          leafPos.getY(i),
          leafPos.getZ(i),
        ).applyMatrix4(dummy.matrix),
      );
    }
  }
  leafGeom.dispose();
  for (let i = 0; i <= 12; i++) {
    box.expandByPoint(
      new Vector3(...nigellaStemPoint(i / 12, nigellaStructure.stemLength)),
    );
  }

  const declared = new Box3(
    new Vector3(...FLOWER_STRUCTURES.nigella.portraitBounds!.min),
    new Vector3(...FLOWER_STRUCTURES.nigella.portraitBounds!.max),
  );
  assert.ok(
    declared.containsBox(box),
    `portraitBounds excludes plant geometry: actual=${JSON.stringify({ min: box.min.toArray(), max: box.max.toArray() })}`,
  );
});

test("nigella stays within the 13,500 overview dedicated-head indexed input ceiling", () => {
  let submitted = 0;
  for (const batch of surfaceBatchGroups(NIGELLA_MODEL)) {
    const g = createSurfaceBatch(batch.entries);
    submitted += g.index!.count;
    g.dispose();
  }
  for (const group of organBatchGroups(NIGELLA_MODEL)) {
    const g = createOrganBatch(NIGELLA_MODEL, group);
    submitted += g.index!.count;
    g.dispose();
  }
  for (const group of NIGELLA_MODEL.instances ?? []) {
    const parts = specimenInstanceGeometry(group, "overview");
    for (const g of [...parts.surfaces, ...parts.organs]) {
      submitted += g.index!.count * group.poses.length;
      g.dispose();
    }
  }
  assert.ok(
    submitted <= 13500,
    `${submitted} nigella overview indexed inputs exceed 13,500 ceiling`,
  );
});

test("nigella sepals, nectaries, and capsules share a tissue cache key and retain sky-blue pigment and antialiased relief", () => {
  const sepalMat = createSpecimenMaterial("nigella", "petal");
  const nectaryMat = createSpecimenMaterial("nigella", "petal", undefined, "inner");
  const capsuleMat = createSpecimenMaterial("nigella", "bract", undefined, "disc");
  const reference = createSpecimenMaterial("gloriosa", "petal");
  try {
    const sharedKey = reference.customProgramCacheKey();
    assert.equal(sepalMat.customProgramCacheKey(), sharedKey);
    assert.equal(nectaryMat.customProgramCacheKey(), sharedKey);
    assert.equal(capsuleMat.customProgramCacheKey(), sharedKey);
    const compile = (m: ReturnType<typeof createSpecimenMaterial>) => {
      const shader = {
        uniforms: {},
        vertexShader: ShaderLib.physical.vertexShader,
        fragmentShader: ShaderLib.physical.fragmentShader,
      } as unknown as Parameters<typeof m.onBeforeCompile>[0];
      m.onBeforeCompile(shader, {} as WebGLRenderer);
      return shader;
    };
    const sepalShader = compile(sepalMat);
    const nectaryShader = compile(nectaryMat);
    const capsuleShader = compile(capsuleMat);

    const body = sepalShader.uniforms.uPigmentBody?.value as Color;
    assert.ok(body.b > body.r * 1.4, "nigella sepal keeps sky-blue pigment");
    const relief = sepalShader.uniforms.uSpecimenRelief?.value as Vector3;
    assert.ok(relief instanceof Vector3 && relief.x > 0 && relief.z >= 3);
    assert.match(sepalShader.fragmentShader, /fwidth\(nigPhase\)/);
    assert.match(sepalShader.fragmentShader, /fwidth\(nigNecPhase\)/);
    assert.match(sepalShader.fragmentShader, /fwidth\(nigCapPhase\)/);
    assert.equal(sepalShader.uniforms.uSpecimenRegion.value, 0);
    assert.equal(nectaryShader.uniforms.uSpecimenRegion.value, 1);
    assert.equal(capsuleShader.uniforms.uSpecimenRegion.value, 3);
  } finally {
    sepalMat.dispose();
    nectaryMat.dispose();
    capsuleMat.dispose();
    reference.dispose();
  }
});
