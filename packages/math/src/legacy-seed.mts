/** Frozen V1 FNV-1a-style hash over UTF-16 code units, not encoded bytes. */
export function hashLegacySeedV1(seedText: string): number {
  if (typeof seedText !== "string")
    throw new RangeError("seedText: expected a primitive string");
  let word = 0x811c9dc5;
  for (let offset = 0; offset < seedText.length; offset += 1) {
    word = Math.imul(word ^ seedText.charCodeAt(offset), 0x01000193) >>> 0;
  }
  return word;
}

export type LegacySeedStreamV1 = Readonly<{
  next: () => number;
  reset: () => void;
}>;

/** Mutable Mulberry32 state belongs to one stream; reset restores its original seed. */
export function createLegacySeedStreamV1(seed: number): LegacySeedStreamV1 {
  if (typeof seed !== "number" || !Number.isInteger(seed)) {
    throw new RangeError("seed: expected an integer");
  }
  if (seed < 0 || seed > 0xffff_ffff)
    throw new RangeError("seed: expected an unsigned 32-bit seed");
  const initialWord = seed >>> 0;
  let state = initialWord;
  return Object.freeze({
    next: () => {
      state = (state + 0x6d2b79f5) >>> 0;
      const firstMix = Math.imul(state ^ (state >>> 15), state | 1);
      const secondMix =
        firstMix ^
        (firstMix + Math.imul(firstMix ^ (firstMix >>> 7), firstMix | 61));
      const sample = (secondMix ^ (secondMix >>> 14)) >>> 0;
      return sample / 0x1_0000_0000;
    },
    reset: () => {
      state = initialWord;
    },
  });
}
