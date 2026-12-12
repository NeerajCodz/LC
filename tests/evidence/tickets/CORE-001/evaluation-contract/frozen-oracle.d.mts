/** Types for the source-locked test loader, not a production RNG surface. */
export function hashString(input: string): number;
export function seededRandom(seed: number): () => number;
