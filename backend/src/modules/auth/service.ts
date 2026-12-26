import { randomBytes, createHmac, timingSafeEqual } from "node:crypto";
import { readSql } from "./read.js";
import argon2 from "argon2";
import { context, type DB, type Tx } from "../../plugins/database.js";
export const options = {
  type: argon2.argon2id,
  memoryCost: 19456,
  timeCost: 2,
  parallelism: 1,
} as const;
export const roles = {
  admin: ["read", "review", "write", "export", "admin"],
  analyst: ["read", "review", "write", "export"],
  reviewer: ["read", "review"],
  viewer: ["read"],
};
export function allowed(role: string, permission: string) {
  return (
    Object.hasOwn(roles, role) &&
    roles[role as keyof typeof roles].includes(permission)
  );
}
export type Login = { email: string; password: string; workspaceId?: string };
export type Patch = {
  version: number;
  motion?: string;
  dateFormat?: string;
  collapsed?: boolean;
  high?: boolean;
  completion?: boolean;
};
type Principal = {
  sid: string;
  member: string;
  workspace: string;
  uid: string;
  role_name: keyof typeof roles;
  csrf: Uint8Array;
  choices: { id: string; name: string }[];
  email: string;
  display_name: string;
};
export class Fault extends Error {
  constructor(
    public status: number,
    public code: string,
  ) {
    super(code);
  }
}
async function audit(
  tx: Tx,
  w: string,
  m: string,
  event: string,
  id: string,
  outcome = "success",
) {
  await tx.$executeRaw`INSERT INTO audit_logs (workspace_id,actor,action,target_type,target_id,metadata,outcome)
 VALUES (${w}::uuid,${m}::uuid,${event},'session',${id}::uuid,'{}'::jsonb,${outcome})`;
}
export async function service(db: DB, secret: string) {
  const hash = (s: string) => createHmac("sha256", secret).update(s).digest();
  const csrf = (token: string) => hash("csrf:" + token).toString("hex");
  const dummy = await argon2.hash(randomBytes(32), options);
  async function login(body: Login) {
    const [user] = await db.client.$queryRaw<
      { hash: string; workspace: string; member: string }[]
    >`SELECT * FROM login_identity(${body.email.toLowerCase()},${body.workspaceId ?? null}::uuid)`;
    const valid = await argon2.verify(user?.hash ?? dummy, body.password);
    if (!valid || !user) throw new Fault(401, "INVALID_CREDENTIALS");
    const token = randomBytes(32).toString("hex"),
      digest = hash(token),
      anti = csrf(token);
    const { workspace: w, member: m } = user;
    await db.client.$transaction(async (tx) => {
      await context(tx, w, m, digest);
      const [row] = await tx.$queryRaw<
        { id: string }[]
      >`INSERT INTO sessions(workspace_id,member_id,token_digest,csrf_digest,expires_at)
 VALUES(${w}::uuid,${m}::uuid,${digest},${hash(anti)},now()+interval '8 hours') RETURNING id`;
      await audit(tx, w, m, "login", row!.id);
    });
    return { token, csrfToken: anti };
  }
  type Identity = Pick<
    Principal,
    "uid" | "workspace" | "role_name" | "email" | "display_name" | "choices"
  >;
  type Preferences = {
    version: number;
    motion: string;
    date_format: string;
    collapsed: boolean;
    high: boolean;
    completion: boolean;
  };
  function preferences(r: Preferences | null) {
    return {
      version: r?.version ?? 1,
      motion: r?.motion ?? "system",
      dateFormat: r?.date_format ?? "MMM D, YYYY",
      collapsed: r?.collapsed ?? false,
      high: r?.high ?? true,
      completion: r?.completion ?? true,
      digest: false,
    };
  }
  function identity(p: Identity, op: "me" | "workspaces", token: string) {
    if (op === "workspaces") return { items: p.choices };

    return {
      id: p.uid,
      name: p.display_name,
      email: p.email,
      workspaceId: p.workspace,
      role: p.role_name,
      permissions: roles[p.role_name],
      csrfToken: csrf(token),
      motion: preferences((p as Identity & {prefs?:Preferences}).prefs ?? null).motion,
      workspaces: p.choices,
    };
  }
  async function execute(
    token: string | undefined,
    op: "me" | "logout" | "workspaces" | "prefs" | "patch",
    anti?: string,
    patch?: Patch,
  ) {
    if (!token || !/^\w{64}$/.test(token))
      throw new Fault(401, "UNAUTHENTICATED");
    const digest = hash(token);
    if (op === "me" || op === "workspaces" || op === "prefs") {
      for (const refresh of [false, true]) {
        const {
          rows: [p],
        } = await db.pool.query<
          Identity & { recent: boolean; prefs: Preferences | null }
        >(
          readSql(op !== "workspaces", refresh),
          refresh
            ? [
                digest,
                Object.keys(roles).filter((role) => allowed(role, "read")),
              ]
            : [digest],
        );
        if (!p) throw new Fault(401, "UNAUTHENTICATED");
        if (!allowed(p.role_name, "read")) break;
        if (p.recent)
          return op === "prefs" ? preferences(p.prefs) : identity(p, op, token);
      }
      // Preserve the audited denial path and fail closed if a due update
      // could not be confirmed. Never upgrade a shared lock in place.
    }
    const result = await db.client.$transaction(async (tx) => {
      const [p] = await tx.$queryRaw<
        Principal[]
      >`SELECT * FROM session_identity(${digest})`;
      if (!p) throw new Fault(401, "UNAUTHENTICATED");
      const { workspace: w, member: m, sid } = p;
      await context(tx, w, m, digest);
      const [locked] =
        (await tx.$queryRaw`SELECT id FROM sessions WHERE id=${sid}::uuid AND revoked_at IS NULL AND expires_at>clock_timestamp() AND last_seen>clock_timestamp()-interval '30 minutes' FOR UPDATE`) as {
          id: string;
        }[];
      if (!locked) throw new Fault(401, "UNAUTHENTICATED");
      if (
        !allowed(p.role_name, "read") ||
        ((op === "logout" || op === "patch") &&
          (!anti || !timingSafeEqual(hash(anti), p.csrf)))
      ) {
        await audit(tx, w, m, "access_denied", sid, "denied");
        return new Fault(403, "FORBIDDEN");
      }
      if (op === "logout") {
        await audit(tx, w, m, "logout", sid);
        await tx.$executeRaw`UPDATE sessions SET revoked_at=now() WHERE id=${sid}::uuid`;
        return null;
      }
      await tx.$executeRaw`UPDATE sessions SET last_seen=now() WHERE id=${sid}::uuid AND last_seen<now()-interval '1 minute'`;
      if (op === "workspaces" || op === "me") return identity(p, op, token);
      if (patch) {
        await tx.$executeRaw`INSERT INTO user_preferences(workspace_id,member_id) VALUES(${w}::uuid,${m}::uuid) ON CONFLICT DO NOTHING`;
        const updated = await tx.user_preferences.updateMany({
          where: { workspace_id: w, member_id: m, version: patch.version },
          data: {
            version: { increment: 1 },
            updated_at: new Date(),
            motion: patch.motion,
            date_format: patch.dateFormat,
            collapsed: patch.collapsed,
            high: patch.high,
            completion: patch.completion,
          },
        });
        if (!updated.count) throw new Fault(409, "STALE_VERSION");
        await audit(tx, w, m, "preferences_changed", sid);
      }
      const r = await tx.user_preferences.findFirst({
        where: { workspace_id: w, member_id: m },
      });
      return preferences(r);
    });
    if (result instanceof Fault) throw result;
    return result;
  }
  return { login, execute };
}
export type Auth = Awaited<ReturnType<typeof service>>;
