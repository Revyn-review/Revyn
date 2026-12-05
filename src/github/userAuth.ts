import { config } from "../config.js";

export async function userOwnsInstallation(
  code: string,
  installationId: number,
) {
  const tokenRes = await fetch("https://github.com/login/oauth/access_token", {
    method: "POST",
    headers: { Accept: "application/json", "Content-Type": "application/json" },
    body: JSON.stringify({
      client_id: config.github.clientId,
      client_secret: config.github.clientSecret,
      code,
    }),
  });
  const { access_token } = (await tokenRes.json()) as { access_token?: string };
  if (!access_token) return false;

  const res = await fetch(
    "https://api.github.com/user/installations?per_page=100",
    {
      headers: {
        Authorization: `Bearer ${access_token}`,
        Accept: "application/vnd.github+json",
        "X-GitHub-Api-Version": "2022-11-28",
      },
    },
  );
  if (!res.ok) return false;

  const data = (await res.json()) as { installations: Array<{ id: number }> };
  return data.installations.some((i) => i.id === installationId);
}
