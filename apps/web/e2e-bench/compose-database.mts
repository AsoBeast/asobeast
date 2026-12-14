const REFUSAL =
  "the fault case locks the bench Compose postgres, so DATABASE_URL must name a _bench database on it";
const COMPOSE_HOSTS = ["localhost", "127.0.0.1"];
const COMPOSE_PORT = "5434";

export function composeBenchDatabase(url: string | undefined): string {
  const parsed = URL.parse(url ?? "");
  const name = parsed?.pathname.slice(1) ?? "";
  const onCompose =
    COMPOSE_HOSTS.includes(parsed?.hostname ?? "") &&
    parsed?.port === COMPOSE_PORT;
  if (!onCompose || !name.endsWith("_bench") || name.includes("/")) {
    throw new Error(REFUSAL);
  }
  return name;
}
