import swagger from "@fastify/swagger";
import swaggerUi from "@fastify/swagger-ui";
import Fastify, { type FastifyServerOptions } from "fastify";
import type { Database } from "./database.ts";
import { profileRoutes } from "./profiles/routes.ts";

export async function buildApp(db: Database, options: FastifyServerOptions = {}) {
  const app = Fastify(options);

  await app.register(swagger, {
    openapi: {
      info: {
        title: "SME Aggregator API",
        description: "Ενιαία πρόσβαση σε προφίλ SMEs, Young Entrepreneurs και Freelancers",
        version: "0.3.0",
      },
    },
  });
  await app.register(swaggerUi, { routePrefix: "/docs" });

  app.get("/health", { schema: { hide: true } }, async () => {
    await db.query("SELECT 1");
    return { status: "ok" };
  });
  await app.register(profileRoutes, { db });

  return app;
}
