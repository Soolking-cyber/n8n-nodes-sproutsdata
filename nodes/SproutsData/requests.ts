import type { IDataObject } from 'n8n-workflow';

import type { PagedRequest } from './transport';

/** Mistakes in the node's own fields, found before anything is sent. */
export class InputError extends Error {}

export function splitList(value: string): string[] {
	return value
		.split(/[,\n]/)
		.map((part) => part.trim())
		.filter(Boolean);
}

/** A field can hold an expression that finds nothing. That must never read as "no limit". */
export function readLimit(value: unknown): number {
	const limit = typeof value === 'string' && value.trim() ? Number(value) : value;
	if (typeof limit !== 'number' || !Number.isInteger(limit) || limit < 1) {
		throw new InputError('"Limit" has to be a whole number of 1 or more');
	}
	return limit;
}

export function readSpendingLimit(value: unknown): number {
	const limit = typeof value === 'string' && value.trim() ? Number(value) : value;
	if (typeof limit !== 'number' || !Number.isFinite(limit) || limit < 0) {
		throw new InputError('"Spending Limit per Item (USD)" has to be an amount such as 0.15');
	}
	return limit;
}

function readJson(text: string): unknown {
	try {
		return JSON.parse(text);
	} catch {
		return undefined;
	}
}

export function parseFilters(json: unknown): IDataObject {
	if (json === undefined || json === null || json === '') return {};
	const parsed = typeof json === 'string' ? readJson(json) : json;
	if (parsed === undefined) throw new InputError('"Filters (JSON)" is not valid JSON');
	if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
		throw new InputError(
			'"Filters (JSON)" has to be an object, such as {"founded_year": {"gte": 2015}}',
		);
	}
	return parsed as IDataObject;
}

export interface SimpleFilters {
	country?: string;
	industry?: string[];
	title?: string;
	employeesMin?: number;
	employeesMax?: number;
	seniority?: string[];
}

export function buildFilters(simple: SimpleFilters, json: unknown): IDataObject | undefined {
	const filters: IDataObject = {};

	const countries = splitList(simple.country ?? '');
	if (countries.length) {
		filters.geo = { places: countries.map((value) => ({ value, level: 'country' })) };
	}
	const titles = splitList(simple.title ?? '');
	if (titles.length) filters.title = { include: titles };
	if (simple.industry?.length) filters.industry = { include: simple.industry };
	if (simple.seniority?.length) filters.seniority = { include: simple.seniority };

	const { employeesMin, employeesMax } = simple;
	if (employeesMin !== undefined || employeesMax !== undefined) {
		if (employeesMin !== undefined && employeesMax !== undefined && employeesMin > employeesMax) {
			throw new InputError('"Minimum Employees" is higher than "Maximum Employees"');
		}
		filters.employee_count = {
			...(employeesMin !== undefined ? { gte: employeesMin } : {}),
			...(employeesMax !== undefined ? { lte: employeesMax } : {}),
		};
	}

	Object.assign(filters, parseFilters(json));
	// The API refuses an empty filter object.
	return Object.keys(filters).length ? filters : undefined;
}

type Request = Pick<PagedRequest, 'path' | 'body' | 'operation'>;

export interface SearchInput {
	category: string;
	query: string;
	filters?: IDataObject;
	fields?: string;
	mode?: 'auto' | 'fast';
	lockFilters?: boolean;
	onlyFullMatches?: boolean;
}

export function searchRequest(input: SearchInput): Request {
	const query = input.query.trim();
	if (!query && !input.filters) {
		throw new InputError('Write a query, set a filter, or both');
	}
	const mode = input.mode ?? 'auto';
	const isEntity = input.category === 'company' || input.category === 'person';
	const fields = splitList(input.fields ?? '');

	// Billed as a fast search: fast mode, and locked filters without words to read or on documents.
	const isFast = mode === 'fast' || (Boolean(input.lockFilters) && (!query || !isEntity));

	return {
		path: '/v1/search',
		operation: isFast ? 'search' : 'search_auto',
		body: {
			category: input.category,
			mode,
			...(query ? { query } : {}),
			...(input.filters ? { filters: input.filters } : {}),
			...(fields.length ? { fields } : {}),
			...(input.lockFilters ? { lock_filters: true } : {}),
			...(isEntity && input.onlyFullMatches ? { partial_matches: false } : {}),
		},
	};
}

export function similarRequest(input: {
	anchors: string;
	combine?: 'and' | 'or';
	filters?: IDataObject;
	fields?: string;
}): Request {
	const anchors = splitList(input.anchors);
	if (anchors.length < 1 || anchors.length > 10) {
		throw new InputError(`Name 1 to 10 example companies (there are ${anchors.length})`);
	}
	const fields = splitList(input.fields ?? '');
	return {
		path: '/v1/similar',
		operation: 'similar',
		body: {
			anchors: anchors.map((value) => ({ value, by: 'auto' })),
			combine: input.combine ?? 'and',
			...(input.filters ? { filters: input.filters } : {}),
			...(fields.length ? { fields } : {}),
		},
	};
}

export function lookupRequest(input: {
	resource: 'company' | 'person';
	values: string;
	by: string;
	employer?: string;
}): Request {
	// Names hold commas of their own ("Acme, Inc."), and each value found is charged.
	const values =
		input.by === 'name'
			? input.values
					.split('\n')
					.map((name) => name.trim())
					.filter(Boolean)
			: splitList(input.values);
	if (values.length < 1 || values.length > 50) {
		throw new InputError(`Give 1 to 50 values to look up (there are ${values.length})`);
	}
	const company = input.resource === 'person' ? (input.employer ?? '').trim() : '';
	const isName = (value: string) => input.by === 'name' || !/[/:]|^d\d_/.test(value);
	return {
		path: input.resource === 'company' ? '/v1/entities/companies' : '/v1/entities/people',
		operation: 'lookup',
		body: {
			by: input.by,
			ids: values.map((value) => (company && isName(value) ? { name: value, company } : value)),
		},
	};
}
