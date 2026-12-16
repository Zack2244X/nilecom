// Money and unit representations (decisions.md D-009/D-010).
// All financial arithmetic is exact integer math: never float.

export const PIASTRES_PER_EGP = 100;
export const UNIT_PRICE_SCALE = 10_000; // matches original DECIMAL(10,4) exactly
export const MILLI_PER_UNIT = 1000;

/** Convert EGP decimal amount to integer piastres (rounded half up). */
export function egpToPiastres(value: number): number {
  return Math.round(value * PIASTRES_PER_EGP);
}

/** Integer piastres to EGP decimal. */
export function piastresToEgp(piastres: number): number {
  return piastres / PIASTRES_PER_EGP;
}

/** Convert an EGP unit price (e.g. 0.0120) to its DECIMAL(10,4) exact integer form. */
export function egpToUnitPrice(value: number): number {
  return Math.round(value * UNIT_PRICE_SCALE);
}

/** Integer unit price (EGP x 10000) back to EGP decimal. */
export function unitPriceToEgp(priceX: number): number {
  return priceX / UNIT_PRICE_SCALE;
}

/** Units (e.g. 250.5 MB) to integer milli-units. */
export function unitsToMilli(value: number): number {
  return Math.round(value * MILLI_PER_UNIT);
}

/** Integer milli-units back to decimal units. */
export function milliToUnits(milli: number): number {
  return milli / MILLI_PER_UNIT;
}

/**
 * Charge in piastres for a consumed quantity at a unit price.
 * unitsMilli x priceX / (MILLI_PER_UNIT x UNIT_PRICE_SCALE / 100) = /100000, rounded half up.
 * Example: 250 MB (250000) at 0.0200 EGP/unit (200) -> 500 piastres = 5.00 EGP.
 * Example: 25 min (25000) at 0.1500 EGP/unit (1500) -> 375 piastres = 3.75 EGP.
 */
export function chargePiastres(unitsMilli: number, unitPriceX: number): number {
  return Math.round((unitsMilli * unitPriceX) / (MILLI_PER_UNIT * UNIT_PRICE_SCALE / 100));
}

/** Locale-aware currency formatting, per-language Intl (API returns raw numbers). */
export function formatEgp(piastres: number, locale: string): string {
  const tag = locale === "ar" ? "ar-EG" : "en-EG";
  return new Intl.NumberFormat(tag, { style: "currency", currency: "EGP" }).format(piastresToEgp(piastres));
}
