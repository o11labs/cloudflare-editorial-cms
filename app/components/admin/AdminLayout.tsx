import {
  BookOpen,
  Calendar,
  Compass,
  ExternalLink,
  FileText,
  FolderTree,
  Home,
  Image,
  Inbox,
  LayoutGrid,
  LogOut,
  Menu,
  MessageSquare,
  Palette,
  PenSquare,
  RefreshCw,
  Settings,
  Shield,
  Tag,
  Users,
  X,
} from "lucide-react";
import { useState, type ReactNode } from "react";
import { Form, Link } from "react-router";
import type { SessionUser } from "~/lib/auth.server";
import { CMS_PRODUCT } from "~/lib/edition";

interface AdminLayoutProps {
  user: SessionUser;
  siteTitle?: string;
  currentPath?: string;
  cachePurged?: boolean;
  children: ReactNode;
}

interface NavItem {
  label: string;
  to: string;
  icon: typeof Home;
  roles: SessionUser["role"][];
  exact?: boolean;
}

const NAV_ITEMS: NavItem[] = [
  {
    label: "Dashboard",
    to: "/admin",
    icon: LayoutGrid,
    roles: ["admin", "editor", "author"],
    exact: true,
  },
  {
    label: "Articles",
    to: "/admin/articles",
    icon: FileText,
    roles: ["admin", "editor", "author"],
  },
  {
    label: "Calendar",
    to: "/admin/calendar",
    icon: Calendar,
    roles: ["admin", "editor", "author"],
  },
  {
    label: "New Article",
    to: "/admin/articles/new",
    icon: PenSquare,
    roles: ["admin", "editor", "author"],
    exact: true,
  },
  {
    label: "Media Library",
    to: "/admin/media",
    icon: Image,
    roles: ["admin", "editor", "author"],
  },
  {
    label: "Categories",
    to: "/admin/categories",
    icon: FolderTree,
    roles: ["admin", "editor"],
  },
  {
    label: "Tags",
    to: "/admin/tags",
    icon: Tag,
    roles: ["admin", "editor"],
  },
  {
    label: "Pages",
    to: "/admin/pages",
    icon: BookOpen,
    roles: ["admin", "editor"],
  },
  {
    label: "Menus",
    to: "/admin/menus",
    icon: Compass,
    roles: ["admin", "editor"],
  },
  {
    label: "Themes",
    to: "/admin/themes",
    icon: Palette,
    roles: ["admin", "editor"],
  },
  {
    label: "Appearance",
    to: "/admin/appearance",
    icon: Home,
    roles: ["admin", "editor"],
  },
  {
    label: "Inbox & Subscribers",
    to: "/admin/inbox",
    icon: Inbox,
    roles: ["admin", "editor"],
  },
  {
    label: "Comments",
    to: "/admin/comments",
    icon: MessageSquare,
    roles: ["admin", "editor"],
  },
  {
    label: "Users",
    to: "/admin/users",
    icon: Users,
    roles: ["admin"],
  },
  {
    label: "Site Settings",
    to: "/admin/settings",
    icon: Settings,
    roles: ["admin"],
  },
];

export function AdminLayout({
  user,
  siteTitle = "Editorial CMS",
  currentPath = "/admin",
  cachePurged = false,
  children,
}: AdminLayoutProps) {
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  const visibleItems = NAV_ITEMS.filter((item) =>
    item.roles.includes(user.role),
  );

  function isActive(item: NavItem): boolean {
    if (item.exact) {
      return currentPath === item.to;
    }
    if (item.to === "/admin/articles" && currentPath === "/admin/articles/new") {
      return false;
    }
    return currentPath === item.to || currentPath.startsWith(`${item.to}/`);
  }

  const sidebarContent = (
    <div className="flex h-full flex-col justify-between bg-zinc-950 text-zinc-100">
      <div>
        <div className="flex items-center justify-between border-b border-zinc-800 px-4 py-4">
          <Link to="/admin" className="flex items-center gap-2.5 text-start">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-teal-600 text-sm font-bold text-white">
              E
            </span>
            <div>
              <div className="text-sm font-semibold leading-tight text-white">
                Editorial Studio
              </div>
              <div className="line-clamp-1 text-xs text-zinc-400">
                {siteTitle}
              </div>
            </div>
          </Link>
          <button
            type="button"
            onClick={() => setMobileNavOpen(false)}
            className="rounded-md p-1 text-zinc-400 hover:bg-zinc-800 hover:text-white lg:hidden"
            aria-label="Close navigation"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <nav className="space-y-1 px-3 py-4" aria-label="Admin Navigation">
          {visibleItems.map((item) => {
            const Icon = item.icon;
            const active = isActive(item);
            return (
              <Link
                key={item.to}
                to={item.to}
                onClick={() => setMobileNavOpen(false)}
                className={`flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium transition ${
                  active
                    ? "bg-teal-600 text-white"
                    : "text-zinc-300 hover:bg-zinc-900 hover:text-white"
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>
      </div>

      <div className="space-y-3 border-t border-zinc-800 p-4">
        <div className="flex items-center gap-2.5 rounded-lg bg-zinc-900 px-3 py-2.5">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-zinc-800 text-xs font-semibold text-zinc-200 uppercase">
            {user.name.slice(0, 2)}
          </div>
          <div className="min-w-0 flex-1 text-start">
            <div className="truncate text-sm font-medium text-white">
              {user.name}
            </div>
            <div className="flex items-center gap-1 text-xs text-zinc-400 capitalize">
              <Shield className="h-3 w-3" aria-hidden="true" />
              <span>{user.role}</span>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <a
            href="/"
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 py-2 text-xs font-medium text-zinc-200 transition hover:bg-zinc-800"
          >
            <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
            <span>View Site</span>
          </a>

          <Form method="post" action="/admin">
            <input type="hidden" name="intent" value="purge_cache" />
            <button
              type="submit"
              className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 py-2 text-xs font-medium text-zinc-200 transition hover:bg-zinc-800"
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Purge Cache</span>
            </button>
          </Form>
        </div>

        <Form method="post" action="/admin/logout">
          <button
            type="submit"
            className="inline-flex w-full items-center justify-center gap-2 rounded-lg border border-zinc-800 px-3 py-2 text-xs font-medium text-zinc-300 transition hover:bg-zinc-900 hover:text-white"
          >
            <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Sign Out</span>
          </button>
        </Form>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-zinc-50 text-zinc-950">
      {/* Desktop sidebar */}
      <aside className="hidden w-64 shrink-0 border-e border-zinc-800 lg:block">
        <div className="sticky top-0 h-screen overflow-y-auto">
          {sidebarContent}
        </div>
      </aside>

      {/* Mobile drawer */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-black/50"
            onClick={() => setMobileNavOpen(false)}
          />
          <aside className="relative z-10 w-64 max-w-[80vw]">
            {sidebarContent}
          </aside>
        </div>
      )}

      {/* Main content */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex items-center justify-between border-b border-zinc-200 bg-white px-4 py-3 lg:hidden">
          <button
            type="button"
            onClick={() => setMobileNavOpen(true)}
            className="inline-flex items-center gap-2 rounded-lg border border-zinc-200 px-3 py-1.5 text-sm font-medium text-zinc-700"
          >
            <Menu className="h-4 w-4" />
            <span>Menu</span>
          </button>
          <span className="text-sm font-semibold text-zinc-900">
            Editorial Studio
          </span>
          <a
            href="/"
            target="_blank"
            rel="noreferrer"
            className="text-xs font-medium text-teal-700 hover:underline"
          >
            View Site
          </a>
        </header>

        {cachePurged && (
          <div
            role="status"
            className="border-b border-teal-200 bg-teal-50 px-6 py-2.5 text-start text-sm font-medium text-teal-900"
          >
            Edge cache purged across KV keys.
          </div>
        )}

        <main className="min-w-0 flex-1 p-4 sm:p-6 lg:p-8">{children}</main>
      </div>
    </div>
  );
}
