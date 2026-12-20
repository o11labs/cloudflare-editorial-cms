import type { Route } from "./+types/api.polls";

function sanitizePollId(raw: string | null | undefined): string | null {
  const clean = (raw ?? "").trim();
  if (!clean || !/^[a-zA-Z0-9_-]{1,64}$/.test(clean)) return null;
  return clean;
}

async function readPollCounts(
  kv: KVNamespace,
  pollId: string,
): Promise<Record<string, number>> {
  const raw = await kv.get(`poll:${pollId}`);
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const out: Record<string, number> = {};
    for (const [k, v] of Object.entries(parsed)) {
      if (/^\d+$/.test(k)) {
        out[k] = Math.max(0, Number(v) || 0);
      }
    }
    return out;
  } catch {
    return {};
  }
}

export async function loader({ request, context }: Route.LoaderArgs) {
  const url = new URL(request.url);
  const pollId = sanitizePollId(url.searchParams.get("id"));
  if (!pollId) {
    return Response.json({ error: "Valid poll id is required" }, { status: 400 });
  }
  const counts = await readPollCounts(context.cloudflare.env.CACHE_KV, pollId);
  const total = Object.values(counts).reduce((sum, n) => sum + n, 0);
  return Response.json({ pollId, counts, total });
}

export async function action({ request, context }: Route.ActionArgs) {
  if (request.method.toUpperCase() !== "POST") {
    return Response.json({ error: "Method not allowed" }, { status: 405 });
  }

  let body: { pollId?: unknown; optionIndex?: unknown } = {};
  try {
    body = (await request.json()) as { pollId?: unknown; optionIndex?: unknown };
  } catch {
    return Response.json({ error: "Invalid JSON payload" }, { status: 400 });
  }

  const pollId = sanitizePollId(
    typeof body.pollId === "string" ? body.pollId : null,
  );
  const optionIndex = Number.parseInt(String(body.optionIndex ?? ""), 10);
  if (
    !pollId ||
    !Number.isInteger(optionIndex) ||
    optionIndex < 0 ||
    optionIndex > 19
  ) {
    return Response.json(
      { error: "Valid pollId and optionIndex are required" },
      { status: 400 },
    );
  }

  const kv = context.cloudflare.env.CACHE_KV;
  const counts = await readPollCounts(kv, pollId);
  const key = String(optionIndex);
  counts[key] = (counts[key] ?? 0) + 1;
  await kv.put(`poll:${pollId}`, JSON.stringify(counts));

  const total = Object.values(counts).reduce((sum, n) => sum + n, 0);
  return Response.json({ ok: true, pollId, counts, total });
}
