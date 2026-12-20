import {
  data,
  Form,
  redirect,
  useActionData,
  useLoaderData,
  useNavigation,
} from "react-router";
import { eq } from "drizzle-orm";
import { getDb } from "~/db/client";
import { users } from "~/db/schema";
import {
  createSession,
  getSessionUser,
  hasAnyUsers,
  verifyPassword,
  verifyTurnstile,
} from "~/lib/auth.server";
import type { Route } from "./+types/admin.login";

export function meta() {
  return [{ title: "Sign In — Cloudflare Editorial CMS" }];
}

export async function loader({ request, context }: Route.LoaderArgs) {
  const env = context.cloudflare.env;
  const db = getDb(env.DB);

  if (!(await hasAnyUsers(db))) {
    return redirect("/admin/setup");
  }

  const user = await getSessionUser(request, env);
  if (user) {
    return redirect("/admin");
  }

  return {
    turnstileSiteKey: env.TURNSTILE_SITE_KEY ?? null,
  };
}

export async function action({ request, context }: Route.ActionArgs) {
  const env = context.cloudflare.env;
  const db = getDb(env.DB);

  if (!(await hasAnyUsers(db))) {
    return redirect("/admin/setup");
  }

  const formData = await request.formData();
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  const password = String(formData.get("password") ?? "");
  const turnstileToken = formData.get("cf-turnstile-response");

  const ip = request.headers.get("CF-Connecting-IP");
  const turnstileValid = await verifyTurnstile(
    typeof turnstileToken === "string" ? turnstileToken : null,
    env.TURNSTILE_SECRET_KEY,
    ip,
  );
  if (!turnstileValid) {
    return data(
      { error: "Security verification failed. Please try again.", email },
      { status: 400 },
    );
  }

  if (!email || !password) {
    return data(
      { error: "Email and password are required.", email },
      { status: 400 },
    );
  }

  const [user] = await db
    .select()
    .from(users)
    .where(eq(users.email, email))
    .limit(1);

  if (!user || !user.isActive) {
    return data(
      { error: "Invalid email or password.", email },
      { status: 401 },
    );
  }

  const passwordValid = await verifyPassword(password, user.passwordHash);
  if (!passwordValid) {
    return data(
      { error: "Invalid email or password.", email },
      { status: 401 },
    );
  }

  const { cookie } = await createSession(db, user.id, env.SESSION_SECRET, {
    secure: new URL(request.url).protocol === "https:",
  });

  return redirect("/admin", {
    headers: { "Set-Cookie": cookie },
  });
}

export default function AdminLoginPage() {
  const loaderData = useLoaderData<typeof loader>();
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
            Newsroom Sign In
          </h1>
          <p className="mt-2 text-sm text-zinc-600">
            Sign in with your editorial account to continue.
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
              htmlFor="login-email"
              className="block text-sm font-medium text-zinc-800"
            >
              Email Address
            </label>
            <input
              id="login-email"
              name="email"
              type="email"
              required
              autoComplete="email"
              defaultValue={actionData?.email ?? ""}
              placeholder="editor@publication.org"
              className="mt-1.5 block w-full rounded-lg border border-zinc-300 bg-white px-3.5 py-2 text-sm text-zinc-950 placeholder:text-zinc-400 focus:border-zinc-950 focus:outline-none"
            />
          </div>

          <div className="text-start">
            <label
              htmlFor="login-password"
              className="block text-sm font-medium text-zinc-800"
            >
              Password
            </label>
            <input
              id="login-password"
              name="password"
              type="password"
              required
              autoComplete="current-password"
              placeholder="Enter your password"
              className="mt-1.5 block w-full rounded-lg border border-zinc-300 bg-white px-3.5 py-2 text-sm text-zinc-950 placeholder:text-zinc-400 focus:border-zinc-950 focus:outline-none"
            />
          </div>

          {loaderData.turnstileSiteKey && (
            <div className="pt-1">
              <div
                className="cf-turnstile"
                data-sitekey={loaderData.turnstileSiteKey}
              />
              <script
                src="https://challenges.cloudflare.com/turnstile/v0/api.js"
                async
                defer
              />
            </div>
          )}

          <button
            type="submit"
            disabled={isSubmitting}
            className="mt-2 w-full rounded-lg bg-zinc-950 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-zinc-800 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {isSubmitting ? "Signing In..." : "Sign In"}
          </button>
        </Form>
      </div>
    </main>
  );
}
