# n8n-nodes-sproutsdata

An [n8n](https://n8n.io) community node for [SproutsData](https://sproutsdata.ai), a business-data API. It searches companies, people and business documents, finds similar companies and looks up full records, and it can stop before an input item costs more than you allow.

SproutsData's own n8n guide connects its MCP server to the AI Agent node. This node is for ordinary workflows, where each step is fixed and you want rows out, one item each.

Made by [Eno Vietnam](https://eno.vn), a SproutsData customer. It is not an official SproutsData product. We receive SproutsData account credit for publishing it.

## What it does

| Resource | Operation | API endpoint |
| --- | --- | --- |
| Company | Search | `POST /v1/search` |
| Company | Find Similar | `POST /v1/similar` |
| Company | Look Up | `POST /v1/entities/companies` |
| Person | Search | `POST /v1/search` |
| Person | Look Up | `POST /v1/entities/people` |
| Document | Search news, job openings, funding rounds, patents, market reports, academic reports or trends | `POST /v1/search` |
| Account | Get Balance | `GET /v1/credits` |
| Account | Get Quote | `POST /v1/credits/quote` |

The lists of industries and seniority levels come from `GET /v1/search/filters/{name}`, so you always pick a spelling the index knows.

## Money

Every row of a search is charged, so the node is careful with your balance:

- **Spending Limit per Item.** With this option on, the node asks for the price before every page (free). If the first page is over the limit, nothing runs. If a later page would go over it, you keep the rows already paid for and n8n shows why it stopped. The limit is per input item: 100 items with a limit of $0.15 can cost up to $15. A limit that cannot be read, such as an expression that finds nothing, stops the item instead of lifting the limit.
- **Retries are not charged twice.** Every request has an idempotency key made from the execution, the item and the request. n8n's "Retry On Fail" sends the same key again, and SproutsData charges a key once per UTC day. If a page still fails after the retries, the item fails and gives no rows. Running the workflow again starts a new execution with new keys, so its pages are charged again.
- **Include Request Details** adds the request IDs and the cost to each row. The request ID is what SproutsData asks for when you report a wrong record.

## Install

You need a self-hosted n8n. As its owner or an admin, open **Settings → Community Nodes → Install**, enter `n8n-nodes-sproutsdata`, tick that you understand the risks and install. Or install it by hand, then restart n8n:

```bash
mkdir -p ~/.n8n/nodes && cd ~/.n8n/nodes
npm install n8n-nodes-sproutsdata
```

In Docker, run those inside the container, where the folder is `/home/node/.n8n/nodes`.

The package is published from this repository by GitHub Actions, with npm provenance.

To run it from source instead, build it and point n8n at the folder:

```bash
git clone https://github.com/Soolking-cyber/n8n-nodes-sproutsdata
cd n8n-nodes-sproutsdata
bun install --ignore-scripts
bun run build
N8N_CUSTOM_EXTENSIONS="$PWD" n8n start
```

In this setup n8n calls the node `CUSTOM.sproutsData`.

## Credentials

Create an API key under **API Keys** in the [SproutsData dashboard](https://dashboard.sproutsdata.ai/api-keys) and give it only what you use:

| Scope | Needed for |
| --- | --- |
| `dsp.search.read` | search, similar companies, the filter lists, the credential test |
| `dsp.entities.read` | looking up records |
| `dsp.usage.read` | balance, quotes and the spending limit |

There are no test keys: every key spends real money. The credential test in n8n is free.

## Example

[`examples/phone-shops-in-vietnam.json`](examples/phone-shops-in-vietnam.json) finds 20 phone shops and refuses to spend more than $0.05. Import it and choose your credential. If you use `N8N_CUSTOM_EXTENSIONS`, replace the node type `n8n-nodes-sproutsdata.sproutsData` with `CUSTOM.sproutsData` first.

## Tested

Unit tests cover every operation, retries and the spending limit. On 21 December 2026 the node also ran in n8n 2.50 against a stand-in for the API, and its operations ran against the live API: search, similar companies, look-up, news, balance, quote, both option lists and the refusal above the spending limit.

## Not covered

Agent runs, contact enrichment (emails and phone numbers), org charts, relationships, lists and exports.

People searches return personal data. You are responsible for having a lawful reason to use it.

## Development

```bash
bun test            # unit tests, no network
bun run check:api   # checks the requests against SproutsData's published API description, free
bun run lint
bun run build
```

The node is written in the programmatic style because one run can need several calls that depend on each other: a quote, a page, the next quote.

## License

[MIT](LICENSE.md)
