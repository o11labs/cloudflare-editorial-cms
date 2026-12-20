import { requireAuth } from "~/lib/auth.server";
import type { Route } from "./+types/api.admin.ai";

type AiAction = "headlines" | "in_brief" | "translate";

function extractAiText(result: unknown): string {
  if (typeof result === "string") return result.trim();
  if (result && typeof result === "object") {
    const record = result as Record<string, unknown>;
    if (typeof record.response === "string") return record.response.trim();
    if (typeof record.text === "string") return record.text.trim();
  }
  return "";
}

export async function action({ request, context }: Route.ActionArgs) {
  if (request.method.toUpperCase() !== "POST") {
    return Response.json({ error: "Method not allowed" }, { status: 405 });
  }

  const env = context.cloudflare.env;
  await requireAuth(request, env, ["admin", "editor", "author"]);

  if (!env.AI) {
    return Response.json(
      {
        error:
          "Cloudflare Workers AI binding ([ai]) is not available in this environment.",
      },
      { status: 503 },
    );
  }

  let body: {
    action?: unknown;
    title?: unknown;
    contentText?: unknown;
    targetLang?: unknown;
  } = {};
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return Response.json({ error: "Invalid JSON payload" }, { status: 400 });
  }

  const aiAction = String(body.action ?? "") as AiAction;
  const title = String(body.title ?? "").trim();
  const contentText = String(body.contentText ?? "").trim().slice(0, 4000);
  const targetLang = body.targetLang === "ar" ? "ar" : "en";

  if (!["headlines", "in_brief", "translate"].includes(aiAction)) {
    return Response.json({ error: "Invalid AI action" }, { status: 400 });
  }
  if (!title && !contentText) {
    return Response.json(
      { error: "Please provide a headline or article body first." },
      { status: 400 },
    );
  }

  let prompt = "";
  if (aiAction === "headlines") {
    prompt = `You are a senior newsroom editor. Suggest 4 sharp, credible editorial headlines (max 75 characters each) for the story below. Return ONLY a JSON array of 4 strings, with no extra commentary.\n\nCurrent headline: ${title}\nBody excerpt: ${contentText.slice(0, 1200)}`;
  } else if (aiAction === "in_brief") {
    prompt = `You are a senior newsroom editor. Write a crisp 2-sentence "In Brief" summary (max 240 characters) in the same language as the article. Return ONLY the summary text.\n\nHeadline: ${title}\nBody: ${contentText.slice(0, 2000)}`;
  } else {
    const langLabel = targetLang === "ar" ? "Modern Standard Arabic" : "English";
    prompt = `Translate the following newsroom headline and summary into ${langLabel}. Return ONLY a JSON object with keys "title" and "excerpt".\n\nHeadline: ${title}\nBody excerpt: ${contentText.slice(0, 1200)}`;
  }

  try {
    const raw = await env.AI.run("@cf/meta/llama-3.1-8b-instruct", {
      messages: [
        {
          role: "system",
          content:
            "You are a concise, accurate bilingual (English & Arabic) editorial newsroom assistant.",
        },
        { role: "user", content: prompt },
      ],
      max_tokens: 400,
    });

    const text = extractAiText(raw);
    if (aiAction === "headlines") {
      const jsonMatch = text.match(/\[[\s\S]*\]/);
      let headlines: string[] = [];
      if (jsonMatch) {
        try {
          const parsed = JSON.parse(jsonMatch[0]);
          if (Array.isArray(parsed)) {
            headlines = parsed
              .filter((v): v is string => typeof v === "string" && v.trim().length > 0)
              .slice(0, 4);
          }
        } catch {
          // Fallback to line splitting below
        }
      }
      if (headlines.length === 0) {
        headlines = text
          .split("\n")
          .map((line) => line.replace(/^[\d.\-*•\s"]+|[",\s]+$/g, "").trim())
          .filter(Boolean)
          .slice(0, 4);
      }
      return Response.json({ ok: true, action: aiAction, headlines });
    }

    if (aiAction === "in_brief") {
      return Response.json({
        ok: true,
        action: aiAction,
        summary: text.replace(/^["']|["']$/g, "").trim(),
      });
    }

    const objMatch = text.match(/\{[\s\S]*\}/);
    if (objMatch) {
      try {
        const parsed = JSON.parse(objMatch[0]) as {
          title?: unknown;
          excerpt?: unknown;
        };
        return Response.json({
          ok: true,
          action: aiAction,
          translation: {
            title: typeof parsed.title === "string" ? parsed.title.trim() : "",
            excerpt:
              typeof parsed.excerpt === "string" ? parsed.excerpt.trim() : "",
          },
        });
      } catch {
        // Fallback below
      }
    }

    return Response.json({
      ok: true,
      action: aiAction,
      translation: { title: text, excerpt: "" },
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Workers AI request failed.";
    const isUnavailable = message.includes("needs to be run remotely");
    return Response.json(
      {
        error: isUnavailable
          ? "Cloudflare Workers AI requires remote mode or production deployment."
          : message,
      },
      { status: isUnavailable ? 503 : 500 },
    );
  }
}
