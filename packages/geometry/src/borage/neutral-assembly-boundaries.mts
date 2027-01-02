import { borageFrames } from "./legacy-corolla-preview/cyme.mjs";
import { buildBorageUpperCymeOriginalVariant } from "./upper-cyme-original-variant/index.mjs";

type Mesh = ReturnType<typeof buildBorageUpperCymeOriginalVariant>;
type Rim = readonly number[];
type Port = { center: number; rim: Rim };
type HalfEdge = { face: number; opposite: number };
type Edge = { forward?: HalfEdge; reverse?: HalfEdge };

// Index only the edges of the requested rims, not the entire mesh. Both sides
// must use the same vertex indices; coincidence is not evidence of a weld.
function retainRims(mesh: Mesh, rims: readonly Rim[]) {
  const width = mesh.vertexIds.length;
  const key = (a: number, b: number) => (a < b ? a * width + b : b * width + a);
  const edges = new Map<number, Edge>();
  for (const rim of rims)
    for (const [i, a] of rim.entries())
      edges.set(key(a, rim[(i + 1) % rim.length]), {});
  for (let f = 0; f < mesh.faceIds.length; f++) {
    for (let i = 0; i < 3; i++) {
      const a = mesh.index[3 * f + i];
      const b = mesh.index[3 * f + ((i + 1) % 3)];
      const edge = edges.get(key(a, b));
      if (!edge) continue;
      const direction = a < b ? "forward" : "reverse";
      if (edge[direction]) throw new Error("Nonmanifold Borage attachment rim");
      edge[direction] = {
        face: f,
        opposite: mesh.index[3 * f + ((i + 2) % 3)],
      };
    }
  }

  function boundary(rim: Rim, fromOwner: string, capCenter?: number) {
    let toOwner: string | undefined;
    const edgeFaces = rim.map((a, i) => {
      const { forward, reverse } = edges.get(
        key(a, rim[(i + 1) % rim.length]),
      )!;
      if (!forward || !reverse) throw new Error("Open Borage attachment rim");
      const swap =
        capCenter === undefined
          ? mesh.faceOwners[forward.face] !== fromOwner
          : forward.opposite === capCenter;
      const from = swap ? reverse : forward;
      const to = swap ? forward : reverse;
      const owner = mesh.faceOwners[to.face];
      if (
        mesh.faceOwners[from.face] !== fromOwner ||
        (toOwner !== undefined && owner !== toOwner) ||
        (capCenter === undefined
          ? owner === fromOwner
          : owner !== fromOwner ||
            from.opposite === capCenter ||
            to.opposite !== capCenter)
      )
        throw new Error("Wrong Borage attachment rim sides");
      toOwner = owner;
      return {
        fromFaceId: mesh.faceIds[from.face],
        toFaceId: mesh.faceIds[to.face],
      };
    });
    if (toOwner === undefined) throw new Error("Empty Borage attachment rim");
    return {
      fromOwner,
      toOwner,
      rimVertexIds: rim.map((v) => mesh.vertexIds[v]),
      edgeFaces,
    };
  }

  return {
    weld: (rim: Rim, fromOwner: string) => ({
      kind: "weld" as const,
      ...boundary(rim, fromOwner),
    }),
    proofCap: ({ center, rim }: Port) => ({
      kind: "proof-cap" as const,
      centerVertexId: mesh.vertexIds[center],
      ...boundary(rim, mesh.vertexOwners[center], center),
    }),
  };
}

/** Indexed original carrier walls, with root and tip lineage from the local
 * frozen preview frames. The authored shoot and collars are not legacy tissue
 * matches. Proof caps are cuts, not roots or flowers. No SI conversion, motion,
 * external input, or full-plant parity is implied. */
export function buildBorageNeutralAssemblyBoundaries() {
  const mesh = buildBorageUpperCymeOriginalVariant();
  const { axis, bracts, clusters, pedicels } = borageFrames();
  const { basalLeaf: leaf, ports } = mesh;
  const carriers = [
    mesh,
    mesh.secondFork,
    ...mesh.middleCyme.branches,
    ...mesh.upperCyme.branches,
  ];
  const tips = [
    { mount: mesh.calyx.rim },
    { mount: mesh.secondPerianth.mountRim },
    { mount: mesh.thirdPerianth.mountRim },
    { cap: ports.fourth },
    { cap: ports.fifth },
    { cap: ports.sixth },
  ] as const;
  const bladeRim = leaf.bladeRings[0];
  const { weld, proofCap } = retainRims(mesh, [
    ports.base.rim,
    ports.terminal.rim,
    leaf.cymeRim,
    leaf.nodeRim,
    leaf.throat,
    bladeRim,
    ...carriers.flatMap(({ mouth, throat }) => [mouth, throat]),
    ...tips.map((tip) => ("mount" in tip ? tip.mount : tip.cap.rim)),
  ]);
  const cymeBase = weld(leaf.cymeRim, axis.id);
  const leafNode = weld(leaf.nodeRim, cymeBase.toOwner);
  const petioleRoot = weld(leaf.throat, leafNode.toOwner);
  return {
    mesh,
    provenance: {
      sourceFrames: "local-frozen-preview" as const,
      carrierGeometry: mesh.upperCyme.variant,
    },
    axis: {
      source: axis,
      sourceCluster: clusters[0],
      terminal: proofCap(ports.terminal),
    },
    basalShoot: {
      cymeBase,
      proximal: proofCap(ports.base),
      nodeCenter: leaf.nodeCenter,
      leafNode,
      petioleRoot,
      bladeRoot: weld(bladeRim, petioleRoot.toOwner),
    },
    branches: carriers.map(({ root, mouth, throat, tipClusterId }, i) => {
      const sourceStem = pedicels.find(
        (stem) => stem.tipClusterId === tipClusterId,
      );
      const sourceTip = clusters.find((cluster) => cluster.id === tipClusterId);
      if (!sourceStem || !sourceTip)
        throw new Error("Missing Borage carrier lineage");
      const inlet = weld(mouth, axis.id);
      const end = tips[i];
      return {
        sourceStem,
        sourceTip,
        root,
        mouth: inlet,
        throat: weld(throat, inlet.toOwner),
        distal:
          "mount" in end ? weld(end.mount, sourceStem.id) : proofCap(end.cap),
      };
    }),
    // These are retained source paths at coincident root stations, not
    // indexed bract tissue or attachments to the pedicel collars.
    bracts: { kind: "source-paths-only" as const, paths: bracts },
  };
}
