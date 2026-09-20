import type { FastifyInstance } from "fastify";
import { prisma } from "../db/client.js";
import { getInstallationOctokit } from "../github/client.js";

export async function repoRoutes(app: FastifyInstance) {
  app.get<{ Querystring: { clerkUserId: string } }>("/api/repos", async (request, reply) => {
    const { clerkUserId } = request.query;

    if (!clerkUserId) {
      return reply.status(400).send({ error: "Missing clerkUserId" });
    }

    const installation = await prisma.installation.findUnique({ where: { clerkUserId } });

    if (!installation) {
      return reply.send({ repos: [] });
    }

    const octokit = await getInstallationOctokit(installation.installationId);
    const { data } = await octokit.rest.apps.listReposAccessibleToInstallation();

    const repos = data.repositories.map((repo) => ({
      id: repo.id,
      fullName: repo.full_name,
      private: repo.private,
      htmlUrl: repo.html_url,
    }));

    return reply.send({ repos });
  });
}