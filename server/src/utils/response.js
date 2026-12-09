// Every success response has the same shape: { success: true, data, message? }
export function sendSuccess(res, data, message, status = 200) {
  const body = { success: true, data };
  if (message) body.message = message;
  res.status(status).json(body);
}
