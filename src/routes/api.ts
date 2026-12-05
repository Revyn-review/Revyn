import type { FastifyInstance } from "fastify";
import { clerkPlugin, getAuth } from "@clerk/fastify";
import { installationRoutes } from "./installations.js";
import { reviewRoutes } from "./reviews.js";
import { repoRoutes } from "./repos.js";

// Clerk runs only inside this scope, so the GitHub webhook route is unaffected.
export async function apiRoutes(app: FastifyInstance) {
  await app.register(clerkPlugin);

  app.addHook("preHandler", async (request, reply) => {
    if (!getAuth(request).userId) {
      return reply.status(401).send({ error: "Unauthorized" });
    }
  });

  await app.register(installationRoutes);
  await app.register(reviewRoutes);
  await app.register(repoRoutes);
}
