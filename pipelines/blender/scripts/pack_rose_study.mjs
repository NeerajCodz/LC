import { createHash } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import {
  evaluateRose,
  evaluateRoseFixedBasalRims,
} from "../../../packages/species/src/rose/index.mjs";
import { evaluateRoseStudyDraw } from "../../../packages/species/src/rose/study-draw.mjs";

function argumentsForStudy(args) {
  if (
    (args.length !== 4 &&
      (args.length !== 5 || args[4] !== "--fixed-basal-rims")) ||
    args[0] !== "--bloom" ||
    args[2] !== "--output" ||
    !["0", "0.5", "1"].includes(args[1]) ||
    !args[3]
  ) {
    throw new Error(
      "Usage: pack_rose_study.mjs --bloom <0|0.5|1> --output <new-directory> [--fixed-basal-rims]",
    );
  }
  return {
    bloom: Number(args[1]),
    output: args[3],
    fixedBasalRims: args.length === 5,
  };
}

async function main() {
  const { bloom, output, fixedBasalRims } = argumentsForStudy(
    process.argv.slice(2),
  );
  const evaluate = fixedBasalRims ? evaluateRoseFixedBasalRims : evaluateRose;
  const source = evaluate({ seed: 1234, bloom });
  const draw = evaluateRoseStudyDraw({ seed: 1234, bloom });
  const drawings = new Map(draw.meshes.map((mesh) => [mesh.id, mesh]));
  const nodes = new Map(source.graph.nodes.map((node) => [node.id, node]));
  const chunks = [];
  let offset = 0;

  function pack(count, write) {
    const bytes = Buffer.allocUnsafe(count * 4);
    for (let i = 0; i < count; i++) write(bytes, i);
    const descriptor = { offset, count };
    offset += bytes.length;
    chunks.push(bytes);
    return descriptor;
  }
  function floats(values) {
    return pack(values.length, (bytes, i) =>
      bytes.writeFloatLE(values[i], i * 4),
    );
  }
  function integers(values) {
    return pack(values.length, (bytes, i) =>
      bytes.writeUInt32LE(values[i], i * 4),
    );
  }

  const organs = source.meshes.map((mesh) => {
    const chart = drawings.get(mesh.id);
    const node = nodes.get(mesh.id);
    if (!chart || !node || chart.indices.length !== mesh.indices.length) {
      throw new Error(`Missing draw or graph correspondence for ${mesh.id}`);
    }
    const local = new Float32Array(mesh.positions.length);
    for (let i = 0; i < local.length; i++)
      local[i] = mesh.positions[i] - mesh.anchor[i % 3];
    const chartUv = new Float32Array(mesh.indices.length * 2);
    const botanicalUv = new Float32Array(mesh.indices.length * 2);
    for (let i = 0; i < mesh.indices.length; i++) {
      const physical = mesh.indices[i];
      const vertex = chart.indices[i];
      if (chart.physicalVertex[vertex] !== physical) {
        throw new Error(`Physical corner mismatch for ${mesh.id} at ${i}`);
      }
      chartUv[i * 2] = chart.uv[vertex * 2];
      chartUv[i * 2 + 1] = chart.uv[vertex * 2 + 1];
      botanicalUv[i * 2] = mesh.uv[physical * 2];
      botanicalUv[i * 2 + 1] = mesh.uv[physical * 2 + 1];
    }
    const buffers = {
      positions: floats(local),
      normals: floats(mesh.normals),
      triangles: integers(mesh.indices),
      chartUv: floats(chartUv),
      botanicalUv: floats(botanicalUv),
      ...(mesh.colors ? { pigment: floats(mesh.colors) } : {}),
    };
    return {
      id: mesh.id,
      role: mesh.role,
      parent: mesh.parent,
      translation: node.frame.translation,
      attachment: node.attachment,
      lineage: fixedBasalRims
        ? node.lineage +
          (mesh.role === "collar"
            ? "; fitted collar insertion band (revision 2)"
            : mesh.role === "petal" || mesh.role === "sepal"
              ? "; fixed basal rims from bloom 0.5 (revision 2)"
              : "")
        : node.lineage,
      ...(node.symmetry ? { symmetry: node.symmetry } : {}),
      buffers,
    };
  });
  const geometry = Buffer.concat(chunks, offset);
  const scene = {
    format: "lc-rose-blender-study/1",
    seed: source.seed,
    bloom: source.bloom,
    units: source.units,
    frame: source.frame,
    geometrySha256: createHash("sha256").update(geometry).digest("hex"),
    geometryBytes: geometry.length,
    materials: source.materials,
    organs,
  };
  await mkdir(output);
  await writeFile(join(output, "scene.json"), JSON.stringify(scene) + "\n");
  await writeFile(join(output, "geometry.bin"), geometry);
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
