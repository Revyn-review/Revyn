import type { FastifyInstance } from "fastify";
import { getAuth } from "@clerk/fastify";
import { prisma } from "../db/client.js";

export async function reviewRoutes(app: FastifyInstance) {
  app.get("/api/reviews", async (request, reply) => {
    const userId = getAuth(request).userId!;
    const installation = await prisma.installation.findUnique({
      where: { clerkUserId: userId },
      include: { reviews: { orderBy: { createdAt: "desc" }, take: 50 } },
    });
    return reply.send({ reviews: installation?.reviews ?? [] });
  });

  app.get<{ Params: { id: string } }>(
    "/api/reviews/:id",
    async (request, reply) => {
      const userId = getAuth(request).userId!;
      const review = await prisma.review.findFirst({
        where: { id: request.params.id, installation: { clerkUserId: userId } },
      });
      if (!review) return reply.status(404).send({ error: "Review not found" });
      return reply.send({ review });
    },
  );
}