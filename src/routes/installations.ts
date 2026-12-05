import type { FastifyInstance } from "fastify";
import { getAuth } from "@clerk/fastify";
import { prisma } from "../db/client.js";
import { getInstallationOctokit } from "../github/client.js";
import { userOwnsInstallation } from "../github/userAuth.js";

interface Body {
  installationId: number;
  code?: string;
}

export async function installationRoutes(app: FastifyInstance) {
  app.post<{ Body: Body }>("/api/installations", async (request, reply) => {
    const userId = getAuth(request).userId!; // the preHandler guarantees this
    const { installationId, code } = request.body ?? ({} as Body);
    if (!installationId)
      return reply.status(400).send({ error: "Missing installationId" });

    // Refreshing an installation you already own needs no code. Linking a new one does.
    const existing = await prisma.installation.findUnique({
      where: { clerkUserId: userId },
    });
    if (existing?.installationId !== installationId) {
      if (!code || !(await userOwnsInstallation(code, installationId))) {
        return reply
          .status(403)
          .send({ error: "Installation does not belong to this GitHub user" });
      }
    }

    const octokit = await getInstallationOctokit(installationId);
    const { data } = await octokit.rest.apps.getInstallation({
      installation_id: installationId,
    });
    const githubLogin =
      (data.account as { login?: string } | null)?.login ?? "unknown";

    try {
      const installation = await prisma.installation.upsert({
        where: { clerkUserId: userId },
        update: { installationId, githubLogin },
        create: { clerkUserId: userId, installationId, githubLogin },
      });
      return reply.send({ installation });
    } catch (err: any) {
      if (err?.code === "P2002") {
        return reply
          .status(409)
          .send({ error: "Installation is already linked to another account" });
      }
      throw err;
    }
  });

  app.delete("/api/installations", async (request, reply) => {
    const userId = getAuth(request).userId!;
    // Reviews reference the installation, so they go first. This was the silent failure.
    await prisma.$transaction([
      prisma.review.deleteMany({
        where: { installation: { clerkUserId: userId } },
      }),
      prisma.installation.deleteMany({ where: { clerkUserId: userId } }),
    ]);
    return reply.send({ success: true });
  });
}
