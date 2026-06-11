# Kongen SDK for TypeScript

[![npm version](https://img.shields.io/npm/v/%40kongenlabs%2Fsdk.svg)](https://www.npmjs.com/package/@kongenlabs/sdk)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://opensource.org/licenses/MIT)

TypeScript/Node.js SDK for the [Kongen Labs](https://kongenlabs.life) Pattern Intelligence API -- pattern transfer scoring and LLM reasoning regime detection.

Requires Node.js 18 or later (uses the built-in `fetch`). Ships with full type definitions.

## Install

```bash
npm install @kongenlabs/sdk
```

## Quick Start

```ts
import { KongenClient } from "@kongenlabs/sdk";

const client = new KongenClient({ apiKey: "kl_live_..." });

// Logic: LLM reasoning regime detection (1 KT)
const logic = await client.logic.score("Prove that sqrt(2) is irrational");
console.log(logic.regime, logic.confidence_adj);

// Transfer: pattern scoring (50 KT)
const transfer = await client.transfer.scoreSignal({
  complexity: 0.7,
  constraint: 0.3,
  boundary: 0.8,
  coherence: 0.6,
  magnitude: 1.5,
  balance: 2.33,
  gradient: 0.5,
});
console.log(transfer.classification, transfer.confidence);
```

## Authentication

Get your API key at [garden.kongenlabs.life](https://garden.kongenlabs.life).

```ts
// Pass directly
const client = new KongenClient({ apiKey: "kl_live_..." });

// Or set the environment variable
// export KONGEN_API_KEY=kl_live_...
const client = new KongenClient();
```

The constructor also accepts `baseUrl` and `timeout` (milliseconds, default 30000):

```ts
const client = new KongenClient({
  apiKey: "kl_live_...",
  timeout: 60_000,
});
```

## Batch Scoring

Score multiple signals at a discount (40 KT per signal instead of 50):

```ts
import type { StructuralSignature } from "@kongenlabs/sdk";

const signals: StructuralSignature[] = [
  { complexity: 0.7, constraint: 0.3, boundary: 0.8, coherence: 0.6, magnitude: 1.5, balance: 2.33, gradient: 0.5 },
  { complexity: 0.5, constraint: 0.6, boundary: 0.4, coherence: 0.7, magnitude: 1.1, balance: 0.83, gradient: 0.3 },
];

const batch = await client.transfer.scoreBatch(signals);
for (const r of batch.results) {
  console.log(`${r.classification}: adj=${r.confidence_adj.toFixed(3)}`);
}
console.log(`Used ${batch.total_tokens_used} KT, ${batch.tokens_remaining} remaining`);
```

Both `scoreSignal` and `scoreBatch` accept an optional second argument, `sourceDomain`, a domain hint that excludes same-domain patterns from the returned evidence:

```ts
const result = await client.transfer.scoreSignal(signature, "finance");
```

## Error Handling

```ts
import {
  AuthenticationError,
  TokensExhaustedError,
  RateLimitError,
  APIError,
} from "@kongenlabs/sdk";

try {
  const result = await client.logic.score("...");
} catch (err) {
  if (err instanceof TokensExhaustedError) {
    console.log("Out of tokens -- add a payment method");
  } else if (err instanceof RateLimitError) {
    console.log(`Rate limited. Retry after ${err.retryAfter}s`);
  } else if (err instanceof APIError) {
    console.log(`API error ${err.statusCode}: ${err.detail}`);
  }
}
```

The client automatically retries rate-limited (429) requests up to 3 times with exponential backoff, honoring the `Retry-After` header, before throwing `RateLimitError`. All errors extend `KongenError`.

## Token Usage

Every API call consumes Kongen Tokens (KT). The client tracks your balance from response headers; check the most recent snapshot after any call:

```ts
const usage = client.tokenUsage;
if (usage) {
  console.log(`${usage.remaining} KT remaining on plan '${usage.plan}'`);
}
```

| Method | Cost |
|--------|------|
| `logic.score()` | 1 KT ($0.0007) |
| `transfer.scoreSignal()` | 50 KT ($0.035) |
| `transfer.scoreBatch()` | 40 KT per signal ($0.028) |

## Pricing

**Pay-as-you-go.** Every account gets 1,000 free Kongen Tokens on signup — no credit card required. Above the free allowance, each Kongen Token costs **$0.0007**. No subscriptions, no commitments. Billed monthly based on actual usage.

Enterprise customers can negotiate custom volume pricing -- contact sales@kongenlabs.life.

## MCP Integration

To use Kongen with LLM agents over the Model Context Protocol, install the separate [`kongenlabs-mcp`](https://pypi.org/project/kongenlabs-mcp/) server package (Python):

```bash
pip install kongenlabs-mcp
```

It exposes `score_prompt`, `transfer_score`, `check_usage`, and `route_model` as MCP tools backed by the same API.

## Documentation

- [API Documentation](https://kongenlabs.life/docs)
- [Dashboard & API Keys](https://garden.kongenlabs.life)
- [Website](https://kongenlabs.life)
- [Source](https://github.com/kongen-labs/kongen-sdk-ts)

## License

MIT -- see [LICENSE](LICENSE) for details.
