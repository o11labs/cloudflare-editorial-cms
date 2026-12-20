import { desc } from "drizzle-orm";
import { getDb } from "~/db/client";
import { contactSubmissions, newsletterSubscribers } from "~/db/schema";
import { requireAuth } from "~/lib/auth.server";
import type { Env } from "../../workers/env";

function escapeCsvCell(value: unknown): string {
  const raw = value === null || value === undefined ? "" : String(value);
  const neutralized = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  const escaped = neutralized.replace(/"/g, '""');
  return `"${escaped}"`;
}

function buildCsv(headers: string[], rows: unknown[][]): string {
  const lines = [headers.map(escapeCsvCell).join(",")];
  for (const row of rows) {
    lines.push(row.map(escapeCsvCell).join(","));
  }
  return `${lines.join("\r\n")}\r\n`;
}

export async function handleInboxCsvExport(
  request: Request,
  env: Env,
): Promise<Response> {
  try {
    await requireAuth(request, env, ["admin", "editor"]);
  } catch (err) {
    if (err instanceof Response) return err;
    throw err;
  }

  const db = getDb(env.DB);
  const url = new URL(request.url);
  const exportType = url.searchParams.get("export");

  if (exportType === "contact") {
    const rows = await db
      .select()
      .from(contactSubmissions)
      .orderBy(desc(contactSubmissions.createdAt), desc(contactSubmissions.id));

    const csv = buildCsv(
      ["id", "name", "email", "subject", "message", "status", "createdAt"],
      rows.map((r) => [
        r.id,
        r.name,
        r.email,
        r.subject,
        r.message,
        r.status,
        r.createdAt instanceof Date ? r.createdAt.toISOString() : r.createdAt,
      ]),
    );

    return new Response(csv, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": 'attachment; filename="contact-submissions.csv"',
      },
    });
  }

  if (exportType === "newsletter") {
    const rows = await db
      .select()
      .from(newsletterSubscribers)
      .orderBy(
        desc(newsletterSubscribers.createdAt),
        desc(newsletterSubscribers.id),
      );

    const csv = buildCsv(
      ["id", "email", "status", "createdAt"],
      rows.map((r) => [
        r.id,
        r.email,
        r.status,
        r.createdAt instanceof Date ? r.createdAt.toISOString() : r.createdAt,
      ]),
    );

    return new Response(csv, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition":
          'attachment; filename="newsletter-subscribers.csv"',
      },
    });
  }

  return new Response("Invalid export type", { status: 400 });
}
