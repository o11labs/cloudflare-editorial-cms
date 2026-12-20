import {
  createExecutionContext,
  env,
  waitOnExecutionContext,
} from "cloudflare:test";
import { beforeAll, describe, expect, it } from "vitest";
import migrationSql from "../drizzle/0001_init.sql?raw";
import worker from "../workers/app";
import type { Env } from "../workers/env";

function splitSqlStatements(rawSql: string): string[] {
  return rawSql
    .split("\n")
    .filter((line) => !line.trimStart().startsWith("--"))
    .join("\n")
    .split(";")
    .map((stmt) => stmt.trim())
    .filter((stmt) => stmt.length > 0);
}

describe("Worker entrypoint", () => {
  beforeAll(async () => {
    const statements = splitSqlStatements(migrationSql);
    for (const stmt of statements) {
      await env.DB.prepare(stmt).run();
    }
  });
  it("responds with HTTP 200 on /", async () => {
    const request = new Request("http://localhost/");
    const ctx = createExecutionContext();
    const response = await worker.fetch(request, env as unknown as Env, ctx);
    await waitOnExecutionContext(ctx);

    expect(response.status).toBe(200);
    const body = await response.text();
    expect(body).toContain("EdgePress");
  });

  it("defines scheduled handler and resolves cleanly", async () => {
    expect(typeof worker.scheduled).toBe("function");

    const ctx = createExecutionContext();
    const controller = {
      scheduledTime: Date.now(),
      cron: "*/5 * * * *",
      noRetry() {},
    } as ScheduledController;

    await expect(
      worker.scheduled(controller, env as unknown as Env, ctx),
    ).resolves.toBeUndefined();
    await waitOnExecutionContext(ctx);
  });

  it("exposes D1, R2, KV, and SESSION_SECRET bindings", () => {
    const typedEnv = env as unknown as Env;
    expect(typedEnv.DB).toBeDefined();
    expect(typedEnv.MEDIA_BUCKET).toBeDefined();
    expect(typedEnv.CACHE_KV).toBeDefined();
    expect(typedEnv.SESSION_SECRET).toBeTruthy();
  });
});
