import { ZodError } from 'zod';
import { httpError } from '../utils/httpError.js';

export function notFound(req, res, next) {
  next(httpError(404, 'NOT_FOUND', `Route ${req.method} ${req.originalUrl} not found`));
}

// The one place where errors become JSON. Shape: { success:false, error:{ code, message, details? } }
// Stack traces are logged on the server and never sent to the client.
export function errorHandler(err, req, res, _next) {
  if (err instanceof ZodError) {
    const details = err.issues.map((issue) => ({
      field: issue.path.join('.'),
      message: issue.message,
    }));
    return res.status(400).json({
      success: false,
      error: { code: 'VALIDATION_ERROR', message: details[0].message, details },
    });
  }

  if (err.type === 'entity.parse.failed') {
    return res
      .status(400)
      .json({
        success: false,
        error: { code: 'INVALID_JSON', message: 'Request body is not valid JSON' },
      });
  }

  if (err.name === 'MulterError') {
    return res
      .status(400)
      .json({ success: false, error: { code: 'UPLOAD_ERROR', message: err.message } });
  }

  // Our own httpError() errors carry a status. Anything else is an unexpected bug.
  if (!err.status) {
    console.error(err);
    return res
      .status(500)
      .json({ success: false, error: { code: 'SERVER_ERROR', message: 'Something went wrong' } });
  }

  const error = { code: err.code, message: err.message };
  if (err.details) error.details = err.details;
  res.status(err.status).json({ success: false, error });
}
