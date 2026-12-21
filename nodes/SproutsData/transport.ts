import type {
	IDataObject,
	IExecuteFunctions,
	IHttpRequestMethods,
	ILoadOptionsFunctions,
	JsonObject,
} from 'n8n-workflow';
import { NodeApiError, sleep } from 'n8n-workflow';

import { toNanos, toUsd } from './money';

export const BASE_URL = 'https://api.sproutsdata.ai';
export const MAX_PAGE_SIZE = 100;

const MAX_RETRIES = 3;
/** The API counts requests over a sliding minute, so it can ask for a wait of up to 60 seconds. */
const MAX_WAIT_SECONDS = 60;
/** The API does not page any further than this. */
const MAX_DEPTH = 10_000;

type Context = IExecuteFunctions | ILoadOptionsFunctions;

interface FullResponse {
	statusCode: number;
	headers: IDataObject;
	body: IDataObject;
}

export interface RequestOptions {
	body?: IDataObject;
	qs?: IDataObject;
	idempotencyKey?: string;
	itemIndex?: number;
}

/** Codes the docs say not to retry, although their HTTP status looks temporary. */
const FINAL_CODES = new Set(['credits.refused', 'tools.not_priced', 'tools.units_mismatch']);

function mayRetry(status: number, code: string, attempt: number): boolean {
	if (FINAL_CODES.has(code)) return false;
	if (status === 500) return attempt === 0;
	return [429, 503, 504].includes(status) && attempt < MAX_RETRIES;
}

function problemMessage(problem: IDataObject, status: number): string {
	return String(problem.detail ?? problem.title ?? `SproutsData answered with HTTP ${status}`);
}

function problemDescription(problem: IDataObject): string {
	const fields = Array.isArray(problem.errors)
		? (problem.errors as IDataObject[]).map((error) => {
				const path = Array.isArray(error.loc) ? error.loc.join('.') : '';
				return path ? `${path}: ${String(error.msg)}` : String(error.msg);
			})
		: [];
	return [
		problem.next_step,
		...fields,
		problem.code ? `Code: ${String(problem.code)}` : undefined,
		problem.request_id ? `Request ID: ${String(problem.request_id)}` : undefined,
	]
		.filter(Boolean)
		.join('\n');
}

export async function apiRequest(
	this: Context,
	method: IHttpRequestMethods,
	path: string,
	{ body, qs, idempotencyKey, itemIndex }: RequestOptions = {},
): Promise<IDataObject> {
	for (let attempt = 0; ; attempt++) {
		const response = (await this.helpers.httpRequestWithAuthentication.call(
			this,
			'sproutsDataApi',
			{
				method,
				url: `${BASE_URL}${path}`,
				qs,
				body,
				json: true,
				// The API's own error body says what to do next, so read it instead of a bare status.
				ignoreHttpStatusErrors: true,
				returnFullResponse: true,
				...(idempotencyKey ? { headers: { 'Idempotency-Key': idempotencyKey } } : {}),
			},
		)) as FullResponse;

		const status = response.statusCode;
		if (status >= 200 && status < 300) return response.body;

		const problem: IDataObject =
			response.body && typeof response.body === 'object' ? response.body : {};
		const code = String(problem.code ?? '');

		if (mayRetry(status, code, attempt)) {
			const asked = Number(response.headers?.['retry-after']);
			const seconds = Number.isFinite(asked) && asked > 0 ? asked : 2 ** attempt;
			if (seconds <= MAX_WAIT_SECONDS) {
				await sleep(seconds * 1000);
				continue;
			}
		}

		throw new NodeApiError(this.getNode(), problem as JsonObject, {
			httpCode: String(status),
			message: problemMessage(problem, status),
			description: problemDescription(problem),
			itemIndex,
		});
	}
}

/** FNV-1a, twice with different seeds: enough to tell two requests of one execution apart. */
function fingerprint(text: string): string {
	return [0x811c9dc5, 0x9e3779b9]
		.map((seed) => {
			let hash = seed;
			for (let i = 0; i < text.length; i++) {
				hash = Math.imul(hash ^ text.charCodeAt(i), 0x01000193) >>> 0;
			}
			return hash.toString(16).padStart(8, '0');
		})
		.join('');
}

/**
 * The same key for the same request within one execution. "Retry On Fail" and the retries above
 * then cost nothing extra: SproutsData charges a key once per UTC day.
 */
export function idempotencyKey(
	executionId: string | undefined,
	nodeId: string,
	itemIndex: number,
	path: string,
	body: IDataObject,
): string | undefined {
	if (!executionId) return undefined;
	const run = executionId.replace(/[^A-Za-z0-9._:-]/g, '').slice(0, 64);
	return `n8n-${run}-${itemIndex}-${fingerprint(`${nodeId}\n${path}\n${JSON.stringify(body)}`)}`;
}

export interface PagedRequest {
	path: string;
	body: IDataObject;
	/** The name of this call on the price list (`POST /v1/credits/quote`). */
	operation: 'search' | 'search_auto' | 'similar' | 'lookup';
	/** Rows wanted in all; `undefined` means every row there is. */
	limit?: number;
	/** Stop before the item's total cost goes over this many dollars. */
	maxCostUsd?: number;
	itemIndex: number;
}

export interface PagedResult {
	rows: IDataObject[];
	requestIds: string[];
	chargedUsd: string;
	total: number | null;
	totalIsEstimate: boolean;
	/** Why the paging ended before the last row, if it did. */
	stoppedBy: 'spending_limit' | 'api_depth' | null;
}

export class SpendingLimitError extends Error {
	constructor(quoteUsd: string, limitUsd: number) {
		super(
			`This call can cost up to $${quoteUsd}, more than the $${limitUsd} limit. Nothing was run or charged.`,
		);
	}
}

export class NoQuoteError extends Error {
	constructor() {
		super(
			'SproutsData gave no price for this call, so the spending limit cannot be kept. The call was not run.',
		);
	}
}

export async function pagedRequest(
	this: IExecuteFunctions,
	{ path, body, operation, limit, maxCostUsd, itemIndex }: PagedRequest,
): Promise<PagedResult> {
	const rows: IDataObject[] = [];
	const requestIds: string[] = [];
	let charged = 0;
	// What counts against the limit. A page fetched again after "Retry On Fail" is free, but the
	// earlier try paid for it, so it counts at its price.
	let counted = 0;
	let cursor: string | undefined;
	let total: number | null = null;
	let totalIsEstimate = false;
	let stoppedBy: PagedResult['stoppedBy'] = null;
	const isLookup = operation === 'lookup';

	for (;;) {
		if (rows.length >= MAX_DEPTH) {
			stoppedBy = 'api_depth';
			break;
		}
		const pageSize = Math.min(MAX_PAGE_SIZE, (limit ?? Infinity) - rows.length);
		let price = 0;

		if (maxCostUsd !== undefined) {
			const quote = await apiRequest.call(this, 'POST', '/v1/credits/quote', {
				body: isLookup
					? { operation, rows: (body.ids as unknown[]).length }
					: { operation, rows: pageSize, start: rows.length },
				itemIndex,
			});
			if (!quote.usd || !Number.isFinite(Number(quote.usd))) throw new NoQuoteError();
			// Every value of a lookup is quoted at once, so its later pages are already covered.
			price = isLookup && cursor ? 0 : toNanos(quote.usd as string);
			if (counted + price > toNanos(maxCostUsd)) {
				if (!cursor) throw new SpendingLimitError(toUsd(price), maxCostUsd);
				stoppedBy = 'spending_limit';
				break;
			}
		}

		const pageBody: IDataObject = {
			...body,
			...(isLookup ? {} : { limit: pageSize }),
			...(cursor ? { cursor } : {}),
		};
		const page = await apiRequest.call(this, 'POST', path, {
			body: pageBody,
			idempotencyKey: idempotencyKey(
				this.getExecutionId(),
				this.getNode().id,
				itemIndex,
				path,
				pageBody,
			),
			itemIndex,
		});

		const meta = (page.meta ?? {}) as IDataObject;
		rows.push(...((page.results as IDataObject[] | undefined) ?? []));
		if (meta.request_id) requestIds.push(String(meta.request_id));
		const paid = toNanos(meta.charged_usd as string | null);
		charged += paid;
		counted += isLookup ? price : Math.max(price, paid);
		total = (page.total as number | undefined) ?? total;
		totalIsEstimate = Boolean(page.total_is_estimate);

		const next = page.next_cursor as string | null | undefined;
		if (!next || (limit !== undefined && rows.length >= limit)) break;
		cursor = next;
	}

	return {
		rows,
		requestIds,
		chargedUsd: toUsd(charged),
		total,
		totalIsEstimate,
		stoppedBy,
	};
}
