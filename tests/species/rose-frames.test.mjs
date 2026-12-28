import { test } from "node:test";
import assert from "node:assert/strict";
import { parseOrganGraph } from "../../packages/core/src/index.ts";
import { evaluateRose } from "../../packages/species/src/rose/index.mjs";
import {
  evaluateRosePose,
  inspectRoseChart,
  reconstructRosePose,
} from "../../packages/species/src/rose/frames.mts";

const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-12, `${a} vs ${b}`);

test("all three poses reconstruct the authored world buffers by ID, not by order", () => {
  let baseline;
  for (const bloom of [0, 0.5, 1]) {
    const source = evaluateRose({ bloom });
    const pose = evaluateRosePose({ bloom });
    assert.equal(pose.seed, 1234);
    assert.equal(pose.bloom, bloom);
    assert.equal(pose.frame, "RH_Y_UP_Z_FRONT");
    assert.equal(pose.units, "m");
    assert.deepEqual(pose.crownBase, [0, 0.238, 0]);
    assert.deepEqual(pose.axis, source.axis);
    const graph = parseOrganGraph(pose.graph);
    baseline ??= graph;
    assert.deepEqual(graph, baseline);
    assert.deepEqual(graph, parseOrganGraph(source.graph));
    const organs = new Map(pose.organs.map((o) => [o.id, o]));
    assert.equal(organs.size, 67);
    const world = reconstructRosePose({
      ...pose,
      organs: pose.organs.toReversed(),
      graph: { ...pose.graph, nodes: pose.graph.nodes.toReversed() },
    });
    assert.equal(world.size, 67);
    for (const mesh of source.meshes) {
      const o = organs.get(mesh.id);
      assert.equal(o.role, mesh.role);
      assert.equal(o.parent, mesh.parent);
      assert.equal(o.bloom, bloom);
      assert.deepEqual(o.worldAnchor, mesh.anchor);
      assert.deepEqual(o.frame.rotationXYZW, [0, 0, 0, 1]);
      assert.deepEqual(o.frame.translation, mesh.parentTranslation);
      assert.ok(o.localPositions instanceof Float64Array);
      for (let k = 0; k < mesh.positions.length; k++) {
        assert.equal(
          o.localPositions[k],
          mesh.positions[k] - mesh.anchor[k % 3],
        );
      }
      assert.deepEqual(world.get(mesh.id), mesh.positions);
    }
    // These are unresolved source defects, not UV acceptance thresholds.
    assert.deepEqual(pose.charts, {
      zeroAreaFaces: 20404,
      directedUWraps: 2112,
    });
  }
});

test("attachment pins distinguish stem insertion, blade root and tilted collar", () => {
  const pose = evaluateRosePose();
  const nodes = new Map(pose.graph.nodes.map((n) => [n.id, n]));
  const root = nodes.get("vcavqwu");
  assert.equal(root.parent, null);
  assert.equal(root.attachment, null);
  assert.deepEqual(root.frame.translation, [0, 0, 0]);
  const collar = nodes.get("hwlptqr");
  assert.deepEqual(collar.frame.translation, [0, 0.238, 0]);
  assert.equal(collar.parent, root.id);
  assert.equal(collar.attachment.axialFraction, 1);
  for (const [id, t, az, blades] of [
    ["wyxlsqc", 0.27, 2.75, "qrfamdn ebtndoq gckplws nxqrwha ytshqar"],
    ["jvfkscr", 0.465, -0.24, "ypkhdbr rzgucqh fajyomw optudie zcmyqvd"],
    ["bdvlksa", 0.69, 3.86, "gvyftzu lxnotvi wurodix mfyckew izctnqo"],
  ]) {
    const n = nodes.get(id);
    close(n.frame.translation[1], t * 0.238);
    close(n.attachment.axialFraction, t);
    close(
      n.attachment.azimuthRad,
      Math.PI / 2 - az - 0.057 * Math.sin(1234 * 0.712391),
    );
    for (const [i, key] of blades.split(" ").entries()) {
      const blade = nodes.get(key);
      assert.equal(blade.parent, id);
      assert.equal(blade.attachment.carrier, id);
      close(blade.attachment.axialFraction, [0.3, 0.34, 0.68, 0.72, 1][i]);
    }
  }
  // Keep the authored identity-to-whorl mapping pinned independently of the
  // mesh order. A valid parser graph alone cannot detect a swapped owner.
  for (const [group, ids] of [
    ["wzztqwb", "whnpxwx udjjjqy qwnubrf jawelwp rpfhogx"],
    ["lgbqrla", "hmgrasv lclqwze ooycvut pnltnwj strykfj wrgptou ytbaagc"],
    [
      "ftsmchj",
      "viiwvsm knxqsva prdyjka awtyljp zjlrflf fcxhqtv kqolfsf zhrlwkw",
    ],
    ["zexgshv", "fbpqjze vjmggob ruqqydu rjtsckt scvllob allqlpp yunwdji"],
    [
      "smtrrrp",
      "wgisjjn wowbsxf qtxciug yyipxis zygygdb vccnlrn jctptzf ykhhtrt",
    ],
    ["gzjaoxn", "oujbkxl bgagstb eflpyqy qjpxvgn eusqoin kmigbup ewdkrbs"],
    ["ftycvmo", "dduvltr pxmbzik odwmvxh sqgkgtk ynaipit"],
  ]) {
    for (const [member, id] of ids.split(" ").entries()) {
      const node = nodes.get(id);
      assert.equal(node.role, group === "wzztqwb" ? "sepal" : "petal");
      assert.deepEqual(node.symmetry, { group, member });
    }
  }
  for (const n of nodes.values()) {
    if (!["petal", "sepal"].includes(n.role)) continue;
    assert.equal(n.parent, collar.id);
    assert.equal(n.attachment.carrier, collar.id);
    const [x, y, z] = n.frame.translation;
    const h =
      x * Math.cos(0.44) * Math.sin(0.083) +
      y * Math.cos(0.44) * Math.cos(0.083) +
      z * Math.sin(0.44);
    close(n.attachment.axialFraction, (h + 0.0117) / 0.0136);
    close(n.attachment.azimuthRad, Math.atan2(x, z));
  }
});

test("reject missing, duplicate, stale, reparented, re-tilted or mixed-pose data", () => {
  const pose = evaluateRosePose({ bloom: 0 });
  const other = evaluateRosePose({ bloom: 0.5 });
  const petal = (p) => p.organs.find((o) => o.id === "hmgrasv");
  const node = (p) => p.graph.nodes.find((n) => n.id === "hmgrasv");
  for (const [label, mutate] of [
    ["missing", (p) => p.organs.pop()],
    [
      "duplicate",
      (p) => {
        p.organs[0] = p.organs[1];
      },
    ],
    [
      "stale ID",
      (p) => {
        petal(p).id = node(p).id = "old-petal";
      },
    ],
    ["graph hole", (p) => p.graph.nodes.pop()],
    [
      "duplicate graph ID",
      (p) => {
        p.graph.nodes[0] = p.graph.nodes[1];
      },
    ],
    [
      "mixed owner",
      (p) => {
        petal(p).localPositions = p.organs.find(
          (o) => o.id === "wrgptou",
        ).localPositions;
      },
    ],
    [
      "wrong parent",
      (p) => {
        node(p).parent = petal(p).parent = "vcavqwu";
      },
    ],
    [
      "wrong carrier",
      (p) => {
        node(p).attachment.carrier = "wyxlsqc";
      },
    ],
    [
      "axial slip",
      (p) => {
        node(p).attachment.axialFraction -= 0.01;
      },
    ],
    [
      "owner",
      (p) => {
        node(p).symmetry.member++;
      },
    ],
    [
      "world drift",
      (p) => {
        petal(p).worldAnchor[0] += 0.0001;
      },
    ],
    [
      "local drift",
      (p) => {
        node(p).frame.translation[1] += 0.0001;
      },
    ],
    [
      "double tilt",
      (p) => {
        node(p).frame.rotationXYZW = [Math.sin(0.22), 0, 0, Math.cos(0.22)];
      },
    ],
    [
      "unit",
      (p) => {
        p.units = "mm";
      },
    ],
    [
      "graph unit",
      (p) => {
        p.graph.units.length = "mm";
      },
    ],
    [
      "mixed stage",
      (p) => {
        petal(p).bloom = 0.5;
      },
    ],
    [
      "mixed geometry",
      (p) => {
        petal(p).localPositions = petal(other).localPositions;
      },
    ],
    [
      "bad chart report",
      (p) => {
        p.charts.zeroAreaFaces = 0;
      },
    ],
  ]) {
    const copy = structuredClone(pose);
    mutate(copy);
    assert.throws(() => reconstructRosePose(copy), /rose/i, label);
  }
  for (const options of [
    { seed: 1 },
    { bloom: 0.25 },
    { bloom: "0.5" },
    { bloom: NaN },
  ])
    assert.throws(() => evaluateRosePose(options), RangeError);
});

test("chart diagnostics distinguish zero determinants, crossing edges and invalid buffers", () => {
  const chart = (uv, indices = [0, 1, 2]) =>
    inspectRoseChart(Float32Array.from(uv), Uint32Array.from(indices));
  assert.deepEqual(chart([0, 0, 0.5, 0, 0, 1]), {
    zeroAreaFaces: 0,
    directedUWraps: 0,
  });
  assert.deepEqual(chart([0, 0, 0.25, 0, 0.5, 0]), {
    zeroAreaFaces: 1,
    directedUWraps: 0,
  });
  assert.deepEqual(chart([0, 0, 1, 0, 0, 1]), {
    zeroAreaFaces: 0,
    directedUWraps: 2,
  });
  for (const invalid of [
    () => chart([0, 0, NaN, 0, 0, 1]),
    () => chart([0, 0, -0.2, 0, 0, 1]),
    () => chart([0, 0, 1, 0, 0, 1], [0, 1, 3]),
    () => chart([0, 0, 1, 0, 0, 1], [0, 1]),
    () => chart([0, 0, 1, 0, 0, 1], [0, 0, 1]),
    () => chart([0, 0, 1, 0, 0]),
  ])
    assert.throws(invalid, /chart/i);
});
