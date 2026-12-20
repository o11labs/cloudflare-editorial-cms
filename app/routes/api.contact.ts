import { getDb } from "~/db/client";
import { contactSubmissions } from "~/db/schema";
import { verifyTurnstile } from "~/lib/auth.server";
import type { Route } from "./+types/api.contact";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

async function parseBody(request: Request): Promise<Record<string, string>> {
  const contentType = request.headers.get("Content-Type") ?? "";
  if (contentType.includes("application/json")) {
    const json = (await request.json().catch(() => ({}))) as Record<
      string,
      unknown
    >;
    return {
      name: typeof json.name === "string" ? json.name : "",
      email: typeof json.email === "string" ? json.email : "",
      subject: typeof json.subject === "string" ? json.subject : "",
      message: typeof json.message === "string" ? json.message : "",
      website: typeof json.website === "string" ? json.website : "",
      turnstileToken:
        typeof json["cf-turnstile-response"] === "string"
          ? json["cf-turnstile-response"]
          : typeof json.turnstileToken === "string"
            ? json.turnstileToken
            : "",
    };
  }

  const form = await request.formData();
  return {
    name: String(form.get("name") ?? ""),
    email: String(form.get("email") ?? ""),
    subject: String(form.get("subject") ?? ""),
    message: String(form.get("message") ?? ""),
    website: String(form.get("website") ?? ""),
    turnstileToken: String(
      form.get("cf-turnstile-response") ?? form.get("turnstileToken") ?? "",
    ),
  };
}

export async function action({ request, context }: Route.ActionArgs) {
  if (request.method !== "POST") {
    return Response.json({ error: "Method not allowed" }, { status: 405 });
  }

  const data = await parseBody(request);
  if (data.website.trim().length > 0) {
    return Response.json({ ok: true, filtered: true }, { status: 201 });
  }

  const turnstileOk = await verifyTurnstile(
    data.turnstileToken || null,
    context.cloudflare.env.TURNSTILE_SECRET_KEY,
    request.headers.get("CF-Connecting-IP"),
  );
  if (!turnstileOk) {
    return Response.json(
      { error: "Anti-bot verification failed. Please try again." },
      { status: 403 },
    );
  }
  const name = data.name.trim();
  const email = data.email.trim().toLowerCase();
  const subject = data.subject.trim() || "General Inquiry";
  const message = data.message.trim();

  if (!name || !EMAIL_RE.test(email) || !message) {
    return Response.json(
      { error: "Name, valid email, and message are required." },
      { status: 400 },
    );
  }

  const db = getDb(context.cloudflare.env.DB);
  const [created] = await db
    .insert(contactSubmissions)
    .values({
      name,
      email,
      subject,
      message,
      status: "unread",
    })
    .returning({ id: contactSubmissions.id });

  return Response.json({ ok: true, id: created.id }, { status: 201 });
}
