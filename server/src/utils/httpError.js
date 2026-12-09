// Creates an Error that the central error middleware turns into our JSON error shape.
// A plain function is enough here, no custom error class needed.
export function httpError(status, code, message, details) {
  const error = new Error(message);
  error.status = status;
  error.code = code;
  error.details = details;
  return error;
}
