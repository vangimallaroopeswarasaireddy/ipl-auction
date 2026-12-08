export class HttpError extends Error {
  constructor(status, message, code = 'BAD_REQUEST', details = null) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export function asyncHandler(fn) {
  return (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
}

export function validateBody(schema) {
  return (req, res, next) => {
    const parsed = schema.safeParse(req.body ?? {});
    if (!parsed.success) {
      return res.status(400).json({
        error: parsed.error.issues?.[0]?.message || 'Validation failed',
        code: 'VALIDATION_ERROR',
        details: parsed.error.issues.map((i) => ({
          path: i.path.join('.'),
          message: i.message,
        })),
      });
    }
    req.body = parsed.data;
    return next();
  };
}

export function createErrorHandler({ logger, isProd }) {
  return (err, req, res, next) => {
    void next;
    const status = err?.status || 500;
    const code = err?.code || (status >= 500 ? 'INTERNAL_ERROR' : 'REQUEST_ERROR');

    if (status >= 500) {
      logger?.error('Unhandled server error', {
        path: req.originalUrl,
        method: req.method,
        error: err?.message,
      });
    }

    res.status(status).json({
      error: status >= 500 && isProd ? 'Internal server error' : err?.message || 'Unexpected error',
      code,
      ...(err?.details ? { details: err.details } : {}),
    });
  };
}
