// Validates req.body (or req.query) with a zod schema and replaces it with the parsed data.
// Errors go to the central error middleware, which returns a 400 VALIDATION_ERROR.
export const validate =
  (schema, source = 'body') =>
  (req, res, next) => {
    try {
      req[source] = schema.parse(req[source]);
      next();
    } catch (error) {
      next(error);
    }
  };
