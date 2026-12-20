import { desc, eq } from "drizzle-orm";
import { Download, Mail, Trash2, Users } from "lucide-react";
import { Form, useActionData, useLoaderData } from "react-router";
import { getDb } from "~/db/client";
import {
  contactStatuses,
  contactSubmissions,
  newsletterStatuses,
  newsletterSubscribers,
  type ContactStatus,
  type NewsletterStatus,
} from "~/db/schema";
import { requireAuth } from "~/lib/auth.server";
import type { Route } from "./+types/admin.inbox";

export function meta() {
  return [{ title: "Inbox & Subscribers — Editorial Studio" }];
}

export async function loader({ request, context }: Route.LoaderArgs) {
  const env = context.cloudflare.env;
  const user = await requireAuth(request, env, ["admin", "editor"]);
  const db = getDb(env.DB);

  const [submissions, subscribers] = await Promise.all([
    db
      .select()
      .from(contactSubmissions)
      .orderBy(desc(contactSubmissions.createdAt), desc(contactSubmissions.id))
      .limit(100),
    db
      .select()
      .from(newsletterSubscribers)
      .orderBy(
        desc(newsletterSubscribers.createdAt),
        desc(newsletterSubscribers.id),
      )
      .limit(200),
  ]);

  return { submissions, subscribers, user };
}

export async function action({ request, context }: Route.ActionArgs) {
  const env = context.cloudflare.env;
  await requireAuth(request, env, ["admin", "editor"]);
  const db = getDb(env.DB);

  const formData = await request.formData();
  const intent = String(formData.get("intent") ?? "");
  const id = Number.parseInt(String(formData.get("id") ?? ""), 10);

  if (!Number.isFinite(id) || id <= 0) {
    return { error: "Invalid record ID." };
  }

  if (intent === "update_contact_status") {
    const rawStatus = String(formData.get("status") ?? "read");
    if (!(contactStatuses as readonly string[]).includes(rawStatus)) {
      return { error: "Invalid contact status." };
    }
    await db
      .update(contactSubmissions)
      .set({ status: rawStatus as ContactStatus })
      .where(eq(contactSubmissions.id, id));
    return { ok: true, message: "Contact status updated." };
  }

  if (intent === "delete_contact") {
    await db.delete(contactSubmissions).where(eq(contactSubmissions.id, id));
    return { ok: true, message: "Contact submission deleted." };
  }

  if (intent === "update_subscriber_status") {
    const rawStatus = String(formData.get("status") ?? "active");
    if (!(newsletterStatuses as readonly string[]).includes(rawStatus)) {
      return { error: "Invalid subscriber status." };
    }
    await db
      .update(newsletterSubscribers)
      .set({ status: rawStatus as NewsletterStatus })
      .where(eq(newsletterSubscribers.id, id));
    return { ok: true, message: "Subscriber status updated." };
  }

  return { error: "Unknown action." };
}

export default function AdminInboxRoute() {
  const { submissions, subscribers } = useLoaderData<typeof loader>();
  const actionData = useActionData<typeof action>();

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="text-start">
          <h1 className="text-2xl font-bold tracking-tight text-zinc-950">
            Inbox & Newsletter Subscribers
          </h1>
          <p className="mt-1 text-sm text-zinc-600">
            Review reader messages and export subscriber lists as CSV.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <a
            href="/admin/inbox?export=contact"
            className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-300 bg-white px-3.5 py-2 text-xs font-semibold text-zinc-800 hover:bg-zinc-50"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Export Contact CSV</span>
          </a>
          <a
            href="/admin/inbox?export=newsletter"
            className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-300 bg-white px-3.5 py-2 text-xs font-semibold text-zinc-800 hover:bg-zinc-50"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Export Newsletter CSV</span>
          </a>
        </div>
      </div>

      {actionData && "error" in actionData && actionData.error && (
        <div
          role="alert"
          className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
        >
          {actionData.error}
        </div>
      )}

      {actionData && "message" in actionData && actionData.message && (
        <div
          role="status"
          className="rounded-lg border border-teal-200 bg-teal-50 px-4 py-3 text-sm text-teal-900"
        >
          {actionData.message}
        </div>
      )}

      {/* Contact Submissions */}
      <section className="space-y-3">
        <h2 className="flex items-center gap-2 text-base font-semibold text-zinc-900">
          <Mail className="h-4 w-4 text-teal-600" />
          <span>Contact Submissions ({submissions.length})</span>
        </h2>

        <div className="space-y-3">
          {submissions.length === 0 ? (
            <div className="rounded-xl border border-zinc-200 bg-white p-8 text-center text-sm text-zinc-500">
              No contact messages yet.
            </div>
          ) : (
            submissions.map((item) => (
              <div
                key={item.id}
                className="rounded-xl border border-zinc-200 bg-white p-4 shadow-sm"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="text-start">
                    <div className="text-sm font-semibold text-zinc-950">
                      {item.subject || "No Subject"}{" "}
                      <span className="ms-2 rounded-full bg-zinc-100 px-2 py-0.5 text-xs font-medium text-zinc-700">
                        {item.status}
                      </span>
                    </div>
                    <div className="mt-0.5 text-xs text-zinc-500">
                      From {item.name} ({item.email})
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <Form method="post" className="flex items-center gap-1.5">
                      <input
                        type="hidden"
                        name="intent"
                        value="update_contact_status"
                      />
                      <input type="hidden" name="id" value={item.id} />
                      <select
                        name="status"
                        defaultValue={item.status}
                        className="rounded-md border border-zinc-300 bg-white px-2 py-1 text-xs"
                      >
                        {contactStatuses.map((st) => (
                          <option key={st} value={st}>
                            {st}
                          </option>
                        ))}
                      </select>
                      <button
                        type="submit"
                        className="rounded-md border border-zinc-300 bg-zinc-50 px-2.5 py-1 text-xs font-medium text-zinc-800 hover:bg-zinc-100"
                      >
                        Update
                      </button>
                    </Form>

                    <Form method="post">
                      <input
                        type="hidden"
                        name="intent"
                        value="delete_contact"
                      />
                      <input type="hidden" name="id" value={item.id} />
                      <button
                        type="submit"
                        aria-label="Delete message"
                        className="rounded-md border border-red-200 p-1.5 text-red-600 hover:bg-red-50"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </Form>
                  </div>
                </div>
                <p className="mt-3 whitespace-pre-wrap text-sm text-zinc-700">
                  {item.message}
                </p>
              </div>
            ))
          )}
        </div>
      </section>

      {/* Newsletter Subscribers */}
      <section className="space-y-3">
        <h2 className="flex items-center gap-2 text-base font-semibold text-zinc-900">
          <Users className="h-4 w-4 text-teal-600" />
          <span>Newsletter Subscribers ({subscribers.length})</span>
        </h2>

        <div className="overflow-hidden rounded-xl border border-zinc-200 bg-white shadow-sm">
          <table className="min-w-full divide-y divide-zinc-200 text-start text-sm">
            <thead className="bg-zinc-50 text-xs font-semibold text-zinc-500 uppercase">
              <tr>
                <th className="px-4 py-3">Email</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-end">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-200">
              {subscribers.length === 0 ? (
                <tr>
                  <td
                    colSpan={3}
                    className="px-4 py-8 text-center text-zinc-500"
                  >
                    No subscribers yet.
                  </td>
                </tr>
              ) : (
                subscribers.map((sub) => (
                  <tr key={sub.id}>
                    <td className="px-4 py-3 font-medium text-zinc-900">
                      {sub.email}
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                          sub.status === "active"
                            ? "bg-emerald-50 text-emerald-700"
                            : "bg-zinc-100 text-zinc-600"
                        }`}
                      >
                        {sub.status}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-end">
                      <Form method="post" className="inline">
                        <input
                          type="hidden"
                          name="intent"
                          value="update_subscriber_status"
                        />
                        <input type="hidden" name="id" value={sub.id} />
                        <input
                          type="hidden"
                          name="status"
                          value={
                            sub.status === "active" ? "unsubscribed" : "active"
                          }
                        />
                        <button
                          type="submit"
                          className="rounded-md border border-zinc-200 px-2.5 py-1 text-xs font-medium text-zinc-700 hover:bg-zinc-50"
                        >
                          {sub.status === "active"
                            ? "Unsubscribe"
                            : "Reactivate"}
                        </button>
                      </Form>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
