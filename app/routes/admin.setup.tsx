import { data, Form, redirect, useActionData, useNavigation } from "react-router";
import { getDb } from "~/db/client";
import { users } from "~/db/schema";
import { createSession, hashPassword, hasAnyUsers } from "~/lib/auth.server";
import { purgeContentCache } from "~/lib/cache.server";
import { seedDemoData } from "~/services/seed.server";
import type { Route } from "./+types/admin.setup";

export function meta() {
  return [{ title: "Initial Setup — Cloudflare Editorial CMS" }];
}

function slugifyName(name: string): string {
  const normalized = name
    .trim()
    .toLowerCase()
    .normalize("NFKC")
    .replace(/[^\p{L}\p{N}]+/gu, "-")
    .replace(/^-+|-+$/g, "");
  return normalized || "admin";
}

export async function loader({ context }: Route.LoaderArgs) {
  const db = getDb(context.cloudflare.env.DB);
  if (await hasAnyUsers(db)) {
    return redirect("/admin/login");
  }
  return null;
}

export async function action({ request, context }: Route.ActionArgs) {
  const env = context.cloudflare.env;
  const db = getDb(env.DB);

  if (await hasAnyUsers(db)) {
    return redirect("/admin/login");
  }

  const formData = await request.formData();
  const name = String(formData.get("name") ?? "").trim();
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  const password = String(formData.get("password") ?? "");
  const hasConfirm = formData.has("confirmPassword");
  const confirmPassword = String(formData.get("confirmPassword") ?? "");

  if (!name) {
    return data(
      { error: "Name is required.", values: { name, email } },
      { status: 400 },
    );
  }

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return data(
      { error: "Please enter a valid email address.", values: { name, email } },
      { status: 400 },
    );
  }

  if (password.length < 8) {
    return data(
      {
        error: "Password must be at least 8 characters.",
        values: { name, email },
      },
      { status: 400 },
    );
  }

  if (hasConfirm && confirmPassword !== password) {
    return data(
      { error: "Passwords do not match.", values: { name, email } },
      { status: 400 },
    );
  }

  const passwordHash = await hashPassword(password);
  const slug = slugifyName(name);

  try {
    const [created] = await db
      .insert(users)
      .values({
        name,
        email,
        slug,
        passwordHash,
        role: "admin",
        isActive: true,
      })
      .returning({ id: users.id });

    const { cookie } = await createSession(db, created.id, env.SESSION_SECRET, {
      secure: new URL(request.url).protocol === "https:",
    });

    if (formData.get("seedDemo") === "on") {
      await seedDemoData(db, env.DB);
      await purgeContentCache(env.CACHE_KV);
    }

    return redirect("/admin", {
      headers: { "Set-Cookie": cookie },
    });
  } catch {
    if (await hasAnyUsers(db)) {
      return redirect("/admin/login");
    }
    return data(
      {
        error: "Could not create the administrator account. Please try again.",
        values: { name, email },
      },
      { status: 500 },
    );
  }
}

export default function AdminSetupPage() {
  const actionData = useActionData<typeof action>();
  const navigation = useNavigation();
  const isSubmitting = navigation.state === "submitting";

  return (
    <main className="flex min-h-screen items-center justify-center bg-zinc-50 px-4 py-12">
      <div className="w-full max-w-md rounded-xl border border-zinc-200 bg-white p-8 shadow-sm">
        <div className="mb-6 text-start">
          <p className="text-xs font-semibold tracking-wider text-zinc-500 uppercase">
            Editorial CMS
          </p>
          <h1 className="mt-1 font-serif text-2xl font-bold text-zinc-950">
            Create Administrator Account
          </h1>
          <p className="mt-2 text-sm text-zinc-600">
            Set up the initial administrator to manage articles, authors, and
            site settings.
          </p>
        </div>

        {actionData?.error && (
          <div
            role="alert"
            className="mb-5 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-start text-sm text-red-800"
          >
            {actionData.error}
          </div>
        )}

        <Form method="post" className="space-y-4">
          <div className="text-start">
            <label
              htmlFor="setup-name"
              className="block text-sm font-medium text-zinc-800"
            >
              Full Name
            </label>
            <input
              id="setup-name"
              name="name"
              type="text"
              required
              autoComplete="name"
              defaultValue={actionData?.values?.name ?? ""}
              placeholder="Amina Al-Mansoor"
              className="mt-1.5 block w-full rounded-lg border border-zinc-300 bg-white px-3.5 py-2 text-sm text-zinc-950 placeholder:text-zinc-400 focus:border-zinc-950 focus:outline-none"
            />
          </div>

          <div className="text-start">
            <label
              htmlFor="setup-email"
              className="block text-sm font-medium text-zinc-800"
            >
              Email Address
            </label>
            <input
              id="setup-email"
              name="email"
              type="email"
              required
              autoComplete="email"
              defaultValue={actionData?.values?.email ?? ""}
              placeholder="editor@publication.org"
              className="mt-1.5 block w-full rounded-lg border border-zinc-300 bg-white px-3.5 py-2 text-sm text-zinc-950 placeholder:text-zinc-400 focus:border-zinc-950 focus:outline-none"
            />
          </div>

          <div className="text-start">
            <label
              htmlFor="setup-password"
              className="block text-sm font-medium text-zinc-800"
            >
              Password
            </label>
            <input
              id="setup-password"
              name="password"
              type="password"
              required
              minLength={8}
              autoComplete="new-password"
              placeholder="Minimum 8 characters"
              className="mt-1.5 block w-full rounded-lg border border-zinc-300 bg-white px-3.5 py-2 text-sm text-zinc-950 placeholder:text-zinc-400 focus:border-zinc-950 focus:outline-none"
            />
          </div>

          <div className="text-start">
            <label
              htmlFor="setup-confirm-password"
              className="block text-sm font-medium text-zinc-800"
            >
              Confirm Password
            </label>
            <input
              id="setup-confirm-password"
              name="confirmPassword"
              type="password"
              required
              minLength={8}
              autoComplete="new-password"
              placeholder="Re-enter your password"
              className="mt-1.5 block w-full rounded-lg border border-zinc-300 bg-white px-3.5 py-2 text-sm text-zinc-950 placeholder:text-zinc-400 focus:border-zinc-950 focus:outline-none"
            />
          </div>

          <label className="flex items-start gap-2.5 rounded-lg border border-zinc-200 bg-zinc-50 px-3.5 py-2.5 text-start text-sm text-zinc-700">
            <input
              type="checkbox"
              name="seedDemo"
              defaultChecked
              className="mt-0.5 h-4 w-4 rounded border-zinc-300 text-zinc-950 focus:ring-zinc-950"
            />
            <span>
              Load demo magazine content{" "}
              <span className="text-zinc-500">
                (sample articles, categories, menus &amp; homepage layout)
              </span>
            </span>
          </label>

          <button
            type="submit"
            disabled={isSubmitting}
            className="mt-2 w-full rounded-lg bg-zinc-950 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-zinc-800 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {isSubmitting ? "Creating Account..." : "Complete Setup"}
          </button>
        </Form>
      </div>
    </main>
  );
}
