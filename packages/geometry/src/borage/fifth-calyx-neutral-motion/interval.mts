/** No runtime interval is offered by this prototype. The explicitly
 * emitted grid is a diagnostic catalogue, not a continuous controller. */
export const fifthNeutralSubdivisions = 32;
export function fifthNeutralSample(weight: number) {
  if (
    !Number.isFinite(weight) ||
    weight < 0 ||
    weight > 1 ||
    !Number.isInteger(weight * fifthNeutralSubdivisions)
  )
    throw new RangeError("fifth neutral pose requires an explicit j/32 sample");
  return weight === 0 ? 0 : weight * fifthNeutralSubdivisions;
}

/** A stored F64 lerp with inputs |x|<.671 has product/sum error below
 * 2^-47 including endpoints; subsequent binary32 rounding adds at most
 * 2^-25. This looser 2^-24 margin also covers rounding of the limits
 * themselves, for either emitted format. It proves coverage, not that
 * pairs inside a swept box avoid one another throughout an interval. */
export const fifthNeutralSweepAllowance = 2 ** -24;
