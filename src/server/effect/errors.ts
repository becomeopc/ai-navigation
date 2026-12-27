import { Data } from "effect";

export class SsrfBlockedError extends Data.TaggedError("SsrfBlockedError")<{
  readonly url: string;
  readonly reason: string;
}> {}

export class NetworkFetchError extends Data.TaggedError("NetworkFetchError")<{
  readonly url: string;
  readonly status?: number;
  readonly message: string;
}> {}

export class UpstreamRateLimitError extends Data.TaggedError("UpstreamRateLimitError")<{
  readonly url: string;
  readonly retryAfterSeconds?: number;
}> {}

export class ValidationFailedError extends Data.TaggedError("ValidationFailedError")<{
  readonly message: string;
  readonly details?: unknown;
}> {}

export class NotFoundError extends Data.TaggedError("NotFoundError")<{
  readonly entity: string;
  readonly identifier: string;
}> {}

export class AiProviderError extends Data.TaggedError("AiProviderError")<{
  readonly provider: string;
  readonly message: string;
}> {}

export class SyncSourceError extends Data.TaggedError("SyncSourceError")<{
  readonly sourceSlug: string;
  readonly message: string;
}> {}

export class DatabaseError extends Data.TaggedError("DatabaseError")<{
  readonly operation: string;
  readonly message: string;
}> {}
