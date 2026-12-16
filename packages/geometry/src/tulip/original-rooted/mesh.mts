import { sub, cross, length, type Vec } from "./frame.mjs";
type Triangle = [number, number, number];
export interface JoinEdge {
  insertedFace: string;
  retainedFace: string;
}
type Side = { a: number; b: number; f: number };
const sideKey = (a: number, b: number) => a * 65536 + b;

export class TulipSurface {
  readonly vertices: Vec[] = [];
  readonly triangles: Triangle[] = [];
  readonly vertexIds: string[] = [];
  readonly vertexOwners: string[] = [];
  readonly faceIds: string[] = [];
  readonly faceOwners: string[] = [];
  vertex(owner: string, id: string, p: Vec) {
    if (
      this.vertices.length >= 65535 ||
      p.some((a) => !Number.isFinite(a) || !Number.isFinite(Math.fround(a)))
    )
      throw new RangeError("Tulip exceeds finite Uint16 output");
    this.vertices.push(p);
    this.vertexOwners.push(owner);
    return this.vertexIds.push(owner + "/v/" + id) - 1;
  }
  face(
    owner: string,
    id: string,
    a: number,
    b: number,
    c: number,
    flip = false,
  ) {
    if (
      a === b ||
      b === c ||
      c === a ||
      ![a, b, c].every(
        (i) => Number.isInteger(i) && i >= 0 && i < this.vertices.length,
      )
    )
      throw new Error("invalid Tulip face " + id);
    this.triangles.push(flip ? [a, c, b] : [a, b, c]);
    this.faceOwners.push(owner);
    return this.faceIds.push(owner + "/f/" + id) - 1;
  }
  private grade(a: number, b: number, c: number) {
    const A = this.vertices[a],
      B = this.vertices[b],
      C = this.vertices[c],
      x = sub(B, A),
      y = sub(C, B),
      z = sub(A, C);
    const p = length(x),
      q = length(y),
      r = length(z);
    return length(cross(x, y)) / Math.max(p * q, q * r, r * p);
  }
  quad(
    owner: string,
    id: string,
    a: number,
    b: number,
    c: number,
    d: number,
    flip = false,
  ) {
    const g = Math.min(this.grade(a, b, c), this.grade(a, c, d));
    const h = Math.min(this.grade(a, b, d), this.grade(b, c, d));
    return g >= h
      ? [
          this.face(owner, id + "/a", a, b, c, flip),
          this.face(owner, id + "/b", a, c, d, flip),
        ]
      : [
          this.face(owner, id + "/a", a, b, d, flip),
          this.face(owner, id + "/b", b, c, d, flip),
        ];
  }
  band(owner: string, id: string, a: number[], b: number[], flip = false) {
    const A = a.length,
      B = b.length;
    const p = (i: number) => a[i % A],
      q = (j: number) => b[j % B];
    if (A === B) {
      for (let j = 0; j < A; j++)
        this.quad(owner, id + "/" + j, p(j), p(j + 1), q(j + 1), q(j), flip);
      return;
    }
    // Maximize the smallest actual triangle under a short phase leash.
    // This connects decreasing near-tip sections without a single long fan.
    const gain = Array.from({ length: A + 1 }, () =>
      new Float64Array(B + 1).fill(-1),
    );
    const step = Array.from({ length: A + 1 }, () => new Uint8Array(B + 1));
    gain[A][B] = Infinity;
    for (let i = A; i >= 0; i--)
      for (let j = B; j >= 0; j--) {
        if (i === A && j === B) continue;
        if (Math.abs(i / A - j / B) > 2 / Math.min(A, B)) continue;
        const x =
          i < A
            ? Math.min(this.grade(p(i), p(i + 1), q(j)), gain[i + 1][j])
            : -1;
        const y =
          j < B
            ? Math.min(this.grade(p(i), q(j + 1), q(j)), gain[i][j + 1])
            : -1;
        gain[i][j] = Math.max(x, y);
        step[i][j] = x >= y ? 1 : 0;
      }
    if (!(gain[0][0] > 0))
      throw new Error("non-positive Tulip tip zipper " + id);
    let i = 0,
      j = 0,
      k = 0;
    while (i < A || j < B) {
      if (step[i][j]) {
        this.face(owner, id + "/" + k++, p(i), p(i + 1), q(j), flip);
        i++;
      } else {
        this.face(owner, id + "/" + k++, p(i), q(j + 1), q(j), flip);
        j++;
      }
    }
  }
  incidence() {
    const directed = new Map<number, Side>();
    for (const [f, tri] of this.triangles.entries())
      for (let k = 0; k < 3; k++) {
        const a = tri[k],
          b = tri[(k + 1) % 3],
          key = sideKey(a, b);
        if (directed.has(key)) throw new Error("duplicate directed Tulip edge");
        directed.set(key, { a, b, f });
      }
    for (const { a, b } of directed.values())
      if (!directed.has(sideKey(b, a))) throw new Error("unpaired Tulip edge");
    return directed;
  }
  joined(
    rim: number[],
    edges: Map<number, Side>,
    hasPatch: (f: number) => boolean,
  ): JoinEdge[] {
    return rim.map((a, i) => {
      const b = rim[(i + 1) % rim.length],
        own = edges.get(sideKey(a, b)),
        other = edges.get(sideKey(b, a));
      if (!own || !other || !hasPatch(own.f) || hasPatch(other.f))
        throw new Error("wrong physical Tulip seam");
      return {
        insertedFace: this.faceIds[own.f],
        retainedFace: this.faceIds[other.f],
      };
    });
  }
  patchRim(
    faces: number[],
    edges: Map<number, Side>,
  ): { rim: number[]; edges: JoinEdge[] } {
    const keep = new Set(faces),
      walk = new Map<number, number>();
    for (const f of faces) {
      const t = this.triangles[f];
      for (const [k, a] of t.entries()) {
        const b = t[(k + 1) % 3],
          other = edges.get(sideKey(b, a));
        if (!other) throw new Error("apical opening is not closed");
        if (keep.has(other.f)) continue;
        if (walk.has(a)) throw new Error("branched apical slot");
        walk.set(a, b);
      }
    }
    const start = walk.keys().next().value;
    if (start === undefined) throw new Error("empty apical slot");
    const rim = [start];
    for (let k = 1; k <= walk.size; k++) {
      const b = walk.get(rim.at(-1)!);
      if (b === undefined || (b === start) !== (k === walk.size))
        throw new Error("noncyclic apical slot");
      if (b !== start) rim.push(b);
    }
    return { rim, edges: this.joined(rim, edges, (f) => keep.has(f)) };
  }
  finish() {
    if (
      new Set(this.vertexIds).size !== this.vertexIds.length ||
      new Set(this.faceIds).size !== this.faceIds.length ||
      new Set(this.triangles.flat()).size !== this.vertices.length
    )
      throw new Error("duplicate or inactive Tulip identifier");
    const referencePosition = Float64Array.from(this.vertices.flat());
    return {
      index: Uint16Array.from(this.triangles.flat()),
      referencePosition,
      position: new Float32Array(referencePosition),
      vertexIds: this.vertexIds.slice(),
      vertexOwners: this.vertexOwners.slice(),
      faceIds: this.faceIds.slice(),
      faceOwners: this.faceOwners.slice(),
    };
  }
}
