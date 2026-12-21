import type {
	IAuthenticateGeneric,
	Icon,
	ICredentialTestRequest,
	ICredentialType,
	INodeProperties,
} from 'n8n-workflow';

export class SproutsDataApi implements ICredentialType {
	name = 'sproutsDataApi';

	displayName = 'SproutsData API';

	icon: Icon = {
		light: 'file:../icons/sproutsdata.svg',
		dark: 'file:../icons/sproutsdata.dark.svg',
	};

	documentationUrl = 'https://dashboard.sproutsdata.ai/docs/authentication';

	properties: INodeProperties[] = [
		{
			displayName: 'API Key',
			name: 'apiKey',
			type: 'string',
			typeOptions: { password: true },
			default: '',
			required: true,
			description:
				'Create it under API Keys in the SproutsData dashboard. Scopes this node uses: dsp.search.read (search, similar companies), dsp.entities.read (look up records) and dsp.usage.read (balance, quotes, spending limit).',
		},
	];

	authenticate: IAuthenticateGeneric = {
		type: 'generic',
		properties: {
			headers: {
				'X-API-Key': '={{$credentials.apiKey}}',
			},
		},
	};

	// Free call: it lists the spellings of one filter and needs only dsp.search.read.
	test: ICredentialTestRequest = {
		request: {
			baseURL: 'https://api.sproutsdata.ai',
			url: '/v1/search/filters/seniority',
			method: 'GET',
		},
	};
}
