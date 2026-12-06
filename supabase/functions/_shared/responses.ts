export class HttpError extends Error {
  readonly status: number;
  readonly details?: unknown;

  constructor(status: number, message: string, details?: unknown) {
    super(message);
    this.name = "HttpError";
    this.status = status;
    this.details = details;
  }
}

export function json(
  status: number,
  body: Record<string, unknown>,
  extraHeaders: Record<string, string> = {},
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json",
      ...extraHeaders,
    },
  });
}

export function errorResponse(
  err: unknown,
  extraHeaders: Record<string, string> = {},
): Response {
  if (err instanceof HttpError) {
    const payload: Record<string, unknown> = { error: err.message };
    if (err.details !== undefined) {
      payload.details = err.details;
    }
    return json(err.status, payload, extraHeaders);
  }

  // Never leak internal messages, stack traces, secrets, or passwords.
  return json(500, { error: "Internal server error" }, extraHeaders);
}
