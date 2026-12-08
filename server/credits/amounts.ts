const scale = 1_000_000n;
const maximum = BigInt(Number.MAX_SAFE_INTEGER);

export function safeInteger(value: bigint): number {
  if (value < 0n || value > maximum) throw new RangeError('Amount is outside supported bounds.');
  return Number(value);
}

/** Six decimal places, integer storage, no floating-point balance arithmetic. */
export function toMicro(value: string): number {
  if (!/^(0|[1-9]\d{0,9})(\.\d{1,6})?$/.test(value)) throw new RangeError('Invalid amount.');
  const [whole, fraction = ''] = value.split('.');
  return safeInteger(BigInt(whole) * scale + BigInt(fraction.padEnd(6, '0')));
}

export function fromMicro(value: number): string {
  if (!Number.isSafeInteger(value) || value < 0) throw new RangeError('Invalid amount.');
  const amount = BigInt(value);
  const fraction = String(amount % scale)
    .padStart(6, '0')
    .replace(/0+$/, '');
  return String(amount / scale) + (fraction ? '.' + fraction : '');
}

export function percentage(available: number, allocated: number): number {
  if (allocated <= 0) return 0;
  return Math.min(100, Math.max(0, Number((BigInt(available) * 10000n) / BigInt(allocated)) / 100));
}

export const ceilDivide = (value: bigint, divisor: bigint) => (value + divisor - 1n) / divisor;
