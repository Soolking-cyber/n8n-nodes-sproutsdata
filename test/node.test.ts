/* eslint-disable @n8n/community-nodes/no-restricted-imports, import-x/no-unresolved -- tests are not part of the package */
import { describe, expect, test } from 'bun:test';
import type { IDataObject } from 'n8n-workflow';

import { SproutsData } from '../nodes/SproutsData/SproutsData.node';
import type { Call, Reply } from './helpers';
import { fakeContext, page } from './helpers';

const node = new SproutsData();
const search = (extra: IDataObject = {}): IDataObject => ({
	resource: 'company',
	operation: 'search',
	query: 'motorbike rental in Vietnam',
	returnAll: false,
	limit: 10,
	...extra,
});

async function run(
	params: IDataObject | IDataObject[],
	answer: (call: Call, n: number) => Reply,
	options?: Parameters<typeof fakeContext>[2],
) {
	const fake = fakeContext(params, answer, options);
	const [output] = await node.execute.call(fake.context);
	return { ...fake, output };
}

describe('search', () => {
	test('sends one page and gives one item per row', async () => {
		const { calls, output } = await run(search(), () => page(0, 10, 10, '0.00595'));
		expect(calls).toHaveLength(1);
		expect(calls[0].path).toBe('/v1/search');
		expect(calls[0].body).toEqual({
			category: 'company',
			mode: 'auto',
			query: 'motorbike rental in Vietnam',
			limit: 10,
		});
		expect(output).toHaveLength(10);
		expect(output[3]).toEqual({ json: { id: 'row-3' }, pairedItem: { item: 0 } });
	});

	test('pages up to the limit and asks only for the rows that are missing', async () => {
		const { calls, output } = await run(search({ limit: 130 }), (call) =>
			call.body.cursor ? page(100, 30, 500, '0.0255') : page(0, 100, 500, '0.08245'),
		);
		expect(calls.map((call) => call.body.limit)).toEqual([100, 30]);
		expect(calls[1].body.cursor).toBe('cursor-100');
		expect(output).toHaveLength(130);
	});

	test('"Return All" stops at the last page', async () => {
		const { calls, output } = await run(search({ returnAll: true }), (call) =>
			call.body.cursor ? page(100, 5, 105, '0.00425') : page(0, 100, 105, '0.08245'),
		);
		expect(calls).toHaveLength(2);
		expect(output).toHaveLength(105);
	});

	test('an empty answer gives no items', async () => {
		const { output } = await run(search(), () => page(0, 0, 0, '0'));
		expect(output).toEqual([]);
	});

	test('filters, fields and options reach the request', async () => {
		const { calls } = await run(
			search({
				filters: { country: 'Vietnam, Thailand', employeesMin: 10, title: 'owner' },
				options: {
					fields: 'account_name, domain',
					filtersJson: '{"founded_year": {"gte": 2015}}',
					mode: 'fast',
					onlyFullMatches: true,
				},
			}),
			() => page(0, 1, 1, '0.005'),
		);
		expect(calls[0].body).toEqual({
			category: 'company',
			mode: 'fast',
			query: 'motorbike rental in Vietnam',
			filters: {
				geo: {
					places: [
						{ value: 'Vietnam', level: 'country' },
						{ value: 'Thailand', level: 'country' },
					],
				},
				title: { include: ['owner'] },
				employee_count: { gte: 10 },
				founded_year: { gte: 2015 },
			},
			fields: ['account_name', 'domain'],
			partial_matches: false,
			limit: 10,
		});
	});

	test('"Include Request Details" adds the ids to quote when a row is wrong', async () => {
		const { output } = await run(search({ options: { includeRequest: true } }), () =>
			page(0, 1, 1, '0.00595'),
		);
		expect(output[0].json.sproutsdata_request).toEqual({
			request_ids: ['req-0'],
			charged_usd: '0.00595',
			total: 1,
			total_is_estimate: false,
			stopped_by: null,
		});
	});

	test.each([
		[{ query: ' ' }, 'Write a query'],
		[{ options: { filtersJson: '{oops' } }, 'not valid JSON'],
		[{ options: { filtersJson: '[1]' } }, 'has to be an object'],
		[{ filters: { employeesMin: 9, employeesMax: 3 } }, 'higher than'],
	])('refuses bad input before any call: %j', async (extra, message) => {
		const fake = fakeContext(search(extra as IDataObject), () => page(0, 1, 1, '0'));
		await expect(node.execute.call(fake.context)).rejects.toThrow(message);
		expect(fake.calls).toHaveLength(0);
	});
});

describe('spending limit', () => {
	const priced = (usd: string[], pages: Reply[]) => {
		let quotes = 0;
		let sent = 0;
		return (call: Call) =>
			call.path === '/v1/credits/quote' ? { body: { usd: usd[quotes++] } } : pages[sent++];
	};

	test('runs nothing when the first page costs too much', async () => {
		const fake = fakeContext(
			search({ limit: 100, options: { maxCostUsd: 0.05 } }),
			priced(['0.08245'], []),
		);
		await expect(node.execute.call(fake.context)).rejects.toThrow('$0.08245, more than the $0.05');
		expect(fake.calls.map((call) => call.path)).toEqual(['/v1/credits/quote']);
		expect(fake.calls[0].body).toEqual({ operation: 'search_auto', rows: 100, start: 0 });
	});

	test('keeps the rows already paid for and says why it stopped', async () => {
		const { calls, output, hints } = await run(
			search({ returnAll: true, options: { maxCostUsd: 0.1, includeRequest: true } }),
			priced(['0.08245', '0.085'], [page(0, 100, 900, '0.08245')]),
		);
		expect(output).toHaveLength(100);
		expect(calls.at(-1)?.body).toEqual({ operation: 'search_auto', rows: 100, start: 100 });
		expect(hints[0]).toContain('stopped after 100 rows ($0.08245)');
		expect((output[0].json.sproutsdata_request as IDataObject).stopped_by).toBe('spending_limit');
	});

	test('a price exactly at the limit is allowed', async () => {
		const { output } = await run(
			search({ options: { maxCostUsd: 0.00595 } }),
			priced(['0.00595'], [page(0, 10, 10, '0.00595')]),
		);
		expect(output).toHaveLength(10);
	});

	test('a limit of 0 blocks every paid call', async () => {
		const fake = fakeContext(search({ options: { maxCostUsd: 0 } }), priced(['0.00595'], []));
		await expect(node.execute.call(fake.context)).rejects.toThrow('Nothing was run or charged');
	});
});

describe('values that expressions leave empty or wrong', () => {
	test.each([undefined, null, '', 'ten', 0, -1, 2.5, NaN])(
		'a limit of %p buys nothing',
		async (limit) => {
			const fake = fakeContext(search({ limit: limit as number }), () => page(0, 1, 1, '0'));
			await expect(node.execute.call(fake.context)).rejects.toThrow('"Limit" has to be');
			expect(fake.calls).toHaveLength(0);
		},
	);

	test.each([undefined, null, '', '0,05', '$0.05', NaN, Infinity, -1])(
		'a spending limit of %p buys nothing',
		async (maxCostUsd) => {
			const options = { maxCostUsd: maxCostUsd as number };
			const fake = fakeContext(search({ options }), () => page(0, 1, 1, '0'));
			await expect(node.execute.call(fake.context)).rejects.toThrow('"Spending Limit per Item');
			expect(fake.calls).toHaveLength(0);
		},
	);

	test('a spending limit that n8n left out of the options still counts as set', async () => {
		const fake = fakeContext(search({ options: {} }), () => page(0, 1, 1, '0'));
		const getNode = fake.context.getNode;
		fake.context.getNode = () => ({
			...getNode(),
			parameters: { options: { maxCostUsd: '={{ $json.missing }}' } },
		});
		await expect(node.execute.call(fake.context)).rejects.toThrow('"Spending Limit per Item');
	});

	test('numbers that arrive as text are fine', async () => {
		const { calls } = await run(search({ limit: '5', options: { maxCostUsd: '0.05' } }), (call) =>
			call.path === '/v1/credits/quote' ? { body: { usd: '0.005' } } : page(0, 5, 5, '0.005'),
		);
		expect(calls[1].body.limit).toBe(5);
	});
});

describe('return all', () => {
	test.each(['false', 'true', 1, null])(
		'%p from an expression keeps the limit',
		async (returnAll) => {
			const { calls, output } = await run(
				search({ returnAll: returnAll as boolean, limit: 5 }),
				() => page(0, 5, 1000, '0.005'),
			);
			expect(calls).toHaveLength(1);
			expect(calls[0]?.body.limit).toBe(5);
			expect(output).toHaveLength(5);
		},
	);
});

describe('keeping the limit', () => {
	test('no price, no call', async () => {
		const fake = fakeContext(search({ options: { maxCostUsd: 1 } }), () => ({
			body: { usd: null },
		}));
		await expect(node.execute.call(fake.context)).rejects.toThrow('gave no price');
		expect(fake.calls.map((call) => call.path)).toEqual(['/v1/credits/quote']);
	});

	test('pages paid for in an earlier try still count', async () => {
		const { output } = await run(
			search({ returnAll: true, options: { maxCostUsd: 0.2 } }),
			(call) =>
				call.path === '/v1/credits/quote'
					? { body: { usd: '0.08' } }
					: page(Number(String(call.body.cursor ?? 'cursor-0').slice(7)), 100, 900, '0'),
		);
		expect(output).toHaveLength(200);
	});

	test('stops where the API stops paging', async () => {
		const { calls, output, hints } = await run(search({ returnAll: true }), (call) =>
			page(Number(String(call.body.cursor ?? 'cursor-0').slice(7)), 100, 50_000, '0.085'),
		);
		expect(calls).toHaveLength(100);
		expect(output).toHaveLength(10_000);
		expect(hints[0]).toContain('10,000 rows');
	});
});

describe('similar companies and look-ups', () => {
	test('names the example companies', async () => {
		const { calls } = await run(
			{
				resource: 'company',
				operation: 'findSimilar',
				anchors: 'stripe.com,\nadyen.com',
				returnAll: false,
				limit: 5,
				options: { combine: 'or' },
			},
			() => page(0, 5, 5, '0.02'),
		);
		expect(calls[0].path).toBe('/v1/similar');
		expect(calls[0].body).toEqual({
			anchors: [
				{ value: 'stripe.com', by: 'auto' },
				{ value: 'adyen.com', by: 'auto' },
			],
			combine: 'or',
			limit: 5,
		});
	});

	test('follows the pages of a look-up and quotes it once', async () => {
		const { calls, output } = await run(
			{
				resource: 'company',
				operation: 'lookup',
				values: 'stripe.com, adyen.com',
				by: 'domain',
				options: { maxCostUsd: 0.02 },
			},
			(call) => {
				if (call.path === '/v1/credits/quote') return { body: { usd: '0.02' } };
				return call.body.cursor ? page(1, 1, 2, '0.01') : page(0, 1, 2, '0.01');
			},
		);
		expect(output).toHaveLength(2);
		const sent = calls.filter((call) => call.path !== '/v1/credits/quote');
		expect(sent[0].body).toEqual({ by: 'domain', ids: ['stripe.com', 'adyen.com'] });
		expect(sent[1].body.cursor).toBe('cursor-1');
	});

	test('keeps the commas of a name', async () => {
		const { calls } = await run(
			{ resource: 'company', operation: 'lookup', values: 'Acme, Inc.\nAdyen', by: 'name' },
			() => page(0, 2, 2, '0.02'),
		);
		expect(calls[0].body.ids).toEqual(['Acme, Inc.', 'Adyen']);
	});

	test('adds the employer to names only', async () => {
		const { calls } = await run(
			{
				resource: 'person',
				operation: 'lookup',
				values: 'Jane Doe, https://www.linkedin.com/in/jane-doe-example',
				by: 'auto',
				employer: 'stripe.com',
			},
			() => page(0, 2, 2, '0.02'),
		);
		expect(calls[0].path).toBe('/v1/entities/people');
		expect(calls[0].body.ids).toEqual([
			{ name: 'Jane Doe', company: 'stripe.com' },
			'https://www.linkedin.com/in/jane-doe-example',
		]);
	});
});

describe('retries and errors', () => {
	const problem = (status: number, code: string, extra: IDataObject = {}): Reply => ({
		status,
		headers: { 'retry-after': '0.01' },
		body: { title: 'Nope', status, code, request_id: 'req-x', ...extra },
	});

	test('waits and retries a busy answer with the same idempotency key', async () => {
		const { calls, output } = await run(search(), (_call, n) =>
			n === 0 ? problem(429, 'quota.burst_exceeded') : page(0, 10, 10, '0.00595'),
		);
		expect(output).toHaveLength(10);
		expect(calls[0].headers['Idempotency-Key']).toMatch(/^n8n-42-0-[0-9a-f]{16}$/);
		expect(calls[1].headers).toEqual(calls[0].headers);
	});

	test('each page and each item has its own key, and a rerun repeats them', async () => {
		const answer = (call: Call) =>
			call.body.cursor ? page(100, 5, 105, '0.00425') : page(0, 100, 105, '0.08245');
		const keys = async () =>
			(await run([search({ returnAll: true }), search({ returnAll: true })], answer)).calls.map(
				(call) => call.headers['Idempotency-Key'],
			);
		const first = await keys();
		expect(new Set(first).size).toBe(4);
		expect(await keys()).toEqual(first);
	});

	test.each([
		[402, 'credits.insufficient'],
		[422, 'request.invalid'],
		[503, 'credits.refused'],
	])('does not retry %i %s', async (status, code) => {
		const fake = fakeContext(search(), () => problem(status as number, code as string));
		await expect(node.execute.call(fake.context)).rejects.toThrow();
		expect(fake.calls).toHaveLength(1);
	});

	test('gives up after three retries, and after one on a 500', async () => {
		for (const [status, tries] of [
			[503, 4],
			[500, 2],
		]) {
			const fake = fakeContext(search(), () => problem(status, 'service.unavailable'));
			await expect(node.execute.call(fake.context)).rejects.toThrow();
			expect(fake.calls).toHaveLength(tries);
		}
	});

	test('the error says what to do next', async () => {
		const fake = fakeContext(search(), () =>
			problem(403, 'auth.insufficient_scope', {
				detail: 'This key lacks dsp.search.read.',
				next_step: 'Use a key with that scope.',
			}),
		);
		const error = await node.execute.call(fake.context).then(
			() => undefined,
			(thrown: Error & { description: string; httpCode: string }) => thrown,
		);
		expect(error?.message).toBe('This key lacks dsp.search.read.');
		expect(error?.httpCode).toBe('403');
		expect(error?.description).toBe(
			'Use a key with that scope.\nCode: auth.insufficient_scope\nRequest ID: req-x',
		);
	});

	test('"Continue On Fail" reports one item and goes on with the next', async () => {
		const { output } = await run(
			[search({ query: '' }), search()],
			() => page(0, 1, 1, '0.00595'),
			{ continueOnFail: true },
		);
		expect(output[0].json.error).toContain('Write a query');
		expect(output[1]).toEqual({ json: { id: 'row-0' }, pairedItem: { item: 1 } });
	});
});

describe('account', () => {
	test('reads the balance and a quote', async () => {
		const balance = await run({ resource: 'account', operation: 'getBalance' }, () => ({
			body: { available_usd: '10.00' },
		}));
		expect(balance.calls[0]).toMatchObject({ method: 'GET', path: '/v1/credits' });
		expect(balance.output[0].json).toEqual({ available_usd: '10.00' });

		const quote = await run(
			{ resource: 'account', operation: 'getQuote', quoteOperation: 'similar', quoteRows: 25 },
			() => ({ body: { usd: '0.04' } }),
		);
		expect(quote.calls[0].body).toEqual({ operation: 'similar', rows: 25 });
	});
});
