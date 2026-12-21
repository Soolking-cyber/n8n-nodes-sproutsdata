/* eslint-disable no-console, @n8n/community-nodes/no-restricted-globals -- a development script, not part of the package */
/**
 * Checks the requests this node sends against the API description SproutsData publishes.
 * Free: it downloads one public file and calls nothing else. Run it with `bun run check:api`.
 */
import Ajv2020 from 'ajv/dist/2020';

import {
	buildFilters,
	lookupRequest,
	searchRequest,
	similarRequest,
} from '../nodes/SproutsData/requests';

const SPEC = 'https://dashboard.sproutsdata.ai/openapi.json';
const spec = (await (await fetch(SPEC)).json()) as {
	paths: Record<
		string,
		Record<string, { requestBody?: { content: Record<string, { schema: object }> } }>
	>;
};

const ajv = new Ajv2020({ strict: false, allErrors: true, validateFormats: false });
ajv.addSchema(spec, 'spec');

const filters = buildFilters(
	{
		country: 'Vietnam, Thailand',
		industry: ['Finance'],
		seniority: ['VP'],
		title: 'owner',
		employeesMin: 10,
		employeesMax: 500,
	},
	'{"founded_year": {"gte": 2015}}',
);
const documents = [
	'academic_report',
	'funding_round',
	'job_opening',
	'market_report',
	'news_article',
	'patent',
	'trend',
];
const full = { fields: 'id, name', filters, lockFilters: true, onlyFullMatches: true } as const;

const requests = [
	searchRequest({ category: 'company', query: 'phone shops' }),
	searchRequest({ category: 'company', query: '', mode: 'fast', ...full }),
	searchRequest({ category: 'person', query: 'editors', ...full }),
	...documents.map((category) => searchRequest({ category, query: 'apartment rents' })),
	...documents.map((category) =>
		searchRequest({ category, query: 'rents', mode: 'fast', lockFilters: true, fields: 'id' }),
	),
	similarRequest({ anchors: 'stripe.com, adyen.com', combine: 'or', filters, fields: 'domain' }),
	lookupRequest({ resource: 'company', values: 'stripe.com', by: 'domain' }),
	lookupRequest({ resource: 'person', values: 'Jane Doe', by: 'name', employer: 'stripe.com' }),
	...(['search', 'search_auto', 'similar', 'lookup'] as const).map((operation) => ({
		path: '/v1/credits/quote',
		body: { operation, rows: 100, start: 0 },
	})),
];

let failed = 0;
for (const { path, body } of requests) {
	const pointer = `spec#/paths/${path.replaceAll('/', '~1')}/post/requestBody/content/application~1json/schema`;
	const isSearch = path === '/v1/search' || path === '/v1/similar';
	const sent = isSearch ? { ...body, limit: 100, cursor: 'x' } : body;
	const validate = ajv.compile({ $ref: pointer });
	if (!validate(sent)) {
		failed++;
		console.error(path, JSON.stringify(sent), ajv.errorsText(validate.errors));
	}
}

for (const path of ['/v1/credits', '/v1/search/filters/{name}']) {
	if (!spec.paths[path]?.get) {
		failed++;
		console.error(`GET ${path} is no longer in the API description`);
	}
}
console.log(`${requests.length + 2 - failed} of ${requests.length + 2} requests match the API`);
process.exit(failed ? 1 : 0);
