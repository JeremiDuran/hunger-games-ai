/**
 * The parts of an error that are safe to log. A database error also carries `details` with the whole rejected row,
 * and with it text that players wrote. An error can hold another one as its `cause`.
 */
function describeError(error: unknown): unknown {
  if (typeof error !== "object" || error === null) return typeof error;
  const { name, code, status, message, stack, cause } = error as Partial<Record<string, unknown>>;
  return {
    name,
    code,
    status,
    // The first line of a stack repeats the message.
    ...(typeof stack === "string" ? { stack } : { message }),
    ...(cause !== undefined && { cause: describeError(cause) }),
  };
}

/** Logs a failure on the server. Pass IDs only as `context`, never names, emails or text written by players. */
export function logError(message: string, error: unknown, context?: Record<string, string | number>) {
  console.error(message, ...(context ? [context] : []), describeError(error));
}
