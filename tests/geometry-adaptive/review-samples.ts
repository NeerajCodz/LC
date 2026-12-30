import assert from "node:assert/strict";
import {
  checkGrid,
  emit,
  makeGrid,
  verifyStage,
  type Grid,
  type Stage,
} from "./grid";
import { protocol } from "./measure";
import { fixtures, holdout } from "./source";

type ReviewFrame = {
  lo: readonly number[];
  hi: readonly number[];
  pixelsPerSourceUnit: number;
};

type ReviewMode = {
  topology: { digest: string };
  checks: readonly { t: number; positionSha256: string }[];
};

type ReviewReport = ReviewFrame & {
  id: string;
  uniform: ReviewMode;
  adaptive: ReviewMode;
  equalBudget: {
    uniform: ReviewMode;
    uniformRows: number;
    reusesOriginal: boolean;
  };
};

const poses = [
  ["Closed (0)", 0],
  ["Partial (1/2)", 0.5],
  ["Open (1)", 1],
  ["Held-out direct (5/16)", holdout],
] as const;
const views = [
  ["XY", 0],
  ["ZY", 2],
] as const;

// Use the scorer's shared frame; downscale all 1024 px views uniformly for
// the contact sheet. SVG points are visual aids, not error measurements.
const panel = 320;
const margin = 16;
const stride = panel + margin;
const width = 3 * stride + margin;
const fixtureHeight = 60 + poses.length * views.length * (stride + 16);

function wireframe(
  indices: Grid["indices"],
  positions: Stage["xyz"],
  frame: ReviewFrame,
  horizontal: 0 | 2,
) {
  const scale = frame.pixelsPerSourceUnit * (panel / protocol.pixels);
  const cx = (frame.lo[horizontal] + frame.hi[horizontal]) / 2,
    cy = (frame.lo[1] + frame.hi[1]) / 2;
  const points = positions.map(
    (p) =>
      `${(panel / 2 + (p[horizontal] - cx) * scale).toFixed(2)} ${(panel / 2 - (p[1] - cy) * scale).toFixed(2)}`,
  );
  const triangles = [];
  for (let i = 0; i < indices.length; i += 3)
    triangles.push(
      `M${points[indices[i]]}L${points[indices[i + 1]]} ${points[indices[i + 2]]}Z`,
    );
  return triangles.join("");
}

export function reviewSamples(reports: readonly ReviewReport[]) {
  const height = 64 + reports.length * fixtureHeight;
  const out = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">`,
    "<title>GEO-006 sampled organ midsurfaces</title>",
    "<desc>Local orthographic wireframes of the scored triangle meshes. No depth occlusion, thickness, assembly or rendered fidelity claim.</desc>",
    "<style>text{font:14px sans-serif;fill:#16263a}.heading{font-weight:bold;font-size:16px}.panel{fill:white;stroke:#b8c3cf}path{fill:none;stroke:#27486b;stroke-width:.5}</style>",
    '<rect width="100%" height="100%" fill="#eef2f6"/>',
    '<text x="16" y="28" class="heading">GEO-006: sampled organ midsurfaces</text>',
    '<text x="16" y="50">Orthographic XY / ZY, common framing within each fixture; all triangle edges shown.</text>',
  ];
  for (const [i, surface] of fixtures.entries()) {
    const report = reports[i];
    assert.equal(report.id, surface.id);
    function sample(mode: ReviewMode, adaptive: boolean, rows: number) {
      const grid = makeGrid(surface, adaptive, rows);
      const topology = checkGrid(surface, grid, rows);
      assert.equal(topology.digest, mode.topology.digest, "review topology");
      const frames = poses.map(([, t]) => {
        const mesh = emit(surface, grid, t);
        const { positionSha256 } = verifyStage(
          surface,
          grid,
          topology,
          mesh,
          t,
        );
        assert.equal(
          positionSha256,
          mode.checks.find((scored) => scored.t === t)?.positionSha256,
          "review positions",
        );
        return { mesh, positionSha256 };
      });
      return { grid, frames };
    }

    const uniform = sample(report.uniform, false, surface.rows);
    const adaptive = sample(report.adaptive, true, surface.rows);
    const budget = report.equalBudget.reusesOriginal
      ? uniform
      : sample(
          report.equalBudget.uniform,
          false,
          report.equalBudget.uniformRows,
        );
    const columns = [
      ["Uniform (equal output)", uniform],
      ["Adaptive (both comparisons)", adaptive],
      ["Uniform (shared work cap)", budget],
    ] as const;
    const top = 64 + i * fixtureHeight;
    out.push(
      `<text x="${margin}" y="${top + 24}" class="heading">${surface.id}</text>`,
    );
    for (const [j, [title, { grid, frames }]] of columns.entries()) {
      const x = margin + j * stride;
      const reuse = j === 2 && budget === uniform ? "; reused" : "";
      out.push(
        `<text x="${x}" y="${top + 46}">${title} — ${grid.v.length - 1} V segments${reuse}</text>`,
      );
      for (const [k, [label]] of poses.entries()) {
        const { mesh, positionSha256 } = frames[k];
        for (const [v, [view, axis]] of views.entries()) {
          const y = top + 60 + (k * views.length + v) * (stride + 16);
          out.push(
            `<text x="${x}" y="${y + 14}">${label} · ${view}</text>`,
            `<g transform="translate(${x} ${y + 21})">`,
            `<title>${surface.id} — ${title} — ${label} — ${view}</title>`,
            `<rect class="panel" width="${panel}" height="${panel}"/>`,
            `<path data-topology-sha256="${mesh.topology}" data-position-sha256="${positionSha256}" d="${wireframe(grid.indices, mesh.xyz, report, axis)}"/>`,
            "</g>",
          );
        }
      }
    }
  }
  return out.join("\n") + "\n</svg>\n";
}
