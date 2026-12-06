const DEFAULT_ALLOWED_ORIGINS = "http://localhost:5173";

export interface CorsResult {
  allowed: boolean;
  headers: Record<string, string>;
}

export function parseAllowedOrigins(raw?: string): Set<string> {
  const source = raw && raw.trim().length > 0 ? raw : DEFAULT_ALLOWED_ORIGINS;
  return new Set(
    source
      .split(",")
      .map((origin) => origin.trim())
      .filter((origin) => origin.length > 0 && origin !== "*"),
  );
}

export function getCorsHeaders(
  req: Request,
  allowedOriginsRaw?: string,
  allowedMethods = "POST, OPTIONS",
): CorsResult {
  const allowedOrigins = parseAllowedOrigins(
    allowedOriginsRaw ?? Deno.env.get("ALLOWED_ORIGINS"),
  );
  const origin = req.headers.get("origin");

  if (!origin) {
    return { allowed: true, headers: { Vary: "Origin" } };
  }

  if (!allowedOrigins.has(origin)) {
    return { allowed: false, headers: { Vary: "Origin" } };
  }

  return {
    allowed: true,
    headers: {
      "Access-Control-Allow-Origin": origin,
      "Access-Control-Allow-Headers":
        "authorization, x-client-info, apikey, content-type",
      "Access-Control-Allow-Methods": allowedMethods,
      Vary: "Origin",
    },
  };
}

export function handlePreflight(
  req: Request,
  allowedOriginsRaw?: string,
  allowedMethods = "POST, OPTIONS",
): { preflightResponse: Response | null; cors: CorsResult } {
  const cors = getCorsHeaders(req, allowedOriginsRaw, allowedMethods);

  if (!cors.allowed) {
    return {
      preflightResponse: new Response(
        JSON.stringify({ error: "Origin not allowed" }),
        {
          status: 403,
          headers: {
            "Content-Type": "application/json",
            ...cors.headers,
          },
        },
      ),
      cors,
    };
  }

  if (req.method === "OPTIONS") {
    return {
      preflightResponse: new Response(null, {
        status: 204,
        headers: cors.headers,
      }),
      cors,
    };
  }

  return { preflightResponse: null, cors };
}
