/** Mesh profiles in uncalibrated authored R, not cultivar dimensions. */
type Station = [h: number, r: number, groove: number, dx: number, dy: number];
const stations: Station[] = [
  [0.126, 0.06, 0.0014, 0.0003, -0.0002],
  [0.149, 0.064, 0.0035, 0.0007, -0.0004],
  [0.17, 0.071, 0.0059, 0.0012, -0.0007],
  [0.213, 0.0775, 0.0079, 0.0016, -0.001],
  [0.259, 0.074, 0.0068, 0.0021, -0.0013],
  [0.296, 0.06, 0.0044, 0.0027, -0.0018],
  [0.336, 0.041, 0.0023, 0.0035, -0.0023],
  [0.367, 0.032, 0.0012, 0.0042, -0.0028],
  [0.42, 0.0285, 0.0009, 0.0057, -0.0035],
  [0.465, 0.027, 0.001, 0.0058, -0.0037],
  [0.492, 0.029, 0.0016, 0.0048, -0.0029],
  [0.509, 0.0356, 0.0024, 0.0032, -0.0021],
];
function slope(a: Station, b: Station, k: number) {
  return (b[k] - a[k]) / (b[0] - a[0]);
}
function derivative(i: number, k: number) {
  if (i === 0) return slope(stations[0], stations[1], k);
  if (i === stations.length - 1) return slope(stations[i - 1], stations[i], k);
  const a = slope(stations[i - 1], stations[i], k),
    b = slope(stations[i], stations[i + 1], k);
  return a * b <= 0 ? 0 : (2 * a * b) / (a + b);
}
export function meridian() {
  const out: Station[] = [[...stations[0]]];
  for (let i = 1; i < stations.length; i++) {
    const a = stations[i - 1],
      b = stations[i],
      rise = b[0] - a[0],
      pieces = Math.ceil(Math.max(rise / 0.013, Math.abs(b[1] - a[1]) / 0.011));
    for (let j = 1; j < pieces; j++) {
      const t = j / pieces,
        u = 1 - t;
      out.push(
        a.map(
          (x, k) =>
            x * u * u * (1 + 2 * t) +
            b[k] * t * t * (1 + 2 * u) +
            rise * t * u * (u * derivative(i - 1, k) - t * derivative(i, k)),
        ) as Station,
      );
    }
    out.push([...b]);
  }
  return out;
}
export function tissueRadius(a: number, [h, r, g]: Station) {
  return (
    r +
    g * (Math.cos(3 * (a - 0.24 - 0.05 * h)) + 0.095 * Math.sin(2 * a + 0.26))
  );
}
const radians = Math.PI / 180;
const lobes = [
  { angle: 12 * radians, reach: 0.0155, rise: 0.0081, peak: 0.03025 },
  { angle: 132 * radians, reach: 0.02, rise: 0.009, peak: 0.0261 },
  { angle: 251 * radians, reach: 0.0179, rise: 0.0072, peak: 0.02225 },
];
function span(a: number, b: number) {
  const d = Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));
  return d >= Math.PI / 3 ? 0 : 0.5 + 0.5 * Math.cos(3 * d);
}
export const crownCenterHeight = 0.55035;
export const crownCenter = (): [number, number] => [0.0032, -0.0021];
export function crown(a: number, t: number): [number, number] {
  const arch = 16 * t * t * (1 - t) * (1 - t);
  let radius = 0.0475 + 0.00065 * Math.cos(2 * a + 0.38),
    h = crownCenterHeight - 0.02095 * t ** 2.1;
  for (const { angle, reach, rise, peak } of lobes) {
    const g = span(a, angle);
    radius += reach * g;
    h += g * (peak * arch + rise * t * t);
  }
  return [t * radius, h];
}
