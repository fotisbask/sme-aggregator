import fastifyStatic from "@fastify/static";
import swagger from "@fastify/swagger";
import swaggerUi from "@fastify/swagger-ui";
import Fastify, { type FastifyInstance, type FastifyServerOptions } from "fastify";
import { authRoutes } from "./auth/routes.ts";
import { registerSessions } from "./auth/session.ts";
import { bookmarkRoutes } from "./bookmarks/routes.ts";
import type { Database } from "./database.ts";
import { notFound } from "./errors.ts";
import { personalizationRoutes } from "./personalization/routes.ts";
import { profileRoutes } from "./profiles/routes.ts";
import { recommendationRoutes } from "./recommendations/routes.ts";
import type { QueryEncoder } from "./search/encoder.ts";
import { registerSecurity } from "./security/plugin.ts";
import type { Vault } from "./security/vault.ts";
import type { EtlQueue } from "./sync/queue.ts";
import { syncRoutes } from "./sync/routes.ts";

export type Dependencies = { db: Database; etlQueue: EtlQueue; vault: Vault; encoder?: QueryEncoder | null };
export type AppOptions = FastifyServerOptions & { https?: { key: string; cert: string }; hsts?: boolean; webRoot?: string };

export async function buildApp(dependencies: Dependencies, { hsts, webRoot, ...options }: AppOptions = {}) {
  const { db, vault } = dependencies;
  const app: FastifyInstance = Fastify({
    bodyLimit: 64 * 1024,
    requestTimeout: 30_000,
    ...options,
  } as FastifyServerOptions);

  await registerSecurity(app, { hsts });
  registerSessions(app, db, vault);

  await app.register(swagger, {
    openapi: {
      info: {
        title: "SME Aggregator API",
        description: "Ενιαία πρόσβαση σε προφίλ SMEs, Young Entrepreneurs και Freelancers",
        version: "0.5.0",
      },
    },
  });
  await app.register(swaggerUi, { routePrefix: "/docs", staticCSP: true });

  app.get("/health", { schema: { hide: true } }, async () => {
    await db.query("SELECT 1");
    return { status: "ok" };
  });

  await app.register(
    async (api) => {
      await api.register(authRoutes, dependencies);
      await api.register(profileRoutes, dependencies);
      await api.register(recommendationRoutes, dependencies);
      await api.register(bookmarkRoutes, dependencies);
      await api.register(personalizationRoutes, dependencies);
      await api.register(syncRoutes, dependencies);
    },
    { prefix: "/api" },
  );

  if (webRoot) {
    await app.register(fastifyStatic, {
      root: webRoot,
      setHeaders: (response, path) => {
        const immutable = /[\\/]assets[\\/]/.test(path);
        response.header("Cache-Control", immutable ? "public, max-age=31536000, immutable" : "no-cache");
      },
    });
  }

  app.setNotFoundHandler((request, reply) => {
    const isPage = request.method === "GET" && !/^\/(api|docs|assets)(\/|\?|$)/.test(request.url);
    if (webRoot && isPage) return reply.code(200).sendFile("index.html");
    throw notFound(`Δεν υπάρχει η διεύθυνση ${request.method} ${request.url.split("?")[0]}`);
  });

  return app;
}
