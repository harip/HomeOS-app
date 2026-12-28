export type Units = 'feet' | 'meters';

const inch = 0.0254;
const trim = (n: number, digits: number) => String(+n.toFixed(digits));

/** `exact` keeps parts of an inch, for a size someone typed. */
export function showLength(meters: number, units: Units, exact = false) {
  if (units === 'meters') return `${meters.toFixed(2)} m`;
  // Rounding twice keeps 148.4999 and 148.5 from showing as different sizes.
  const total = +(+(meters / inch).toFixed(3)).toFixed(exact ? 2 : 0);
  const feet = Math.floor(total / 12);
  const inches = trim(total - feet * 12, 2);
  return feet === 0 ? `${inches}″` : `${feet}′ ${inches}″`;
}

export const showArea = (squareMeters: number, units: Units) =>
  units === 'meters' ? `${squareMeters.toFixed(1)} m²` : `${Math.round(squareMeters / 0.09290304)} sq ft`;

/** Reads 12′ 4″, 12' 4.5", 12 4, 148", 12.5 ft, or in metric 3.76, 3,76 m and 376 cm. */
export function readLength(text: string, units: Units): number | null {
  const clean = text.trim().toLowerCase().replace(/,/g, '.').replace(/[′’‘]/g, "'").replace(/''|[″“”]/g, '"')
    .replace(/\s*(feet|foot|ft)\.?/g, "'").replace(/\s*(inches|inch|in)\.?/g, '"');
  const number = '(\\d+(?:\\.\\d+)?|\\.\\d+)';
  const match = (pattern: string) => clean.match(new RegExp(`^${pattern}$`))?.slice(1).map(Number);
  const positive = (n: number) => (n > 0 && n < 100 ? n : null);

  const cm = match(`${number}\\s*cm`);
  if (cm) return positive(cm[0] / 100);
  const m = match(`${number}\\s*m`);
  if (m) return positive(m[0]);
  if (units === 'meters') {
    const plain = match(number);
    return plain ? positive(plain[0]) : null;
  }
  const both = match(`${number}\\s*'\\s*${number}\\s*"?`) ?? match(`${number}\\s+${number}\\s*"?`);
  if (both) return both[1] < 12 ? positive((both[0] * 12 + both[1]) * inch) : null;
  const inches = match(`${number}\\s*"`);
  if (inches) return positive(inches[0] * inch);
  const feet = match(`${number}\\s*'?`);
  return feet ? positive(feet[0] * 12 * inch) : null;
}
