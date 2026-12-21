import { deepSearch } from "@/lib/deepsearch.js";
import { parseSearchParams, validateQuery, buildPayload } from "@/lib/api.js";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 120;

// Streaming search: emits newline-delimited JSON events as the investigation
// runs, so the client can render results live and show a progress bar.
// Events: seeds | progress | group | variant | analysis | done | error.
export async function GET(request) {
  const opts = parseSearchParams(new URL(request.url).searchParams);
  const encoder = new TextEncoder();
  const started = Date.now();

  const stream = new ReadableStream({
    async start(controller) {
      let open = true;
      const send = (obj) => {
        if (!open) return;
        try {
          controller.enqueue(encoder.encode(JSON.stringify(obj) + "\n"));
        } catch {
          open = false;
        }
      };

      const invalid = validateQuery(opts.q);
      if (invalid) {
        send({ type: "error", error: invalid });
        controller.close();
        return;
      }

      try {
        // The final "done" payload already carries the analysis.
        const result = await deepSearch(opts.q, {
          ...opts,
          // The client closing the stream (stop button) ends the search early.
          signal: request.signal,
          onEvent: (e) => e.type !== "analysis" && send(e),
        });
        send({ type: "done", ...buildPayload(opts, result, started) });
      } catch (err) {
        send({ type: "error", error: String(err?.message || err) });
      } finally {
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "application/x-ndjson; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}
