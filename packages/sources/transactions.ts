/**
 * Helpers for admitting only settled transactions (completed rentals / purchases).
 * List prices, hardware catalogs, and provider capacity feeds are rejected upstream.
 */

export function isSettledTransaction(
  totalPaidUsd: number,
  gpuCount: number,
  durationHours: number,
): boolean {
  return totalPaidUsd > 0 && gpuCount > 0 && durationHours > 0;
}

export function priceFromSettlement(
  totalPaidUsd: number,
  gpuCount: number,
  durationHours: number,
  uptimeRatio = 1,
): number {
  const uptime = uptimeRatio > 0 ? uptimeRatio : 1;
  return totalPaidUsd / (gpuCount * durationHours * uptime);
}
