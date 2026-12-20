import { createRequestHandler } from "react-router";
import { handleInboxCsvExport } from "../app/lib/inbox-export.server";
import { runScheduledTasks } from "../app/services/cron.server";
import type { Env } from "./env";

declare module "react-router" {
  export interface AppLoadContext {
    cloudflare: {
      env: Env;
      ctx: ExecutionContext;
    };
  }
}

const requestHandler = createRequestHandler(
  () => import("virtual:react-router/server-build"),
  import.meta.env.MODE,
);

export default {
  async fetch(
    request: Request,
    env: Env,
    ctx: ExecutionContext,
  ): Promise<Response> {
    const url = new URL(request.url);
    if (
      request.method === "GET" &&
      url.pathname === "/admin/inbox" &&
      (url.searchParams.get("export") === "contact" ||
        url.searchParams.get("export") === "newsletter")
    ) {
      return handleInboxCsvExport(request, env);
    }

    return requestHandler(request, {
      cloudflare: { env, ctx },
    });
  },

  async scheduled(
    _controller: ScheduledController,
    env: Env,
    ctx: ExecutionContext,
  ): Promise<void> {
    ctx.waitUntil(runScheduledTasks(env));
  },
} satisfies ExportedHandler<Env>;
