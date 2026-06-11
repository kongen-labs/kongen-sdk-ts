/**
 * Organism creation and lifecycle management for TypeScript.
 *
 * Mirrors the Python SDK's three-level system:
 *   Level 0: Raw float arrays
 *   Level 1: Named fields with semantic roles
 *   Level 2: Full collective (outcomes + analogies)
 *
 * @example
 * ```ts
 * import { KongenClient } from 'kongenlabs';
 *
 * const client = new KongenClient({ apiKey: 'kl_live_...' });
 *
 * // Level 1: Schema with semantic roles
 * const org = await client.organisms.create({
 *   name: 'weather-ryu',
 *   domain: 'meteorology',
 *   schema: {
 *     temperature: { role: 'growth', normalization: 'symmetric' },
 *     pressure:    { role: 'constraint', normalization: 'positive_unbounded' },
 *     humidity:    { role: 'boundary', normalization: 'zero_to_one' },
 *   },
 * });
 *
 * const result = await org.observe({
 *   temperature: 28.5,
 *   pressure: 1013.25,
 *   humidity: 0.65,
 * });
 *
 * console.log(result.classification, result.confidence);
 * ```
 */

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export type FieldRole =
  | 'growth'
  | 'constraint'
  | 'boundary'
  | 'stability'
  | 'coherence'
  | 'diffusion'
  | 'intent';

export type NormalizationHint =
  | 'zero_to_one'
  | 'positive_unbounded'
  | 'symmetric'
  | 'ratio'
  | 'count'
  | 'auto';

export interface FieldSpec {
  role: FieldRole;
  description?: string;
  normalization?: NormalizationHint;
  weight?: number;
}

export interface CreateOrganismOptions {
  name: string;
  domain: string;
  description?: string;
  version?: string;
  schema?: Record<string, FieldSpec>;
  outcomesEnabled?: boolean;
  analogiesWebhook?: string;
}

export interface ObservationResult {
  pattern_id: string;
  classification: string;
  confidence: number;
  confidence_adj: number;
  evidence: CrossDomainEvidence[];
  tokens_used: number;
  tokens_remaining: number;
  request_id: string;
}

export interface CrossDomainEvidence {
  source_domain: string;
  similarity: number;
  sample_count: number;
}

export interface OutcomeResult {
  pattern_id: string;
  accepted: boolean;
  transfer_impact: number | null;
  tokens_used: number;
  tokens_remaining: number;
}

export interface AnalogyNotification {
  analogy_id: string;
  your_pattern_id: string;
  source_domain_id: string;
  similarity: number;
  source_outcome: 'positive' | 'negative';
  source_magnitude: number;
  suggested_adj: number;
  timestamp: string;
}

export interface OrganismHealthReport {
  organism_id: string;
  status: 'active' | 'idle' | 'degraded';
  total_observations: number;
  total_outcomes: number;
  classification_distribution: Record<string, number>;
  cross_domain_matches: number;
  last_observation_at: string | null;
}

interface OrganismRegistration {
  organism_id: string;
  name: string;
  domain: string;
  level: number;
  vector_size: number;
  api_key_scoped: boolean;
  tokens_used: number;
  tokens_remaining: number;
}

// ---------------------------------------------------------------------------
// Organism class
// ---------------------------------------------------------------------------

export class Organism {
  private client: KongenClientLike;
  private registration: OrganismRegistration;
  private config: CreateOrganismOptions;

  constructor(
    client: KongenClientLike,
    registration: OrganismRegistration,
    config: CreateOrganismOptions,
  ) {
    this.client = client;
    this.registration = registration;
    this.config = config;
  }

  get organismId(): string { return this.registration.organism_id; }
  get name(): string { return this.config.name; }
  get domain(): string { return this.config.domain; }
  get level(): number { return this.registration.level; }
  get vectorSize(): number { return this.registration.vector_size; }

  /**
   * Submit an observation for pattern classification.
   *
   * @param data - Level 0: number array. Level 1+: field name-value object.
   * @param metadata - Optional metadata (not used for classification).
   * @returns Pattern classification with cross-domain evidence.
   *
   * @example
   * ```ts
   * // Level 0
   * const result = await org.observe([0.7, 0.3, 0.8, 0.6, 1.5, 2.33, 0.5]);
   *
   * // Level 1
   * const result = await org.observe({ temperature: 28.5, pressure: 1013.25 });
   * ```
   */
  async observe(
    data: number[] | Record<string, number>,
    metadata?: Record<string, unknown>,
  ): Promise<ObservationResult> {
    const payload = this.buildObservePayload(data, metadata);
    return this.client.request<ObservationResult>(
      'POST',
      `/v1/organisms/${this.organismId}/observe`,
      payload,
    );
  }

  /**
   * Submit multiple observations in a batch (40 KT each vs 50 KT single).
   */
  async observeBatch(
    observations: Array<number[] | Record<string, number>>,
    metadata?: Array<Record<string, unknown>>,
  ): Promise<ObservationResult[]> {
    const items = observations.map((obs, i) =>
      this.buildObservePayload(obs, metadata?.[i]),
    );
    const resp = await this.client.request<{ results: ObservationResult[] }>(
      'POST',
      `/v1/organisms/${this.organismId}/observe_batch`,
      { observations: items },
    );
    return resp.results;
  }

  /**
   * Report a pattern outcome (Level 2 only).
   */
  async reportOutcome(opts: {
    patternId: string;
    success: boolean;
    magnitude?: number;
    exitReason?: string;
    metadata?: Record<string, unknown>;
  }): Promise<OutcomeResult> {
    if (!this.config.outcomesEnabled) {
      throw new Error(
        `Outcomes not enabled for organism '${this.name}'. ` +
        `Create with outcomesEnabled: true.`,
      );
    }
    return this.client.request<OutcomeResult>(
      'POST',
      `/v1/organisms/${this.organismId}/outcomes`,
      {
        pattern_id: opts.patternId,
        success: opts.success,
        magnitude: opts.magnitude ?? 0.0,
        exit_reason: opts.exitReason ?? 'manual',
        metadata: opts.metadata,
      },
    );
  }

  /**
   * Poll for cross-domain analogy notifications (Level 2 only).
   */
  async getAnalogies(opts?: {
    since?: string;
    limit?: number;
  }): Promise<AnalogyNotification[]> {
    const params = new URLSearchParams();
    if (opts?.since) params.set('since', opts.since);
    if (opts?.limit) params.set('limit', String(opts.limit));
    const qs = params.toString();
    const path = `/v1/organisms/${this.organismId}/analogies${qs ? '?' + qs : ''}`;
    const resp = await this.client.request<{ analogies: AnalogyNotification[] }>(
      'GET', path,
    );
    return resp.analogies;
  }

  /**
   * Get organism health and statistics.
   */
  async health(): Promise<OrganismHealthReport> {
    return this.client.request<OrganismHealthReport>(
      'GET',
      `/v1/organisms/${this.organismId}/health`,
    );
  }

  /**
   * Delete this organism and all its data. Irreversible.
   */
  async delete(): Promise<void> {
    await this.client.request('DELETE', `/v1/organisms/${this.organismId}`);
  }

  private buildObservePayload(
    data: number[] | Record<string, number>,
    metadata?: Record<string, unknown>,
  ): Record<string, unknown> {
    const payload: Record<string, unknown> = {};

    if (Array.isArray(data)) {
      if (this.config.schema && this.level > 0) {
        throw new Error(
          `Organism '${this.name}' has a schema (Level ${this.level}). ` +
          `Pass an object with field names, not an array.`,
        );
      }
      if (data.length !== this.vectorSize) {
        throw new Error(`Expected ${this.vectorSize} values, got ${data.length}.`);
      }
      payload.values = data;
    } else {
      if (!this.config.schema) {
        throw new Error(
          `Organism '${this.name}' has no schema (Level 0). ` +
          `Pass an array of ${this.vectorSize} numbers.`,
        );
      }
      const expected = new Set(Object.keys(this.config.schema));
      const provided = new Set(Object.keys(data));
      const missing = [...expected].filter(k => !provided.has(k));
      if (missing.length > 0) {
        throw new Error(`Missing fields: ${missing.join(', ')}`);
      }
      payload.fields = data;
    }

    if (metadata) payload.metadata = metadata;
    return payload;
  }
}

// ---------------------------------------------------------------------------
// OrganismManager -- accessed via client.organisms
// ---------------------------------------------------------------------------

/** Minimal interface the Organism class needs from the client. */
interface KongenClientLike {
  request<T>(method: string, path: string, body?: unknown): Promise<T>;
}

export class OrganismManager {
  private client: KongenClientLike;

  constructor(client: KongenClientLike) {
    this.client = client;
  }

  /**
   * Register a new organism.
   *
   * @example
   * ```ts
   * const org = await client.organisms.create({
   *   name: 'weather-ryu',
   *   domain: 'meteorology',
   *   schema: {
   *     temperature: { role: 'growth' },
   *     pressure:    { role: 'constraint' },
   *   },
   * });
   * ```
   */
  async create(opts: CreateOrganismOptions): Promise<Organism> {
    const payload: Record<string, unknown> = {
      name: opts.name,
      domain: opts.domain,
    };
    if (opts.description) payload.description = opts.description;
    if (opts.version) payload.version = opts.version;
    if (opts.schema) payload.schema_fields = opts.schema;
    if (opts.outcomesEnabled) payload.outcomes_enabled = true;
    if (opts.analogiesWebhook) payload.analogies_webhook = opts.analogiesWebhook;

    const reg = await this.client.request<OrganismRegistration>(
      'POST', '/v1/organisms', payload,
    );
    return new Organism(this.client, reg, opts);
  }

  /** Retrieve an existing organism by name or ID. */
  async get(nameOrId: string): Promise<Organism> {
    const resp = await this.client.request<{
      registration: OrganismRegistration;
      config: CreateOrganismOptions;
    }>('GET', `/v1/organisms/${nameOrId}`);
    return new Organism(this.client, resp.registration, resp.config);
  }

  /** List all organisms under the current API key. */
  async list(): Promise<Array<Record<string, unknown>>> {
    const resp = await this.client.request<{
      organisms: Array<Record<string, unknown>>;
    }>('GET', '/v1/organisms');
    return resp.organisms;
  }
}
