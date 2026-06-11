import {
  APIError,
  AuthenticationError,
  KongenError,
  RateLimitError,
  TokensExhaustedError,
} from "./errors";
import type {
  BatchTransferResult,
  LogicResult,
  KongenClientOptions,
  StructuralSignature,
  TokenUsage,
  TransferResult,
} from "./types";

const DEFAULT_BASE_URL = "https://api.kongenlabs.life";
const DEFAULT_TIMEOUT = 30_000;
const MAX_RETRIES = 3;
const INITIAL_BACKOFF = 1000;
const USER_AGENT = "kongenlabs-node/1.0.0";

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export class KongenClient {
  private apiKey: string;
  private baseUrl: string;
  private timeout: number;
  private _tokenUsage: TokenUsage | null = null;

  /** Logic LLM reasoning regime analyzer. */
  readonly logic: LogicAnalyzer;
  /** Pattern transfer scorer. */
  readonly transfer: TransferScorer;

  constructor(options: KongenClientOptions = {}) {
    const key = options.apiKey ?? process.env.KONGEN_API_KEY;
    if (!key) {
      throw new AuthenticationError("No API key provided. Pass apiKey or set KONGEN_API_KEY.");
    }
    this.apiKey = key;
    this.baseUrl = (options.baseUrl ?? DEFAULT_BASE_URL).replace(/\/+$/, "");
    this.timeout = options.timeout ?? DEFAULT_TIMEOUT;
    this.logic = new LogicAnalyzer(this);
    this.transfer = new TransferScorer(this);
  }

  /** Most recent token usage snapshot, updated after each API call. */
  get tokenUsage(): TokenUsage | null {
    return this._tokenUsage;
  }

  /** @internal */
  async _request(method: string, path: string, body?: unknown): Promise<Record<string, unknown>> {
    let backoff = INITIAL_BACKOFF;
    let lastError: Error | null = null;

    for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), this.timeout);

      let response: Response;
      try {
        response = await fetch(`${this.baseUrl}${path}`, {
          method,
          headers: {
            "X-API-Key": this.apiKey,
            "User-Agent": USER_AGENT,
            "Content-Type": "application/json",
            Accept: "application/json",
          },
          body: body !== undefined ? JSON.stringify(body) : undefined,
          signal: controller.signal,
        });
      } catch (err) {
        clearTimeout(timer);
        throw new KongenError(`Network error: ${err instanceof Error ? err.message : err}`);
      } finally {
        clearTimeout(timer);
      }

      this.updateTokenUsage(response);

      if (response.ok) {
        return (await response.json()) as Record<string, unknown>;
      }

      if (response.status === 401 || response.status === 403) {
        const detail = await this.extractDetail(response);
        throw new AuthenticationError(detail ?? "Invalid or missing API key.");
      }

      if (response.status === 402) {
        throw new TokensExhaustedError();
      }

      if (response.status === 429) {
        const retryAfter = this.parseRetryAfter(response);
        if (attempt < MAX_RETRIES) {
          const wait = retryAfter !== null ? retryAfter * 1000 : backoff;
          await sleep(wait);
          backoff *= 2;
          lastError = new RateLimitError("Rate limit exceeded.", retryAfter);
          continue;
        }
        throw new RateLimitError("Rate limit exceeded.", retryAfter);
      }

      const detail = await this.extractDetail(response);
      throw new APIError("API request failed.", response.status, detail);
    }

    if (lastError) throw lastError;
    throw new KongenError("Request failed after retries.");
  }

  private updateTokenUsage(response: Response): void {
    const used = response.headers.get("X-Kongen-Tokens-Used");
    const remaining = response.headers.get("X-Kongen-Tokens-Remaining");
    const plan = response.headers.get("X-Kongen-Plan");
    if (used !== null && remaining !== null) {
      this._tokenUsage = {
        used: parseInt(used, 10),
        remaining: parseInt(remaining, 10),
        plan: plan ?? "unknown",
      };
    }
  }

  private parseRetryAfter(response: Response): number | null {
    const value = response.headers.get("Retry-After");
    if (value !== null) {
      const parsed = parseFloat(value);
      return isNaN(parsed) ? null : parsed;
    }
    return null;
  }

  private async extractDetail(response: Response): Promise<string | null> {
    try {
      const body = (await response.json()) as Record<string, unknown>;
      return (
        (body.detail as string) ?? (body.error as string) ?? (body.message as string) ?? null
      );
    } catch {
      return null;
    }
  }
}

class LogicAnalyzer {
  constructor(private client: KongenClient) {}

  /**
   * Score text for reasoning regime.
   * @param text - The prompt to analyze.
   * @param modelHint - Optional model identifier for calibration.
   * @returns Regime classification with confidence adjustment and token accounting.
   * @cost 1 KT
   */
  async score(text: string, modelHint?: string): Promise<LogicResult> {
    const payload: Record<string, unknown> = { text };
    if (modelHint !== undefined) payload.model_hint = modelHint;
    const data = await this.client._request("POST", "/v1/logic/score", payload);
    return data as unknown as LogicResult;
  }
}

class TransferScorer {
  constructor(private client: KongenClient) {}

  /**
   * Score a single structural signature against reference patterns.
   * @param signature - 7-dimensional signal vector.
   * @param sourceDomain - Optional domain hint to exclude self-reinforcement.
   * @returns Classification with evidence and confidence adjustment.
   * @cost 50 KT
   */
  async scoreSignal(
    signature: StructuralSignature,
    sourceDomain?: string,
  ): Promise<TransferResult> {
    const payload: Record<string, unknown> = { signature };
    if (sourceDomain !== undefined) payload.source_domain = sourceDomain;
    const data = await this.client._request("POST", "/v1/transfer/score", payload);
    return data as unknown as TransferResult;
  }

  /**
   * Score multiple signatures in a single request.
   * @param signatures - Array of 7-dimensional signal vectors.
   * @param sourceDomain - Optional domain hint.
   * @returns Batch results with per-signal classifications.
   * @cost 40 KT per signal
   */
  async scoreBatch(
    signatures: StructuralSignature[],
    sourceDomain?: string,
  ): Promise<BatchTransferResult> {
    const sigDicts = signatures.map((s) => ({ signature: s }));
    const payload: Record<string, unknown> = { signatures: sigDicts };
    if (sourceDomain !== undefined) payload.source_domain = sourceDomain;
    const data = await this.client._request("POST", "/v1/transfer/score_batch", payload);
    return data as unknown as BatchTransferResult;
  }
}
