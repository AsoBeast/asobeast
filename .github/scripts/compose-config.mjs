import { execFileSync } from "node:child_process";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const root = resolve(
  dirname(fileURLToPath(import.meta.url)),
  "..",
  "..",
);

export const PUBLISHED_COMPOSITIONS = [
  ["docker-compose.yml"],
  ["docker-compose.yml", "docker-compose.tunnel.yml"],
  ["docker-compose.pull.yml"],
  ["docker-compose.pull.yml", "docker-compose.tunnel.yml"],
  ["docker-compose.portainer.yml"],
];

export function composeConfig(files, env = {}) {
  const raw = execFileSync(
    "docker",
    [
      "compose",
      ...files.flatMap((file) => ["-f", file]),
      "config",
      "--format",
      "json",
    ],
    {
      cwd: root,
      encoding: "utf8",
      env: {
        ...process.env,
        POSTGRES_PASSWORD: process.env.POSTGRES_PASSWORD ?? "verify",
        AUTH_SECRET: process.env.AUTH_SECRET ?? "verify".repeat(8),
        ASOBEAST_DOMAIN: process.env.ASOBEAST_DOMAIN ?? "asobeast.example.com",
        TUNNEL_TOKEN: process.env.TUNNEL_TOKEN ?? "verify",
        ...env,
      },
    },
  );
  return JSON.parse(raw);
}
