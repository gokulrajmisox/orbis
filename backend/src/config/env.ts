import "dotenv/config";
export type Env = NodeJS.ProcessEnv;
export function required(e: Env, key: string) {
  const value = e[key]?.trim();
  if (!value) throw Error("Missing " + key);
  return value;
}
export function connection(raw: string, pooled: boolean) {
  try {
    const u = new URL(raw);
    if (
      !["postgresql:", "postgres:"].includes(u.protocol) ||
      !u.password ||
      !u.username ||
      !/^\/[\w-]+$/.test(u.pathname) ||
      !/^ep-[a-z0-9-]+(\.[a-z0-9-]+)+\.neon\.tech$/.test(u.hostname) ||
      u.hostname.split(".")[0]!.endsWith("-pooler") !== pooled ||
      u.searchParams.get("sslmode") !== "verify-full" ||
      [...u.searchParams.keys()].some((k) => k !== "sslmode") ||
      u.searchParams.size !== 1 ||
      u.hash ||
      (u.port && u.port !== "5432")
    )
      throw Error();
    if (pooled && u.username !== "orbis_runtime") throw Error();
    return u;
  } catch {
    throw Error(
      "Invalid Neon " +
        (pooled ? "pooled runtime" : "direct migration") +
        " URL (require sslmode=verify-full)",
    );
  }
}
export function config(e: Env = process.env) {
  if (e.NODE_TLS_REJECT_UNAUTHORIZED === "0")
    throw Error("Invalid TLS configuration");
  const mode = e.NODE_ENV ?? "development",
    host = e.HOST ?? "127.0.0.1",
    port = Number(e.PORT ?? 8000),
    origin = e.FRONTEND_ORIGIN ?? "http://localhost:5173",
    level = e.LOG_LEVEL ?? "info";
  if (
    !["test", "development", "production"].includes(mode) ||
    !["127.0.0.1", "localhost", "::1"].includes(host) ||
    !Number.isInteger(port) ||
    port < 1 ||
    port > 65535 ||
    !["info", "warn", "error", "silent"].includes(level)
  )
    throw Error("Invalid server configuration");
  let secure = false;
  try {
    const u = new URL(origin);
    secure = u.protocol === "https:";
    if (
      u.origin !== origin ||
      (!secure &&
        (mode === "production" ||
          u.protocol !== "http:" ||
          !["localhost", "127.0.0.1"].includes(u.hostname)))
    )
      throw Error();
  } catch {
    throw Error("Invalid FRONTEND_ORIGIN");
  }
  const secret = required(e, "SESSION_SECRET");
  if (!/^[\da-f]{64}$/i.test(secret) || new Set(secret).size < 10)
    throw Error("SESSION_SECRET requires 32 random bytes as hex");
  const url = connection(
    required(e, mode === "test" ? "TEST_DATABASE_URL" : "DATABASE_URL"),
    true,
  );
  return { mode, host, port, origin, level, secure, secret, url };
}
export type Config = ReturnType<typeof config>;
