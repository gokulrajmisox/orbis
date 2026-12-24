import { createHash } from "node:crypto";
import argon2 from "argon2";
import type { Client } from "pg";
import { options } from "../src/modules/auth/service.js";
export async function seed(c: Client, password: string) {
  if (password.length < 24) throw Error("Weak seed secret");
  const hash = await argon2.hash(password, options);
  await c.query("BEGIN");
  try {
    await c.query("SELECT pg_advisory_xact_lock(4199001)");
    for (const n of [1, 2]) {
      const w = "00000000-0000-4000-8000-00000000000" + n;
      await c.query(
        "INSERT INTO workspaces(id,name) VALUES($1,$2) ON CONFLICT(id) DO NOTHING",
        [w, "SYNTHETIC " + n],
      );
      const row = async (sql: string, ...params: unknown[]) =>
        (await c.query(sql, params)).rows[0].id as string;
      const u = await row(
        "INSERT INTO users(email,display_name,password_hash) VALUES($1,$2,$3) ON CONFLICT(email) DO UPDATE SET email=excluded.email RETURNING id",
        "fixture" + n + "@example.invalid",
        "Synthetic " + n,
        hash,
      );
      const m = await row(
        "INSERT INTO memberships(workspace_id,user_id,role) VALUES($1,$2,$3) ON CONFLICT(workspace_id,user_id) DO UPDATE SET user_id=excluded.user_id RETURNING id",
        w,
        u,
        n === 1 ? "analyst" : "viewer",
      );
      const v = await row(
        "INSERT INTO vendors(workspace_id,code,name) VALUES($1,'DEMO','Synthetic vendor') ON CONFLICT(workspace_id,code) DO UPDATE SET code=excluded.code RETURNING id",
        w,
      );
      const a = await row(
        "INSERT INTO bank_accounts(workspace_id,code,label,last_four) VALUES($1,'DEMO','Synthetic account','0000') ON CONFLICT(workspace_id,code) DO UPDATE SET code=excluded.code RETURNING id",
        w,
      );
      for (const bank of [false, true]) {
        const kind = bank ? "statement" : "invoices",
          key = "synthetic/" + w + "/" + kind;
        const bytes = Buffer.from(
          bank
            ? "reference,date,direction,amount,currency,description,invoice_reference,vendor_code\nFT1,2026-11-30,debit,100.00,INR,Synthetic,I1,DEMO\n"
            : "invoice_number,vendor_code,issue_date,due_date,amount,currency\nI1,DEMO,2026-11-01,2026-11-30,100.00,INR\n",
        );
        const digest = createHash("sha256").update(bytes).digest();
        if (
          (
            await c.query(
              "SELECT FROM imports WHERE workspace_id=$1 AND kind=$2 AND digest=$3",
              [w, kind, digest],
            )
          ).rowCount
        )
          continue;
        const id = await row(
          `INSERT INTO imports(workspace_id,actor,kind,filename,object_key,digest,bytes,parser,status,confirmed_by,confirmed_at,rows,account_id,coverage_from,coverage_to)
 VALUES ($1,$2,$3,$4,$5,$6,$7,'synthetic-v1','confirmed',$2,now(),1,$8,$9,$10) RETURNING id`,
          w,
          m,
          kind,
          kind + ".csv",
          key,
          digest,
          bytes.length,
          bank ? a : null,
          bank ? "2026-11-01" : null,
          bank ? "2026-12-16" : null,
        );
        await c.query(
          bank
            ? "INSERT INTO transactions(workspace_id,import_id,vendor_id,row_no,reference,posted,direction,description,amount,invoice_reference) VALUES($1,$2,$3,2,'FT1','2026-11-30','debit','Synthetic',10000,'I1')"
            : "INSERT INTO invoices(workspace_id,import_id,vendor_id,row_no,number,normalized_number,issue_date,due_date,amount) VALUES($1,$2,$3,2,'I1','I1','2026-11-01','2026-11-30',10000)",
          [w, id, v],
        );
      }
    }
    await c.query("COMMIT");
  } catch (e) {
    await c.query("ROLLBACK");
    throw e;
  }
}
