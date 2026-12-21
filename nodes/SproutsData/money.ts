/**
 * SproutsData sends money as exact decimal strings ("0.00595"). Adding those as floats drifts, so
 * the node counts in whole billionths of a dollar.
 */
export const NANOS_PER_USD = 1_000_000_000;

export function toNanos(usd: string | number | null | undefined): number {
	if (usd === null || usd === undefined || usd === '') return 0;
	return Math.round(Number(usd) * NANOS_PER_USD);
}

export function toUsd(nanos: number): string {
	const sign = nanos < 0 ? '-' : '';
	const whole = Math.abs(Math.round(nanos));
	const fraction = String(whole % NANOS_PER_USD)
		.padStart(9, '0')
		.replace(/0+$/, '');
	return `${sign}${Math.floor(whole / NANOS_PER_USD)}.${fraction.padEnd(2, '0')}`;
}
