import { deepSearch } from "@/lib/deepsearch.js";
import { getPivots } from "@/lib/pivots.js";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 120;

// Streaming search: emits newline-delimited JSON events as the investigation
// runs, so the client can render results live and show a progress bar.
// Events: seeds | progress | group | variant | done | error (see deepSearch).
export async function GET(request) {
  const { searchParams } = new URL(request.url);
  const q = searchParams.get("q") || "";
  const deep = searchParams.get("deep") === "1";
  const variants = searchParams.get("vars") !== "0";
  const scan = searchParams.get("scan") === "1";
  const categories = (searchParams.get("cats") || "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);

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

      if (!q.trim()) {
        send({ type: "error", error: "Requête vide." });
        controller.close();
        return;
      }
      if (q.length > 400) {
        send({ type: "error", error: "Requête trop longue." });
        controller.close();
        return;
      }

      try {
        const result = await deepSearch(q, {
          deep,
          variants,
          scan,
          categories,
          onEvent: send,
        });

        // External-tool pivots, merged across seeds (same as the plain endpoint).
        const pivotMap = new Map();
        for (const s of result.seeds) {
          if (!s.kinds.length) continue;
          for (const grp of getPivots({ kinds: s.kinds, parts: s.parts })) {
            const existing = pivotMap.get(grp.category) || [];
            const seen = new Set(existing.map((t) => t.url));
            for (const t of grp.tools) if (!seen.has(t.url)) existing.push(t);
            pivotMap.set(grp.category, existing);
          }
        }
        const pivots = [...pivotMap.entries()].map(([category, tools]) => ({
          category,
          tools,
        }));

        send({
          type: "done",
          query: q,
          deep,
          variants,
          scan,
          seeds: result.seeds,
          pivotCount: result.pivotCount,
          variantCount: result.variantCount,
          tookMs: Date.now() - started,
          graph: result.graph,
          pivots,
        });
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
