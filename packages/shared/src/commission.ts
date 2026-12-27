/** ECO's cut of the item price, in basis points (1000 = 10%). Delivery is not charged (M2). */
export const COMMISSION_RATE_BPS = 1000;

export function commissionFor(
  lineTotalMinor: number,
  rateBps: number = COMMISSION_RATE_BPS,
): number {
  return Math.round((lineTotalMinor * rateBps) / 10_000);
}

/**
 * The commission given back when `quantity` more units of a line are returned. Worked out
 * from running totals, so returning a line in parts never drifts from returning it at once.
 */
export function commissionReversal(input: {
  commissionMinor: number;
  ordered: number;
  alreadyReturned: number;
  quantity: number;
}): number {
  const upTo = (units: number) =>
    Math.round((input.commissionMinor * units) / input.ordered);
  return (
    upTo(input.alreadyReturned + input.quantity) - upTo(input.alreadyReturned)
  );
}
