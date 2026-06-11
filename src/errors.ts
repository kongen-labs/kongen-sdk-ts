export class KongenError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "KongenError";
  }
}

export class AuthenticationError extends KongenError {
  constructor(message = "Invalid or missing API key.") {
    super(message);
    this.name = "AuthenticationError";
  }
}

export class RateLimitError extends KongenError {
  retryAfter: number | null;
  constructor(message = "Rate limit exceeded.", retryAfter: number | null = null) {
    super(retryAfter !== null ? `${message} Retry after ${retryAfter.toFixed(1)}s.` : message);
    this.name = "RateLimitError";
    this.retryAfter = retryAfter;
  }
}

export class TokensExhaustedError extends KongenError {
  constructor(message = "No Kongen Tokens remaining. Upgrade your plan.") {
    super(message);
    this.name = "TokensExhaustedError";
  }
}

export class APIError extends KongenError {
  statusCode: number | null;
  detail: string | null;
  constructor(message = "API request failed.", statusCode: number | null = null, detail: string | null = null) {
    const parts = [message];
    if (statusCode !== null) parts.push(`Status: ${statusCode}.`);
    if (detail) parts.push(`Detail: ${detail}`);
    super(parts.join(" "));
    this.name = "APIError";
    this.statusCode = statusCode;
    this.detail = detail;
  }
}
