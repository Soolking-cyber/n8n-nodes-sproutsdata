import type { IDataObject, IExecuteFunctions } from 'n8n-workflow';

export interface Call {
	method: string;
	path: string;
	body: IDataObject;
	headers: Record<string, string>;
}

export interface Reply {
	status?: number;
	headers?: IDataObject;
	body: IDataObject;
}

/** Stands in for n8n: gives the node its parameters and answers its HTTP calls. */
export function fakeContext(
	params: IDataObject | IDataObject[],
	answer: (call: Call, n: number) => Reply,
	{ continueOnFail = false, executionId = '42' as string | undefined } = {},
) {
	const items = Array.isArray(params) ? params : [params];
	const calls: Call[] = [];
	const hints: string[] = [];
	const context = {
		getInputData: () => items.map(() => ({ json: {} })),
		getNodeParameter: (name: string, i: number, fallback?: unknown) => {
			if (name in items[i]) return items[i][name];
			if (fallback !== undefined) return fallback;
			throw new Error(`The node asked for "${name}", which has no value`);
		},
		getNode: () => ({ id: 'node-1', name: 'SproutsData', type: 'sproutsData', typeVersion: 1 }),
		getExecutionId: () => executionId,
		continueOnFail: () => continueOnFail,
		addExecutionHints: (hint: { message: string }) => hints.push(hint.message),
		helpers: {
			async httpRequestWithAuthentication(
				_credential: string,
				options: {
					method: string;
					url: string;
					body?: IDataObject;
					headers?: Record<string, string>;
				},
			) {
				const call = {
					method: options.method,
					path: options.url.replace('https://api.sproutsdata.ai', ''),
					body: structuredClone(options.body ?? {}),
					headers: options.headers ?? {},
				};
				calls.push(call);
				const reply = answer(call, calls.length - 1);
				return { statusCode: reply.status ?? 200, headers: reply.headers ?? {}, body: reply.body };
			},
		},
	};
	return { context: context as unknown as IExecuteFunctions, calls, hints };
}

/** `count` rows starting at `from`, in the shape of a search answer. */
export function page(from: number, count: number, total: number, charged: string): Reply {
	const end = from + count;
	return {
		body: {
			results: Array.from({ length: count }, (_, n) => ({ id: `row-${from + n}` })),
			total,
			total_is_estimate: false,
			has_more: end < total,
			next_cursor: end < total ? `cursor-${end}` : null,
			meta: { request_id: `req-${from}`, charged_usd: charged, balance_usd: '10.00' },
		},
	};
}
