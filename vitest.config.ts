import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { defineWorkersConfig } from "@cloudflare/vitest-pool-workers/config";
import type { RouteConfigEntry } from "@react-router/dev/routes";
import { flatRoutes } from "@react-router/fs-routes";
import type { Plugin } from "vite";

const rootDir = fileURLToPath(new URL(".", import.meta.url));
const appDir = path.join(rootDir, "app");
const hasBuiltAssets = fs.existsSync(path.join(rootDir, "build", "client"));

interface FlatEntry {
  id: string;
  parentId?: string;
  path?: string;
  index?: boolean;
  caseSensitive?: boolean;
  file: string;
}

function flattenEntries(
  entries: RouteConfigEntry[],
  parentId = "root",
): FlatEntry[] {
  const result: FlatEntry[] = [];
  for (const entry of entries) {
    const id = entry.id ?? entry.file.replace(/\.[^.]+$/, "");
    result.push({
      id,
      parentId,
      path: entry.path,
      index: entry.index,
      caseSensitive: entry.caseSensitive,
      file: path.join(appDir, entry.file).replaceAll("\\", "/"),
    });
    if (entry.children?.length) {
      result.push(...flattenEntries(entry.children, id));
    }
  }
  return result;
}

function vitestReactRouterServerBuildPlugin(): Plugin {
  const virtualId = "virtual:react-router/server-build";
  const resolvedVirtualId = "\0" + virtualId;

  return {
    name: "vitest-react-router-server-build",
    resolveId(id) {
      if (id === virtualId) {
        return resolvedVirtualId;
      }
    },
    async load(id) {
      if (id !== resolvedVirtualId) {
        return;
      }
      globalThis.__reactRouterAppDirectory = appDir;
      const routeEntries = await flatRoutes();
      const allRoutes: FlatEntry[] = [
        {
          id: "root",
          path: "",
          file: path.join(appDir, "root.tsx").replaceAll("\\", "/"),
        },
        ...flattenEntries(routeEntries),
      ];
      const entryServerPath = path
        .join(appDir, "entry.server.tsx")
        .replaceAll("\\", "/");

      const imports = [
        `import * as entryServer from ${JSON.stringify(entryServerPath)};`,
        ...allRoutes.map(
          (r, i) => `import * as route${i} from ${JSON.stringify(r.file)};`,
        ),
      ].join("\n");

      const serverRoutes = allRoutes
        .map(
          (r, i) => `${JSON.stringify(r.id)}: {
            id: ${JSON.stringify(r.id)},
            parentId: ${JSON.stringify(r.parentId)},
            path: ${JSON.stringify(r.path)},
            index: ${JSON.stringify(r.index)},
            caseSensitive: ${JSON.stringify(r.caseSensitive)},
            module: route${i}
          }`,
        )
        .join(",\n");

      const assetRoutes = allRoutes
        .map(
          (r, i) => `${JSON.stringify(r.id)}: {
            id: ${JSON.stringify(r.id)},
            parentId: ${JSON.stringify(r.parentId)},
            path: ${JSON.stringify(r.path)},
            index: ${JSON.stringify(r.index)},
            caseSensitive: ${JSON.stringify(r.caseSensitive)},
            module: ${JSON.stringify("/" + r.id + ".js")},
            imports: [],
            hasAction: Boolean(route${i}.action),
            hasLoader: Boolean(route${i}.loader),
            hasClientAction: Boolean(route${i}.clientAction),
            hasClientLoader: Boolean(route${i}.clientLoader),
            hasErrorBoundary: Boolean(route${i}.ErrorBoundary)
          }`,
        )
        .join(",\n");

      return `
        ${imports}
        export const assets = {
          version: "test",
          entry: { module: "/entry.client.js", imports: [] },
          routes: {
            ${assetRoutes}
          }
        };
        export const assetsBuildDirectory = "build/client";
        export const basename = "/";
        export const future = {};
        export const ssr = true;
        export const isSpaMode = false;
        export const prerender = [];
        export const routeDiscovery = { mode: "lazy", manifestPath: "/__manifest" };
        export const publicPath = "/";
        export const entry = { module: entryServer };
        export const routes = {
          ${serverRoutes}
        };
      `;
    },
  };
}

export default defineWorkersConfig({
  plugins: [vitestReactRouterServerBuildPlugin()],
  resolve: {
    alias: {
      "~": appDir,
    },
  },
  test: {
    fileParallelism: false,
    testTimeout: 30000,
    hookTimeout: 30000,
    poolOptions: {
      workers: {
        remoteBindings: false,
        wrangler: { configPath: "./wrangler.toml" },
        miniflare: {
          bindings: {
            SESSION_SECRET: "test-session-secret",
          },
          r2Buckets: ["MEDIA_BUCKET"],
          ...(hasBuiltAssets
            ? {}
            : {
                assets: {
                  directory: "./public",
                },
              }),
        },
      },
    },
  },
});
