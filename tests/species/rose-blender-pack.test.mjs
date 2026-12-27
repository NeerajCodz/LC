import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { evaluateRose } from "../../packages/species/src/rose/index.mjs";
import { evaluateRoseStudyDraw } from "../../packages/species/src/rose/study-draw.mjs";

const script = fileURLToPath(
  new URL(
    "../../pipelines/blender/scripts/pack_rose_study.mjs",
    import.meta.url,
  ),
);
const run = (...args) =>
  spawnSync(process.execPath, [script, ...args], { encoding: "utf8" });
const readCorpus = async (directory) => ({
  json: await readFile(join(directory, "scene.json")),
  geometry: await readFile(join(directory, "geometry.bin")),
});

test("packed poses retain physical indices, local attributes and corner UVs", async () => {
  const temporary = await mkdtemp(join(tmpdir(), "rose-pack-"));
  try {
    for (const bloom of [0, 0.5, 1]) {
      const directory = join(temporary, `pose-${bloom}`);
      const result = run("--bloom", String(bloom), "--output", directory);
      assert.equal(result.status, 0, result.stderr);
      const { json, geometry } = await readCorpus(directory);
      const scene = JSON.parse(json);
      const source = evaluateRose({ bloom });
      const draw = evaluateRoseStudyDraw({ bloom });
      assert.equal(scene.format, "lc-rose-blender-study/1");
      assert.equal(scene.seed, 1234);
      assert.equal(scene.bloom, bloom);
      assert.equal(scene.units, "m");
      assert.equal(scene.frame, "RH_Y_UP_Z_FRONT");
      assert.deepEqual(scene.materials, source.materials);
      assert.equal(scene.geometryBytes, geometry.length);
      assert.equal(
        scene.geometrySha256,
        createHash("sha256").update(geometry).digest("hex"),
      );
      assert.equal(scene.organs.length, source.meshes.length);
      let offset = 0;
      for (const [index, organ] of scene.organs.entries()) {
        const mesh = source.meshes[index];
        const chart = draw.meshes[index];
        const node = source.graph.nodes[index];
        assert.equal(organ.id, mesh.id);
        assert.equal(organ.role, mesh.role);
        assert.equal(organ.parent, mesh.parent);
        assert.deepEqual(organ.translation, node.frame.translation);
        assert.deepEqual(organ.attachment, node.attachment);
        assert.equal(organ.lineage, node.lineage);
        assert.deepEqual(organ.symmetry, node.symmetry);
        for (const descriptor of Object.values(organ.buffers)) {
          assert.equal(descriptor.offset, offset);
          offset += descriptor.count * 4;
        }
        const { positions, normals, triangles, chartUv, botanicalUv, pigment } =
          organ.buffers;
        assert.equal(positions.count, mesh.positions.length);
        assert.equal(normals.count, mesh.normals.length);
        assert.equal(triangles.count, mesh.indices.length);
        assert.equal(chartUv.count, mesh.indices.length * 2);
        assert.equal(botanicalUv.count, mesh.indices.length * 2);
        assert.equal(pigment?.count, mesh.colors?.length);
        for (const i of [
          0,
          Math.floor(mesh.positions.length / 6) * 3,
          mesh.positions.length - 3,
        ]) {
          for (let k = 0; k < 3; k++) {
            assert.equal(
              geometry.readFloatLE(positions.offset + (i + k) * 4),
              Math.fround(mesh.positions[i + k] - mesh.anchor[k]),
            );
            assert.equal(
              geometry.readFloatLE(normals.offset + (i + k) * 4),
              mesh.normals[i + k],
            );
            if (pigment)
              assert.equal(
                geometry.readFloatLE(pigment.offset + (i + k) * 4),
                mesh.colors[i + k],
              );
          }
        }
        for (const i of [
          0,
          Math.floor(mesh.indices.length / 2),
          mesh.indices.length - 1,
        ]) {
          const physical = mesh.indices[i];
          const vertex = chart.indices[i];
          assert.equal(chart.physicalVertex[vertex], physical);
          assert.equal(
            geometry.readUInt32LE(triangles.offset + i * 4),
            physical,
          );
          for (let k = 0; k < 2; k++) {
            assert.equal(
              geometry.readFloatLE(chartUv.offset + (i * 2 + k) * 4),
              chart.uv[vertex * 2 + k],
            );
            assert.equal(
              geometry.readFloatLE(botanicalUv.offset + (i * 2 + k) * 4),
              mesh.uv[physical * 2 + k],
            );
          }
        }
      }
      assert.equal(offset, geometry.length);
      const replay = join(temporary, `replay-${bloom}`);
      const repeated = run("--bloom", String(bloom), "--output", replay);
      assert.equal(repeated.status, 0, repeated.stderr);
      const again = await readCorpus(replay);
      assert.deepEqual(again.json, json);
      assert.deepEqual(again.geometry, geometry);
    }
  } finally {
    await rm(temporary, { recursive: true, force: true });
  }
});

test("CLI rejects invalid poses and existing output without replacing it", async () => {
  const temporary = await mkdtemp(join(tmpdir(), "rose-pack-invalid-"));
  try {
    const directory = join(temporary, "existing");
    assert.equal(run("--bloom", "1", "--output", directory).status, 0);
    const before = await readCorpus(directory);
    assert.notEqual(run("--bloom", "0", "--output", directory).status, 0);
    const after = await readCorpus(directory);
    assert.deepEqual(after.json, before.json);
    assert.deepEqual(after.geometry, before.geometry);
    for (const bloom of ["0.25", "NaN", "", "1.0"]) {
      assert.notEqual(
        run("--bloom", bloom, "--output", join(temporary, "invalid")).status,
        0,
      );
    }
    assert.notEqual(run("--bloom", "1").status, 0);
  } finally {
    await rm(temporary, { recursive: true, force: true });
  }
});
