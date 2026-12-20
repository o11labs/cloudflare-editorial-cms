import { asc, eq, like } from "drizzle-orm";
import { Pencil, Plus, Shield } from "lucide-react";
import { useState } from "react";
import { data, Form, useActionData, useLoaderData } from "react-router";
import { getDb, type Database } from "~/db/client";
import { userRoles, users, type UserRole } from "~/db/schema";
import { hashPassword, requireAuth } from "~/lib/auth.server";
import { slugify } from "~/lib/slug";
import type { Route } from "./+types/admin.users";

async function generateUniqueUserSlug(
  db: Database,
  name: string,
): Promise<string> {
  const base = slugify(name);
  const existingRows = await db
    .select({ slug: users.slug })
    .from(users)
    .where(like(users.slug, `${base}%`));
  const taken = new Set(existingRows.map((row) => row.slug));
  if (!taken.has(base)) return base;
  let suffix = 2;
  while (taken.has(`${base}-${suffix}`)) {
    suffix += 1;
  }
  return `${base}-${suffix}`;
}

export function meta() {
  return [{ title: "Users — Editorial Studio" }];
}

export async function loader({ request, context }: Route.LoaderArgs) {
  const env = context.cloudflare.env;
  const currentUser = await requireAuth(request, env, ["admin"]);
  const db = getDb(env.DB);

  const userList = await db
    .select({
      id: users.id,
      email: users.email,
      name: users.name,
      slug: users.slug,
      bio: users.bio,
      role: users.role,
      isActive: users.isActive,
      createdAt: users.createdAt,
    })
    .from(users)
    .orderBy(asc(users.id));

  return { users: userList, currentUser };
}

export async function action({ request, context }: Route.ActionArgs) {
  const env = context.cloudflare.env;
  const currentUser = await requireAuth(request, env, ["admin"]);
  const db = getDb(env.DB);

  const formData = await request.formData();
  const intent = String(formData.get("intent") ?? "create");

  if (intent === "create") {
    const name = String(formData.get("name") ?? "").trim();
    const email = String(formData.get("email") ?? "").trim().toLowerCase();
    const password = String(formData.get("password") ?? "");
    const rawRole = String(formData.get("role") ?? "author");
    const bio = String(formData.get("bio") ?? "").trim() || null;

    if (!name || !email || !password) {
      return { error: "Name, email, and password are required." };
    }
    if (password.length < 8) {
      return { error: "Password must be at least 8 characters." };
    }
    if (!(userRoles as readonly string[]).includes(rawRole)) {
      return { error: "Invalid role." };
    }

    const [existing] = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.email, email))
      .limit(1);
    if (existing) {
      return { error: `A user with email "${email}" already exists.` };
    }

    const slug = await generateUniqueUserSlug(db, name);
    const passwordHash = await hashPassword(password);

    await db.insert(users).values({
      name,
      email,
      slug,
      bio,
      passwordHash,
      role: rawRole as UserRole,
      isActive: true,
    });

    return { ok: true, message: `Created user "${name}" (${rawRole}).` };
  }

  const userId = Number.parseInt(String(formData.get("id") ?? ""), 10);
  if (!Number.isFinite(userId) || userId <= 0) {
    return { error: "Invalid user ID." };
  }

  if (intent === "update_role") {
    if (userId === currentUser.id) {
      return data(
        { error: "You cannot change your own role." },
        { status: 400 },
      );
    }
    const rawRole = String(formData.get("role") ?? "");
    if (!(userRoles as readonly string[]).includes(rawRole)) {
      return data({ error: "Invalid role." }, { status: 400 });
    }
    await db
      .update(users)
      .set({ role: rawRole as UserRole, updatedAt: new Date() })
      .where(eq(users.id, userId));
    return { ok: true, message: "User role updated." };
  }

  if (intent === "update_profile") {
    const name = String(formData.get("name") ?? "").trim();
    const bio = String(formData.get("bio") ?? "").trim() || null;
    if (!name) {
      return data({ error: "Name is required." }, { status: 400 });
    }
    await db
      .update(users)
      .set({ name, bio, updatedAt: new Date() })
      .where(eq(users.id, userId));
    return { ok: true, message: `Updated profile for "${name}".` };
  }

  if (intent === "toggle_active") {
    if (userId === currentUser.id) {
      return { error: "You cannot deactivate your own account." };
    }
    const [target] = await db
      .select({ id: users.id, isActive: users.isActive })
      .from(users)
      .where(eq(users.id, userId))
      .limit(1);
    if (!target) {
      return { error: "User not found." };
    }
    await db
      .update(users)
      .set({ isActive: !target.isActive, updatedAt: new Date() })
      .where(eq(users.id, userId));
    return {
      ok: true,
      message: `User ${!target.isActive ? "activated" : "deactivated"}.`,
    };
  }

  return { error: "Unknown action." };
}

export default function AdminUsersRoute() {
  const { users: userList, currentUser } = useLoaderData<typeof loader>();
  const actionData = useActionData<typeof action>();
  const [editingId, setEditingId] = useState<number | null>(null);

  return (
    <div className="space-y-6">
      <div className="text-start">
        <h1 className="text-2xl font-bold tracking-tight text-zinc-950">
          Users & Roles
        </h1>
        <p className="mt-1 text-sm text-zinc-600">
          Admin-only user directory. Manage newsroom authors, editors, and
          administrators.
        </p>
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

      {/* Create User */}
      <Form
        method="post"
        className="rounded-xl border border-zinc-200 bg-white p-5 shadow-sm space-y-4"
      >
        <input type="hidden" name="intent" value="create" />
        <h2 className="text-sm font-semibold text-zinc-900">Create User</h2>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <input
            type="text"
            name="name"
            required
            placeholder="Full Name"
            className="rounded-lg border border-zinc-300 px-3 py-2 text-sm"
          />
          <input
            type="email"
            name="email"
            required
            placeholder="email@example.com"
            className="rounded-lg border border-zinc-300 px-3 py-2 text-sm"
          />
          <input
            type="password"
            name="password"
            required
            minLength={8}
            placeholder="Password (8+ chars)"
            className="rounded-lg border border-zinc-300 px-3 py-2 text-sm"
          />
          <select
            name="role"
            defaultValue="author"
            className="rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm"
          >
            {userRoles.map((r) => (
              <option key={r} value={r}>
                {r}
              </option>
            ))}
          </select>
        </div>
        <input
          type="text"
          name="bio"
          placeholder="Optional author bio / beat (e.g., Senior Tech Correspondent covering AI & policy)"
          className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm"
        />
        <button
          type="submit"
          className="inline-flex items-center gap-1.5 rounded-lg bg-teal-600 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-700"
        >
          <Plus className="h-4 w-4" />
          <span>Create User</span>
        </button>
      </Form>

      {/* Users Table */}
      <div className="overflow-hidden rounded-xl border border-zinc-200 bg-white shadow-sm">
        <table className="min-w-full divide-y divide-zinc-200 text-start text-sm">
          <thead className="bg-zinc-50 text-xs font-semibold text-zinc-500 uppercase">
            <tr>
              <th className="px-4 py-3">User</th>
              <th className="px-4 py-3">Role</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3 text-end">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-200">
            {userList.map((u) => (
              <tr key={u.id}>
                <td className="px-4 py-3">
                  <div className="font-medium text-zinc-950">{u.name}</div>
                  <div className="text-xs text-zinc-500">{u.email}</div>
                  {u.bio && (
                    <div className="mt-1 max-w-sm text-xs text-zinc-600">
                      {u.bio}
                    </div>
                  )}
                  {editingId === u.id && (
                    <Form
                      method="post"
                      onSubmit={() => setEditingId(null)}
                      className="mt-3 max-w-md space-y-2 rounded-lg border border-zinc-200 bg-zinc-50 p-3"
                    >
                      <input type="hidden" name="intent" value="update_profile" />
                      <input type="hidden" name="id" value={u.id} />
                      <input
                        type="text"
                        name="name"
                        required
                        defaultValue={u.name}
                        placeholder="Display name"
                        className="w-full rounded-md border border-zinc-300 bg-white px-2.5 py-1.5 text-xs"
                      />
                      <textarea
                        name="bio"
                        rows={2}
                        defaultValue={u.bio ?? ""}
                        placeholder="Author bio or beat"
                        className="w-full rounded-md border border-zinc-300 bg-white px-2.5 py-1.5 text-xs"
                      />
                      <div className="flex items-center gap-2">
                        <button
                          type="submit"
                          className="rounded-md bg-zinc-950 px-3 py-1 text-xs font-semibold text-white hover:bg-zinc-800"
                        >
                          Save Profile
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingId(null)}
                          className="rounded-md border border-zinc-300 bg-white px-2.5 py-1 text-xs font-medium text-zinc-700 hover:bg-zinc-100"
                        >
                          Cancel
                        </button>
                      </div>
                    </Form>
                  )}
                </td>
                <td className="px-4 py-3">
                  {u.id === currentUser.id ? (
                    <span className="inline-flex items-center rounded-md border border-zinc-200 bg-zinc-50 px-2.5 py-1 text-xs font-medium text-zinc-700 capitalize">
                      {u.role} (You)
                    </span>
                  ) : (
                    <Form method="post" className="inline-flex items-center gap-2">
                      <input type="hidden" name="intent" value="update_role" />
                      <input type="hidden" name="id" value={u.id} />
                      <select
                        name="role"
                        defaultValue={u.role}
                        className="rounded-md border border-zinc-300 bg-white px-2 py-1 text-xs"
                      >
                        {userRoles.map((r) => (
                          <option key={r} value={r}>
                            {r}
                          </option>
                        ))}
                      </select>
                      <button
                        type="submit"
                        className="rounded-md border border-zinc-200 bg-zinc-50 px-2.5 py-1 text-xs font-medium text-zinc-700 hover:bg-zinc-100"
                      >
                        Save
                      </button>
                    </Form>
                  )}
                </td>
                <td className="px-4 py-3">
                  <span
                    className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                      u.isActive
                        ? "bg-emerald-50 text-emerald-700"
                        : "bg-zinc-100 text-zinc-600"
                    }`}
                  >
                    <Shield className="h-3 w-3" />
                    <span>{u.isActive ? "Active" : "Inactive"}</span>
                  </span>
                </td>
                <td className="px-4 py-3 text-end">
                  <div className="inline-flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        setEditingId(editingId === u.id ? null : u.id)
                      }
                      className="inline-flex items-center gap-1 rounded-md border border-zinc-200 px-2.5 py-1 text-xs font-medium text-zinc-700 hover:bg-zinc-50"
                    >
                      <Pencil className="h-3 w-3" aria-hidden="true" />
                      <span>Edit Profile</span>
                    </button>
                    {u.id !== currentUser.id && (
                      <Form method="post" className="inline">
                        <input
                          type="hidden"
                          name="intent"
                          value="toggle_active"
                        />
                        <input type="hidden" name="id" value={u.id} />
                        <button
                          type="submit"
                          className="rounded-md border border-zinc-200 px-3 py-1 text-xs font-medium text-zinc-700 hover:bg-zinc-50"
                        >
                          {u.isActive ? "Deactivate" : "Activate"}
                        </button>
                      </Form>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
