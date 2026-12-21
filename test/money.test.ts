/* eslint-disable @n8n/community-nodes/no-restricted-imports, import-x/no-unresolved -- tests are not part of the package */
import { expect, test } from 'bun:test';

import { toNanos, toUsd } from '../nodes/SproutsData/money';

test('adds prices without drifting', () => {
	let sum = 0;
	for (let i = 0; i < 1000; i++) sum += toNanos('0.00085');
	expect(toUsd(sum)).toBe('0.85');
});

test.each([
	['0.00595', '0.00595'],
	['0', '0.00'],
	[null, '0.00'],
	['12.5', '12.50'],
])('reads %p as %p', (given, shown) => {
	expect(toUsd(toNanos(given as string | null))).toBe(shown);
});
