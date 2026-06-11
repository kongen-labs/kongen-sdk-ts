/** 7-dimensional signal vector for pattern scoring. */
export interface StructuralSignature {
  complexity: number;
  constraint: number;
  boundary: number;
  coherence: number;
  magnitude: number;
  balance: number;
  gradient: number;
}

/** Result from Logic LLM reasoning regime detection. */
export interface LogicResult {
  regime: string;
  confidence_adj: number;
  recommended_tokens: number;
  tokens_used: number;
  tokens_remaining: number;
  request_id: string;
  watermark: string;
}

/** Result from pattern transfer scoring. */
export interface TransferResult {
  classification: string;
  confidence: number;
  confidence_adj: number;
  evidence: Evidence[];
  tokens_used: number;
  tokens_remaining: number;
  request_id: string;
  watermark: string;
}

/** Pattern evidence entry. */
export interface Evidence {
  source_domain: string;
  pattern_type: string;
  similarity: number;
  sample_count: number;
}

/** Result from batch pattern transfer scoring. */
export interface BatchTransferResult {
  results: TransferResult[];
  total_tokens_used: number;
  tokens_remaining: number;
}

/** Current token usage and plan information. */
export interface TokenUsage {
  used: number;
  remaining: number;
  plan: string;
}

/** Options for KongenClient constructor. */
export interface KongenClientOptions {
  apiKey?: string;
  baseUrl?: string;
  timeout?: number;
}
