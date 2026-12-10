import {
  readBinaryTriangleSnapshot,
  type BinaryTriangleDescriptor,
  type BinaryVector3,
} from "../../src/binary/index.mjs";

// Compile-only consumer assertions. Never executed with this empty input.
async function consume(json: string, bytes: Uint8Array): Promise<void> {
  const snapshot = await readBinaryTriangleSnapshot(json, bytes);
  const descriptor: BinaryTriangleDescriptor = snapshot.descriptor;
  const position: BinaryVector3 = snapshot.getVertex(0).position;
  const triangle: readonly [number, number, number] = snapshot.getTriangle(0);
  const unitBasis: "synthetic-test-input-not-measured" =
    descriptor.coordinates.unitBasis;
  void triangle;
  void unitBasis;
  // @ts-expect-error Vertex tuples must not expose mutable storage.
  position[0] = 20;
  // @ts-expect-error Nested layout metadata is readonly.
  descriptor.attributes.position.byteStride = 4;
  // @ts-expect-error The snapshot has no mutable buffer escape hatch.
  snapshot.bytes.fill(0);
  // @ts-expect-error The parser intentionally accepts raw JSON, not arbitrary objects.
  await readBinaryTriangleSnapshot(descriptor, bytes);
  // @ts-expect-error Vertex access must not coerce a string index.
  snapshot.getVertex("0");
}
void consume;
