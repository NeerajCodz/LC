/** Frozen authored corolla formulas, not measured botanical units or a full plant. */
export type Point = readonly [number, number, number];
export type Sample = (u: number, v: number, endpoint: 0 | 1) => Point;
export type AuthoredSample = (u: number, v: number, stage: number) => Point;

/** The young flowers use the same form but reach only 0.04 of its authored opening. */
export function corollaSample(
  sample: AuthoredSample,
  young: boolean,
): AuthoredSample {
  return young ? (u, v, stage) => sample(u, v, stage * 0.04) : sample;
}

export const tube: AuthoredSample = (u, v, open) => {
  const angle = u * Math.PI * 2;
  const radius = 0.042 + (0.013 + 0.023 * open) * v;
  return [
    Math.sin(angle) * radius,
    0.008 + 0.043 * v,
    Math.cos(angle) * radius,
  ];
};

export function lobe(index: number): AuthoredSample {
  const angle = (index * Math.PI * 2) / 5;
  const sinA = Math.sin(angle),
    cosA = Math.cos(angle);
  return (u, v, open) => {
    const archOpen = Math.sin((open * Math.PI) / 2);
    const length = 0.262 + (0.112 + 0.012 * Math.sin(index * 1.9)) * archOpen;
    let spineR = 0.054 + 0.02 * archOpen,
      spineY = 0.048,
      phi = 0;
    const ds = (v * length) / 10;
    for (let step = 0; step < 10; step++) {
      const t = ((step + 0.5) / 10) * v;
      const phiBud = 0.25 * Math.cos(Math.PI * t) - 0.13;
      const phiOpen =
        1.48 + 0.65 * t ** 1.15 + 0.05 * Math.sin(index * 2.3) * t;
      phi = phiBud * (1 - archOpen) + phiOpen * archOpen;
      spineR += Math.sin(phi) * ds;
      spineY += Math.cos(phi) * ds;
    }
    const across = 2 * u - 1;
    const shoulder = Math.sin(Math.PI * Math.pow(v, 0.62)) ** 0.72;
    const acumen = 1 - 0.25 * Math.max(0, (v - 0.35) / 0.65);
    const openHalfWidth = 0.04 * (1 - v) + 0.118 * shoulder * acumen + 0.003;
    const budHalfWidth =
      0.024 * (1 - v) + 0.026 * Math.sin(Math.PI * v) ** 0.7 + 0.003;
    const halfWidth = budHalfWidth * (1 - open) + openHalfWidth * open;
    const widthOffset = across * halfWidth;
    const midrib = 0.011 * (1 - across * across) * Math.sin(Math.PI * v);
    const budCup =
      -0.009 * across * across * Math.sin(Math.PI * v) * (1 - open);
    const revolute = -0.008 * across * across * Math.sin(Math.PI * v) * open;
    const normalOffset = midrib + budCup + revolute;
    const r = spineR + Math.cos(phi) * normalOffset;
    const y = spineY - Math.sin(phi) * normalOffset;
    return [sinA * r + cosA * widthOffset, y, cosA * r - sinA * widthOffset];
  };
}
