import type { ErrorCode } from '@ft/contracts';

/** Base class for errors that are safe to show to API clients. */
export class AppError extends Error {
  constructor(
    readonly statusCode: number,
    readonly code: ErrorCode,
    message: string,
    readonly reason?: string,
    readonly details?: unknown,
  ) {
    super(message);
    this.name = new.target.name;
  }
}

export class ValidationError extends AppError {
  constructor(message: string, details?: unknown) {
    super(400, 'VALIDATION_FAILED', message, undefined, details);
  }
}
export class UnauthenticatedError extends AppError {
  constructor(message = 'Please sign in to continue') {
    super(401, 'UNAUTHENTICATED', message);
  }
}
export class ForbiddenError extends AppError {
  constructor(message = 'You do not have permission to do this') {
    super(403, 'FORBIDDEN', message);
  }
}
export class NotFoundError extends AppError {
  constructor(message = 'Not found') {
    super(404, 'NOT_FOUND', message);
  }
}
export class ConflictError extends AppError {
  constructor(reason: string, message: string) {
    super(409, 'CONFLICT', message, reason);
  }
}
/** A request that is well-formed but breaks a business rule (group full, deadline passed...). */
export class BusinessRuleError extends AppError {
  constructor(reason: string, message: string) {
    super(422, 'BUSINESS_RULE', message, reason);
  }
}
export class UpstreamUnavailableError extends AppError {
  constructor(message = 'A dependent service is unavailable, please retry shortly') {
    super(503, 'UPSTREAM_UNAVAILABLE', message);
  }
}
