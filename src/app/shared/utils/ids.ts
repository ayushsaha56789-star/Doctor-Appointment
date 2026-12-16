/** Identifiers for records created in the browser. */

/** No 0/O or 1/I, so codes are easy to read aloud at a clinic desk. */
const CODE_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';

function randomInts(count: number): Uint32Array {
  return crypto.getRandomValues(new Uint32Array(count));
}

/** Unique id with an optional prefix, e.g. `uid('a')` → "a-m4x9k2q8f3". */
export function uid(prefix = ''): string {
  const [r] = randomInts(1);
  const id = Date.now().toString(36) + r.toString(36).slice(0, 5);
  return prefix ? `${prefix}-${id}` : id;
}

export function shortCode(length = 5): string {
  return Array.from(randomInts(length), (n) => CODE_ALPHABET[n % CODE_ALPHABET.length]).join('');
}

/** Booking reference shown to patients, e.g. "ME-7K2Q9". */
export function appointmentCode(): string {
  return `ME-${shortCode(5)}`;
}

/** Reference for a simulated payment, e.g. "SIM-4F8K2M9Q". */
export function simulatedTxnRef(): string {
  return `SIM-${shortCode(8)}`;
}
