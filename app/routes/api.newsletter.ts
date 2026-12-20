import { getDb } from "~/db/client";
import { newsletterSubscribers } from "~/db/schema";
import type { Route } from "./+types/api.newsletter";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

async function parseEmail(request: Request): Promise<string> {
  const contentType = request.headers.get("Content-Type") ?? "";
  if (contentType.includes("application/json")) {
    const json = (await request.json().catch(() => ({}))) as Record<
      string,
      unknown
    >;
    return typeof json.email === "string" ? json.email : "";
  }
  const form = await request.formData();
  return String(form.get("email") ?? "");
}

export async function action({ request, context }: Route.ActionArgs) {
  if (request.method !== "POST") {
    return Response.json({ error: "Method not allowed" }, { status: 405 });
  }

  const email = (await parseEmail(request)).trim().toLowerCase();
  if (!EMAIL_RE.test(email)) {
    return Response.json(
      { error: "A valid email address is required." },
      { status: 400 },
    );
  }

  const db = getDb(context.cloudflare.env.DB);
  await db
    .insert(newsletterSubscribers)
    .values({ email, status: "active" })
    .onConflictDoUpdate({
      target: newsletterSubscribers.email,
      set: { status: "active" },
    });

  return Response.json({ ok: true, email }, { status: 201 });
}
