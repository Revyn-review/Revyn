import type { FastifyInstance } from "fastify";
import { prisma } from "../db/client.js";

export async function reviewRoutes(app: FastifyInstance) {
  app.get<{ Querystring: { clerkUserId: string } }>(
    "/api/reviews",
    async (request, reply) => {
      const { clerkUserId } = request.query;

      if (!clerkUserId) {
        return reply.status(400).send({ error: "Missing clerkUserId" });
      }

      const installation = await prisma.installation.findUnique({
        where: { clerkUserId },
        include: {
          reviews: {
            orderBy: { createdAt: "desc" },
            take: 50,
          },
        },
      });

      if (!installation) {
        return reply.send({ reviews: [] });
      }

      return reply.send({ reviews: installation.reviews });
    },
  );

  app.get<{ Params: { id: string } }>(
    "/api/reviews/:id",
    async (request, reply) => {
      const { id } = request.params;

      const review = await prisma.review.findUnique({ where: { id } });

      if (!review) {
        return reply.status(404).send({ error: "Review not found" });
      }

      return reply.send({ review });
    },
  );
}
