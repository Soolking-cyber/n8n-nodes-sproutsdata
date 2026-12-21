import type {
	IDataObject,
	IExecuteFunctions,
	ILoadOptionsFunctions,
	INodeExecutionData,
	INodePropertyOptions,
	INodeType,
	INodeTypeDescription,
	JsonObject,
} from 'n8n-workflow';
import { NodeApiError, NodeConnectionTypes, NodeOperationError } from 'n8n-workflow';

import { properties } from './descriptions';
import type { SimpleFilters } from './requests';
import {
	buildFilters,
	lookupRequest,
	readLimit,
	readSpendingLimit,
	searchRequest,
	similarRequest,
} from './requests';
import type { PagedRequest, PagedResult } from './transport';
import { apiRequest, pagedRequest } from './transport';

interface Options {
	combine?: 'and' | 'or';
	fields?: string;
	filtersJson?: string;
	includeRequest?: boolean;
	lockFilters?: boolean;
	maxCostUsd?: unknown;
	mode?: 'auto' | 'fast';
	onlyFullMatches?: boolean;
}

/** Every stored spelling of one filter. The route is free and gives 20 values a page. */
async function filterValues(
	context: ILoadOptionsFunctions,
	name: string,
	qs: IDataObject = {},
): Promise<INodePropertyOptions[]> {
	const values: string[] = [];
	for (let page = 1; page <= 10; page++) {
		const answer = await apiRequest.call(context, 'GET', `/v1/search/filters/${name}`, {
			qs: { ...qs, page },
		});
		values.push(...((answer.values as string[] | undefined) ?? []));
		if (!answer.has_more) break;
	}
	return values.map((value) => ({ name: value, value }));
}

function buildRequest(
	context: IExecuteFunctions,
	resource: string,
	operation: string,
	options: Options,
	i: number,
): Pick<PagedRequest, 'path' | 'body' | 'operation'> {
	if (operation === 'lookup') {
		return lookupRequest({
			resource: resource as 'company' | 'person',
			values: String(context.getNodeParameter('values', i)),
			by: context.getNodeParameter('by', i) as string,
			employer: context.getNodeParameter('employer', i, '') as string,
		});
	}

	const simple = context.getNodeParameter('filters', i, {}) as SimpleFilters;
	const filters = buildFilters(simple, options.filtersJson);

	if (operation === 'findSimilar') {
		return similarRequest({
			anchors: String(context.getNodeParameter('anchors', i)),
			combine: options.combine,
			fields: options.fields,
			filters,
		});
	}
	return searchRequest({
		category:
			resource === 'document' ? (context.getNodeParameter('category', i) as string) : resource,
		query: String(context.getNodeParameter('query', i, '')),
		fields: options.fields,
		filters,
		lockFilters: options.lockFilters,
		mode: options.mode,
		onlyFullMatches: options.onlyFullMatches,
	});
}

/** Also looks at the node as it was set up: an expression that finds nothing may leave no value. */
function hasSpendingLimit(context: IExecuteFunctions, options: Options): boolean {
	const setUp = (context.getNode().parameters?.options ?? {}) as IDataObject;
	return 'maxCostUsd' in options || 'maxCostUsd' in setUp;
}

const STOPPED_BECAUSE = {
	spending_limit: 'the next page would go over the spending limit',
	api_depth: 'the API does not page past 10,000 rows; narrow the search to get the rest',
};

function requestDetails(result: PagedResult): IDataObject {
	return {
		request_ids: result.requestIds,
		charged_usd: result.chargedUsd,
		total: result.total,
		total_is_estimate: result.totalIsEstimate,
		stopped_by: result.stoppedBy,
	};
}

export class SproutsData implements INodeType {
	description: INodeTypeDescription = {
		displayName: 'SproutsData',
		name: 'sproutsData',
		icon: {
			light: 'file:../../icons/sproutsdata.svg',
			dark: 'file:../../icons/sproutsdata.dark.svg',
		},
		group: ['input'],
		version: 1,
		subtitle: '={{$parameter["operation"] + ": " + $parameter["resource"]}}',
		description: 'Search companies, people and business documents with SproutsData',
		defaults: { name: 'SproutsData' },
		usableAsTool: true,
		inputs: [NodeConnectionTypes.Main],
		outputs: [NodeConnectionTypes.Main],
		credentials: [{ name: 'sproutsDataApi', required: true }],
		properties: [
			{
				displayName: 'Resource',
				name: 'resource',
				type: 'options',
				noDataExpression: true,
				options: [
					{ name: 'Account', value: 'account' },
					{ name: 'Company', value: 'company' },
					{ name: 'Document', value: 'document' },
					{ name: 'Person', value: 'person' },
				],
				default: 'company',
			},
			...properties,
		],
	};

	methods = {
		loadOptions: {
			async getIndustries(this: ILoadOptionsFunctions) {
				return await filterValues(this, 'industry', { level: 'parents' });
			},
			async getSeniorities(this: ILoadOptionsFunctions) {
				return await filterValues(this, 'seniority');
			},
		},
	};

	async execute(this: IExecuteFunctions): Promise<INodeExecutionData[][]> {
		const items = this.getInputData();
		const output: INodeExecutionData[] = [];

		for (let i = 0; i < items.length; i++) {
			try {
				const resource = this.getNodeParameter('resource', i) as string;
				const operation = this.getNodeParameter('operation', i) as string;

				if (resource === 'account') {
					const json =
						operation === 'getBalance'
							? await apiRequest.call(this, 'GET', '/v1/credits', { itemIndex: i })
							: await apiRequest.call(this, 'POST', '/v1/credits/quote', {
									body: {
										operation: this.getNodeParameter('quoteOperation', i) as string,
										rows: this.getNodeParameter('quoteRows', i) as number,
									},
									itemIndex: i,
								});
					output.push({ json, pairedItem: { item: i } });
					continue;
				}

				const options = this.getNodeParameter('options', i, {}) as Options;
				// Only a real true buys everything: an expression that gives the text "false" must not.
				const wantsAll =
					operation === 'lookup' || this.getNodeParameter('returnAll', i, false) === true;
				const result = await pagedRequest.call(this, {
					...buildRequest(this, resource, operation, options, i),
					limit: wantsAll ? undefined : readLimit(this.getNodeParameter('limit', i, null)),
					maxCostUsd: hasSpendingLimit(this, options)
						? readSpendingLimit(options.maxCostUsd)
						: undefined,
					itemIndex: i,
				});

				if (result.stoppedBy) {
					this.addExecutionHints({
						message: `Item ${i}: stopped after ${result.rows.length} rows ($${result.chargedUsd}) because ${STOPPED_BECAUSE[result.stoppedBy]}.`,
						location: 'outputPane',
					});
				}
				for (const row of result.rows) {
					output.push({
						json: options.includeRequest
							? { ...row, sproutsdata_request: requestDetails(result) }
							: row,
						pairedItem: { item: i },
					});
				}
			} catch (error) {
				if (this.continueOnFail()) {
					output.push({ json: { error: (error as Error).message }, pairedItem: { item: i } });
					continue;
				}
				// Both constructors hand back an error that is already one of n8n's own.
				if (error instanceof NodeApiError) {
					throw new NodeApiError(this.getNode(), error as unknown as JsonObject, { itemIndex: i });
				}
				throw new NodeOperationError(this.getNode(), error as Error, { itemIndex: i });
			}
		}

		return [output];
	}
}
