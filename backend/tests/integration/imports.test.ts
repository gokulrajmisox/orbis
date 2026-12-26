import { it, expect, describe, beforeAll, afterAll } from "vitest";
import { randomUUID, createHmac } from "node:crypto";
import { harness, form, invoices } from "../../scripts/import-client.js";
describe.skipIf(process.env.ORBIS_TEST_APPROVED !== "yes")(
  "disposable CSV workflow",
  () => {
    let h: Awaited<ReturnType<typeof harness>>,
      user: Awaited<ReturnType<typeof h.login>>,
      account: string;
    const prefix = randomUUID(),
      csv = invoices(2, prefix);
    let id: string, version: string;
    const invoice = "imports?kind=invoices";
    beforeAll(async () => {
      h = await harness();
      user = await h.login();
      account = (await user.call("imports")).data.accounts[0].id;
    });
    afterAll(async () => {
      await h?.close();
    });
    it("authenticates before upload, requires CSRF and rejects unsafe files", async () => {
      expect((await fetch(h.base + "/api/v1/imports")).status).toBe(401);
      expect((await user.call(invoice, "POST", form(csv), "bad")).status).toBe(
        403,
      );
      expect(
        (await user.call(invoice, "POST", form(csv, "bad.pdf"))).status,
      ).toBe(400);
      expect(
        (await user.call(invoice, "POST", form(csv, "../bad.csv"))).status,
      ).toBe(400);
      expect(
        (
          await user.call(
            invoice,
            "POST",
            form("x".repeat(10 * 1024 * 1024 + 1)),
          )
        ).status,
      ).toBe(413);
      expect(
        (await user.call(invoice, "POST", form("a,b\n1,2,3"))).status,
      ).toBe(422);
    });
    it("stages real rows and deduplicates renamed bytes", async () => {
      const a = await user.call(invoice, "POST", form(csv));
      expect(a.status).toBe(200);
      id = a.data.id;
      version = a.data.preview.version;
      expect(a.data.preview.normalized[0]).toMatchObject({
        row_no: 2,
        number: prefix + "-0",
        amount: "125050",
      });
      expect(
        (await user.call(invoice, "POST", form(csv, "renamed.csv"))).data,
      ).toMatchObject({ id, duplicate: true });
    });
    it("rejects viewers and hides another workspace even from authorized writers", async () => {
      const other = await h.login(2);
      expect((await other.call(invoice, "POST", form(csv))).status).toBe(403);
      const w = "00000000-0000-4000-8000-000000000002";
      try {
        await h.admin.query(
          "UPDATE memberships SET role='analyst' WHERE workspace_id=$1",
          [w],
        );
        expect((await other.call("imports/" + id)).status).toBe(404);
        expect(
          (await other.call("imports/" + id + "/confirm", "POST", { version }))
            .status,
        ).toBe(404);
      } finally {
        await h.admin.query(
          "UPDATE memberships SET role='viewer' WHERE workspace_id=$1",
          [w],
        );
      }
    });
    it("rolls back publication on database failure after inserts", async () => {
      const client = await h.db.pool.connect();
      const query = client.query;
      let failed = false;
      client.query = function (...args: any[]) {
        if (
          typeof args[0] === "string" &&
          args[0].startsWith("INSERT INTO audit_logs")
        ) {
          failed = true;
          return (query as any).call(client, "SELECT 1/0");
        }
        return (query as any).apply(client, args);
      } as typeof client.query;
      client.release();
      try {
        expect(
          (await user.call("imports/" + id + "/confirm", "POST", { version }))
            .status,
        ).toBe(500);
        expect(failed).toBe(true);
        expect(
          (await h.admin.query("SELECT FROM invoices WHERE import_id=$1", [id]))
            .rowCount,
        ).toBe(0);
        expect((await user.call("imports/" + id)).data.status).toBe("ready");
      } finally {
        client.query = query;
      }
    });
    it("serializes concurrent confirmation and returns the original receipt on retry", async () => {
      const confirm = () =>
        user.call("imports/" + id + "/confirm", "POST", { version });
      const both = await Promise.all([confirm(), confirm()]);
      expect(both.map((r) => r.data.status)).toEqual([
        "confirmed",
        "confirmed",
      ]);
      expect((await confirm()).data.status).toBe("confirmed");
      expect(
        (
          await h.admin.query(
            "SELECT row_no,amount FROM invoices WHERE import_id=$1 ORDER BY row_no",
            [id],
          )
        ).rows,
      ).toEqual([
        { row_no: 2, amount: "125050" },
        { row_no: 3, amount: "125050" },
      ]);
      expect(
        (
          await h.admin.query(
            "SELECT FROM audit_logs WHERE target_id=$1 AND action='import_confirmed'",
            [id],
          )
        ).rowCount,
      ).toBe(1);
      expect(
        (
          await h.admin.query(
            "SELECT FROM imports WHERE id=$1 AND source_csv IS NULL",
            [id],
          )
        ).rowCount,
      ).toBe(1);
    });
    it("retains history after restart and blocks conflicting invoice reimports", async () => {
      await h.close();
      h = await harness();
      user = await h.login();
      expect(
        (await user.call("imports")).data.items.some(
          (x: { id: string }) => x.id === id,
        ),
      ).toBe(true);
      const a = (
        await user.call(invoice, "POST", form(csv.replace("1250.50", "10.00")))
      ).data;
      expect(
        (
          await user.call("imports/" + a.id + "/confirm", "POST", {
            version: a.preview.version,
          })
        ).status,
      ).toBe(409);
    });
    it("paginates errors, revalidates mappings, rejects stale preview and discards", async () => {
      const invalid = invoices(51, randomUUID()).replaceAll("1250.50", "1.001");
      const a = (await user.call(invoice, "POST", form(invalid))).data;
      expect(a.errors).toBe(51);
      const repeat = await user.call(invoice, "POST", form(invalid));
      expect(repeat.data.duplicate).toBe(true);
      expect(repeat.data.issues).toHaveLength(50);
      expect(
        (await user.call("imports/" + a.id + "/errors?page=2")).data.issues,
      ).toHaveLength(1);
      const url = "imports/" + a.id;
      const next = await user.call(url + "/mapping", "PATCH", {
        version: a.preview.version,
        mapping: a.preview.mapping,
      });
      expect(next.data.status).toBe("rejected");
      expect(
        (
          await user.call(url + "/confirm", "POST", {
            version: a.preview.version,
          })
        ).status,
      ).toBe(409);
      expect(
        (await user.call(url, "DELETE", { version: next.data.preview.version }))
          .status,
      ).toBe(200);
      expect((await user.call(url)).status).toBe(404);
    });
    it("confirms statements, rejects overlap and reused bank references", async () => {
      const days = (
        await h.admin.query(
          "SELECT (coalesce(max(coverage_to),date '2027-02-01')+10)::text d,(coalesce(max(coverage_to),date '2027-02-01')+11)::text e FROM imports WHERE status='confirmed' AND account_id=$1",
          [account],
        )
      ).rows[0];
      async function submit(date: string, ref: string) {
        const path =
          "imports?kind=statement&account=" +
          account +
          "&from=" +
          date +
          "&to=" +
          date;
        const a = (
          await user.call(
            path,
            "POST",
            form(
              "Reference,Date,Description,Amount,Direction,Currency\n" +
                ref +
                "," +
                date +
                ",Transfer,100.00,debit,INR",
            ),
          )
        ).data;
        return user.call("imports/" + a.id + "/confirm", "POST", {
          version: a.preview.version,
          complete: false,
        });
      }
      expect((await submit(days.d, prefix)).data.status).toBe("confirmed");
      expect((await submit(days.d, randomUUID())).status).toBe(409);
      expect((await submit(days.e, prefix)).status).toBe(409);
    }, 60000);
    it("denies expired sessions", async () => {
      const digest = createHmac("sha256", h.secret)
        .update(user.cookie.split("=")[1]!)
        .digest();
      await h.admin.query(
        "UPDATE sessions SET last_seen=now()-interval '31 minutes' WHERE token_digest=$1",
        [digest],
      );
      expect((await user.call("imports")).status).toBe(401);
    });
  },
);
