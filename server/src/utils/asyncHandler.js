// Express 4 does not catch errors from async handlers, so we forward them to next().
export const asyncHandler = (fn) => (req, res, next) => {
  Promise.resolve(fn(req, res, next)).catch(next);
};
