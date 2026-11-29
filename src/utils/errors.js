// Shared application errors.
// Throw these from services; the error middleware turns them into JSON.
export class AppError extends Error {
  constructor(status, message, details) {
    super(message);
    this.status = status;
    this.details = details;
  }

  static badRequest(message = "Bad request", details) {
    return new AppError(400, message, details);
  }

  static unauthorized(message = "Unauthorized") {
    return new AppError(401, message);
  }

  static forbidden(message = "Forbidden") {
    return new AppError(403, message);
  }

  static notFound(message = "Not found") {
    return new AppError(404, message);
  }

  static conflict(message = "Conflict") {
    return new AppError(409, message);
  }
}

// Class-style versions of the same errors (used by the M3 services and middleware).
// They extend AppError, so the shared error middleware handles them the same way.
export class BadRequestError extends AppError {
  constructor(message = "Bad request", details) {
    super(400, message, details);
  }
}

export class ValidationError extends AppError {
  constructor(details = [], message = "Validation failed") {
    super(422, message, details);
  }
}

export class UnauthorizedError extends AppError {
  constructor(message = "Authentication required") {
    super(401, message);
  }
}

export class ForbiddenError extends AppError {
  constructor(message = "You do not have permission to do this") {
    super(403, message);
  }
}

export class NotFoundError extends AppError {
  constructor(message = "Resource not found") {
    super(404, message);
  }
}

export class ConflictError extends AppError {
  constructor(message = "Conflict", details) {
    super(409, message, details);
  }
}
