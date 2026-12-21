import { deepSearch } from "@/lib/deepsearch.js";
import { parseSearchParams, validateQuery, buildPayload } from "@/lib/api.js";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 120;

export async function GET(request) {
  const opts = parseSearchParams(new URL(request.url).searchParams);
  const invalid = validateQuery(opts.q);
  if (invalid) return Response.json({ error: invalid }, { status: 400 });

  const started = Date.now();
  const result = await deepSearch(opts.q, opts);
  return Response.json(buildPayload(opts, result, started));
}
