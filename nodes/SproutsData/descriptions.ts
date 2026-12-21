import type { INodeProperties } from 'n8n-workflow';

const searchOrSimilar = { operation: ['search', 'findSimilar'] };

export const companyOperations: INodeProperties = {
	displayName: 'Operation',
	name: 'operation',
	type: 'options',
	noDataExpression: true,
	displayOptions: { show: { resource: ['company'] } },
	options: [
		{
			name: 'Find Similar',
			value: 'findSimilar',
			action: 'Find similar companies',
			description: 'Get companies that resemble the ones you name',
		},
		{
			name: 'Look Up',
			value: 'lookup',
			action: 'Look up companies',
			description: 'Get full records for domains, LinkedIn pages, names or IDs you already have',
		},
		{
			name: 'Search',
			value: 'search',
			action: 'Search companies',
			description: 'Get companies that match a description, filters or both',
		},
	],
	default: 'search',
};

export const personOperations: INodeProperties = {
	displayName: 'Operation',
	name: 'operation',
	type: 'options',
	noDataExpression: true,
	displayOptions: { show: { resource: ['person'] } },
	options: [
		{
			name: 'Look Up',
			value: 'lookup',
			action: 'Look up people',
			description: 'Get full records for LinkedIn profiles, names or IDs you already have',
		},
		{
			name: 'Search',
			value: 'search',
			action: 'Search people',
			description: 'Get people that match a description, filters or both',
		},
	],
	default: 'search',
};

export const documentOperations: INodeProperties = {
	displayName: 'Operation',
	name: 'operation',
	type: 'options',
	noDataExpression: true,
	displayOptions: { show: { resource: ['document'] } },
	options: [
		{
			name: 'Search',
			value: 'search',
			action: 'Search documents',
			description: 'Get news, jobs, funding rounds, patents, reports or trends',
		},
	],
	default: 'search',
};

export const accountOperations: INodeProperties = {
	displayName: 'Operation',
	name: 'operation',
	type: 'options',
	noDataExpression: true,
	displayOptions: { show: { resource: ['account'] } },
	options: [
		{
			name: 'Get Balance',
			value: 'getBalance',
			action: 'Get the balance',
			description: 'Get what the workspace can spend now (free)',
		},
		{
			name: 'Get Quote',
			value: 'getQuote',
			action: 'Get a price quote',
			description: 'Get what a call would cost before you run it (free)',
		},
	],
	default: 'getBalance',
};

const documentCategory: INodeProperties = {
	displayName: 'Document Type',
	name: 'category',
	type: 'options',
	displayOptions: { show: { resource: ['document'], operation: ['search'] } },
	options: [
		{ name: 'Academic Report', value: 'academic_report' },
		{ name: 'Funding Round', value: 'funding_round' },
		{ name: 'Job Opening', value: 'job_opening' },
		{ name: 'Market Report', value: 'market_report' },
		{ name: 'News Article', value: 'news_article' },
		{ name: 'Patent', value: 'patent' },
		{ name: 'Trend', value: 'trend' },
	],
	default: 'news_article',
	description: 'The kind of document to search',
};

const query: INodeProperties = {
	displayName: 'Query',
	name: 'query',
	type: 'string',
	typeOptions: { rows: 2 },
	displayOptions: {
		show: { resource: ['company', 'person', 'document'], operation: ['search'] },
	},
	default: '',
	placeholder: 'e.g. payments companies in Germany with 200 to 1,000 employees',
	description: 'What to find, in plain words. Leave it empty to search by filters alone.',
};

const anchors: INodeProperties = {
	displayName: 'Example Companies',
	name: 'anchors',
	type: 'string',
	required: true,
	displayOptions: { show: { resource: ['company'], operation: ['findSimilar'] } },
	default: '',
	placeholder: 'e.g. stripe.com, adyen.com',
	description:
		'1 to 10 companies, separated by commas: domains (most reliable), LinkedIn company pages or names',
};

const lookupValues: INodeProperties = {
	displayName: 'Values',
	name: 'values',
	type: 'string',
	required: true,
	displayOptions: { show: { resource: ['company', 'person'], operation: ['lookup'] } },
	default: '',
	placeholder: 'e.g. stripe.com, adyen.com',
	description:
		'Up to 50 identifiers, separated by commas or line breaks. With "Look Up By" set to Name, put each name on its own line, because a name can contain a comma. Each value that finds a record is charged.',
};

const lookupByCompany: INodeProperties = {
	displayName: 'Look Up By',
	name: 'by',
	type: 'options',
	displayOptions: { show: { resource: ['company'], operation: ['lookup'] } },
	options: [
		{ name: 'Detect From the Value', value: 'auto' },
		{ name: 'Domain', value: 'domain' },
		{ name: 'ID', value: 'id' },
		{ name: 'LinkedIn URL', value: 'li_url' },
		{ name: 'Name', value: 'name' },
	],
	default: 'auto',
	description: 'What the values are',
};

const lookupByPerson: INodeProperties = {
	displayName: 'Look Up By',
	name: 'by',
	type: 'options',
	displayOptions: { show: { resource: ['person'], operation: ['lookup'] } },
	options: [
		{ name: 'Detect From the Value', value: 'auto' },
		{ name: 'ID', value: 'id' },
		{ name: 'LinkedIn URL', value: 'li_url' },
		{ name: 'Name', value: 'name' },
	],
	default: 'auto',
	description: 'What the values are',
};

const employer: INodeProperties = {
	displayName: 'Employer',
	name: 'employer',
	type: 'string',
	displayOptions: {
		show: { resource: ['person'], operation: ['lookup'], by: ['auto', 'name'] },
	},
	default: '',
	placeholder: 'e.g. stripe.com',
	description:
		'Only for names: the domain, LinkedIn page or name of the company these people work at, to tell namesakes apart',
};

const returnAll: INodeProperties = {
	displayName: 'Return All',
	name: 'returnAll',
	type: 'boolean',
	displayOptions: { show: searchOrSimilar },
	default: false,
	description: 'Whether to return all results or only up to a given limit',
};

const returnAllNotice: INodeProperties = {
	displayName:
		'Every row is charged. Set "Spending Limit per Item" below so that a broad search cannot use up your balance.',
	name: 'returnAllNotice',
	type: 'notice',
	displayOptions: { show: { ...searchOrSimilar, returnAll: [true] } },
	default: '',
};

const limit: INodeProperties = {
	displayName: 'Limit',
	name: 'limit',
	type: 'number',
	typeOptions: { minValue: 1 },
	displayOptions: { show: { ...searchOrSimilar, returnAll: [false] } },
	default: 50,
	description: 'Max number of results to return',
};

const entityFilters: INodeProperties = {
	displayName: 'Filters',
	name: 'filters',
	type: 'collection',
	placeholder: 'Add Filter',
	displayOptions: { show: { resource: ['company', 'person'], ...searchOrSimilar } },
	default: {},
	options: [
		{
			displayName: 'Country',
			name: 'country',
			type: 'string',
			default: '',
			placeholder: 'e.g. Vietnam, Thailand',
			description: 'One or more countries, separated by commas. Any of them matches.',
		},
		{
			displayName: 'Industry Names or IDs',
			name: 'industry',
			type: 'multiOptions',
			typeOptions: { loadOptionsMethod: 'getIndustries' },
			default: [],
			description:
				'Any of these industries. Choose from the list, or specify IDs using an <a href="https://docs.n8n.io/code/expressions/">expression</a>.',
		},
		{
			displayName: 'Job Title',
			name: 'title',
			type: 'string',
			default: '',
			placeholder: 'e.g. head of partnerships, marketing manager',
			description:
				'One or more titles, separated by commas. On a company search: companies that employ such people.',
		},
		{
			displayName: 'Maximum Employees',
			name: 'employeesMax',
			type: 'number',
			typeOptions: { minValue: 1 },
			default: 1000,
		},
		{
			displayName: 'Minimum Employees',
			name: 'employeesMin',
			type: 'number',
			typeOptions: { minValue: 1 },
			default: 1,
		},
		{
			displayName: 'Seniority Names or IDs',
			name: 'seniority',
			type: 'multiOptions',
			typeOptions: { loadOptionsMethod: 'getSeniorities' },
			default: [],
			description:
				'Any of these levels. Choose from the list, or specify IDs using an <a href="https://docs.n8n.io/code/expressions/">expression</a>.',
		},
	],
};

const filtersJson: INodeProperties = {
	displayName: 'Filters (JSON)',
	name: 'filtersJson',
	type: 'json',
	default: '{}',
	description:
		'Any filter of the API, as JSON. It is added to the filters above and wins where both set the same one. See the <a href="https://dashboard.sproutsdata.ai/docs/guides/filters">filter guide</a>.',
};

const fields: INodeProperties = {
	displayName: 'Fields to Return',
	name: 'fields',
	type: 'string',
	default: '',
	placeholder: 'e.g. account_name, domain, employee_count',
	description:
		'Only these fields of each row, separated by commas. Leave it empty for every field. The price stays the same.',
};

const includeRequest: INodeProperties = {
	displayName: 'Include Request Details',
	name: 'includeRequest',
	type: 'boolean',
	default: false,
	description:
		'Whether to add a "sproutsdata_request" field with the request IDs, the cost and the total number of matches',
};

const spendingLimit: INodeProperties = {
	displayName: 'Spending Limit per Item (USD)',
	name: 'maxCostUsd',
	type: 'number',
	typeOptions: { minValue: 0, numberPrecision: 5 },
	default: 0.15,
	description:
		'Ask for the price before every page (free) and stop before this input item costs more. Needs the dsp.usage.read scope.',
};

const searchOptions: INodeProperties = {
	displayName: 'Options',
	name: 'options',
	type: 'collection',
	placeholder: 'Add Option',
	displayOptions: {
		show: { resource: ['company', 'person', 'document'], operation: ['search'] },
	},
	default: {},
	options: [
		fields,
		filtersJson,
		includeRequest,
		{
			displayName: 'Lock Filters',
			name: 'lockFilters',
			type: 'boolean',
			default: false,
			description:
				'Whether to stop the words of the query from setting filters, so that only your own filters apply',
		},
		{
			displayName: 'Only Full Matches',
			name: 'onlyFullMatches',
			type: 'boolean',
			displayOptions: { show: { '/resource': ['company', 'person'] } },
			default: false,
			description:
				'Whether to leave out rows that meet only some of the filters. Partial rows are charged like any other.',
		},
		{
			displayName: 'Search Mode',
			name: 'mode',
			type: 'options',
			options: [
				{
					name: 'Auto',
					value: 'auto',
					description: 'An AI reading turns the words into filters',
				},
				{
					name: 'Fast',
					value: 'fast',
					description: 'The words are keywords only, so put hard conditions in the filters',
				},
			],
			default: 'auto',
			description: 'How the query is read',
		},
		spendingLimit,
	],
};

const similarOptions: INodeProperties = {
	displayName: 'Options',
	name: 'options',
	type: 'collection',
	placeholder: 'Add Option',
	displayOptions: { show: { resource: ['company'], operation: ['findSimilar'] } },
	default: {},
	options: [
		fields,
		filtersJson,
		includeRequest,
		{
			displayName: 'Match',
			name: 'combine',
			type: 'options',
			options: [
				{ name: 'All Examples Together', value: 'and' },
				{ name: 'Any One Example', value: 'or' },
			],
			default: 'and',
			description: 'What a company has to resemble',
		},
		spendingLimit,
	],
};

const lookupOptions: INodeProperties = {
	displayName: 'Options',
	name: 'options',
	type: 'collection',
	placeholder: 'Add Option',
	displayOptions: { show: { resource: ['company', 'person'], operation: ['lookup'] } },
	default: {},
	options: [includeRequest, spendingLimit],
};

const quoteOperation: INodeProperties = {
	displayName: 'Call to Price',
	name: 'quoteOperation',
	type: 'options',
	displayOptions: { show: { resource: ['account'], operation: ['getQuote'] } },
	options: [
		{ name: 'Find Similar Companies', value: 'similar' },
		{ name: 'Look Up Records', value: 'lookup' },
		{ name: 'Search (Auto Mode)', value: 'search_auto' },
		{ name: 'Search (Fast Mode)', value: 'search' },
	],
	default: 'search_auto',
	description: 'The call you want the price of',
};

const quoteRows: INodeProperties = {
	displayName: 'Rows',
	name: 'quoteRows',
	type: 'number',
	typeOptions: { minValue: 1, maxValue: 1000 },
	displayOptions: { show: { resource: ['account'], operation: ['getQuote'] } },
	default: 10,
	description: 'How many rows or records the call would return: up to 100, or 1,000 for a look-up',
};

export const properties: INodeProperties[] = [
	companyOperations,
	personOperations,
	documentOperations,
	accountOperations,
	documentCategory,
	query,
	anchors,
	lookupValues,
	lookupByCompany,
	lookupByPerson,
	employer,
	returnAll,
	returnAllNotice,
	limit,
	entityFilters,
	searchOptions,
	similarOptions,
	lookupOptions,
	quoteOperation,
	quoteRows,
];
