const now = () => performance.now();
let enabled = false;
let values: Record<string, number[]> = {};
function reset() {
  values = {};
  enabled = true;
}
function record(key: string, elapsed: number) {
  if (!enabled) return;
  const list = (values[key] ??= []);
  if (list.length < 4096) list.push(elapsed);
}
function stats(list: number[]) {
  const sorted = [...list].sort((a, b) => a - b);
  return {
    n: list.length,
    mean: list.reduce((a, b) => a + b, 0) / list.length,
    p50: sorted[Math.ceil(list.length * 0.5) - 1],
    p95: sorted[Math.ceil(list.length * 0.95) - 1],
    p99: sorted[Math.ceil(list.length * 0.99) - 1],
  };
}
function finish() {
  enabled = false;
  return Object.fromEntries(Object.entries(values).map(([k, v]) => [k, stats(v)]));
}
function label(s: string) {
  for (const [match, name] of [
    ["BEGIN", "begin"],
    ["COMMIT", "commit"],
    ["ROLLBACK", "rollback"],
    ["read_identity", "read"],
    ["session_identity", "identity"],
    ["login_identity", "credential"],
    ["set_config", "context"],
    ["FOR UPDATE", "lock"],
    ["last_seen=", "touch"],
    ["audit_logs (", "audit"],
    ["pg_roles", "ready"],
    ["user_preferences", "preferences"],
  ] as const)
    if (s.includes(match)) return name;
  return "other";
}
function wrap(target: any, method: string, key: string) {
  const orig = target[method];
  let transactionStart: number | undefined;
  target[method] = function (...args: any[]) {
    const start = now(),
      kind = key || label(args[0]?.text ?? args[0] ?? "");
    const end = () => {
      if (kind === "begin") transactionStart = start;
      if ((kind === "commit" || kind === "rollback") && transactionStart !== undefined) {
        record("transaction", now() - transactionStart);
        transactionStart = undefined;
      }
      record(kind, now() - start);
      if (!key) record("roundTrip", now() - start);
    };
    const cb = args.at(-1);
    if (typeof cb === "function") {
      args[args.length - 1] = (...a: any[]) => {
        end();
        return cb(...a);
      };
      return orig.apply(this, args);
    }
    return orig.apply(this, args).finally(end);
  };
}
function profile(pool: import("pg").Pool) {
  if (process.env.NODE_ENV !== "development") throw Error("development only");
  pool.on("connect", (client) => wrap(client, "query", ""));
  wrap(pool, "connect", "acquire");
}
function hooks(app: import("fastify").FastifyInstance) {
  const starts = new WeakMap();
  app.addHook("preHandler", async (_req, res) => record("beforeHandler", res.elapsedTime));
  app.addHook("preSerialization", async (req, _res, data) => {
    starts.set(req, now());
    return data;
  });
  app.addHook("onSend", async (req, _res, data) => {
    const t = starts.get(req);
    if (t) record("serialize", now() - t);
    return data;
  });
  app.addHook("onResponse", async (_req, res) => record("request", res.elapsedTime));
}
export { finish, hooks, now, profile, record, reset, stats };
