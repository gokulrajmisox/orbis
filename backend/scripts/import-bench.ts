import { harness, form, invoices } from "./import-client.js";
import { decode, validate } from "../src/modules/imports/csv.js";
import { profile, reset, finish, stats } from "./profile.js";
import { randomUUID } from "node:crypto";
import { writeFileSync } from "node:fs";
import { channel } from "node:diagnostics_channel";
async function main() {
  const h = await harness();
  const results: object[] = [];
  channel("orbis.csv").subscribe((value) => results.push(value as object));
  try {
    profile(h.db.pool);
    const { call } = await h.login();
    const now = () => performance.now();
    async function measure(
      label: string,
      n: number,
      op: () => ReturnType<typeof call>,
      repeat = 1,
    ) {
      reset();
      const start = process.memoryUsage().rss;
      const times = [];
      let data;
      for (let i = 0; i < repeat; i++) {
        const t = now(),
          r = await op();
        times.push(now() - t);
        if (![200, 202].includes(r.status)) {
          console.log(label, r.status, r.data.error?.code);
          throw Error();
        }
        data = r.data;
      }
      const metrics = finish();
      const row = {
        label,
        records: n,
        ...stats(times),
        rssDelta: process.memoryUsage().rss - start,
        calls: metrics.roundTrip?.n,
        metrics,
      };
      results.push(row);
      console.log(label, n, row.p95, row.calls);
      return data;
    }
    await call("imports");
    for (const n of [100, 1000, 10000]) {
      const totalStart = now();
      const csv = invoices(n, randomUUID());
      const t = now(),
        parsed = decode(Buffer.from(csv)),
        u = now();
      const v = validate(
        parsed,
        { kind: "invoices" },
        [{ id: randomUUID(), code: "DEMO", name: "Synthetic vendor" }],
        "",
      );
      if (v.total) throw Error();
      results.push({
        n,
        bytes: Buffer.byteLength(csv),
        parseMs: u - t,
        validationMs: now() - u,
      });
      const staged = await measure("stage", n, () =>
        call("imports?kind=invoices", "POST", form(csv)),
      );
      if (staged.status !== "ready") throw Error();
      const path = "imports/" + staged.id;
      await measure("preview", n, () => call(path + "/preview"), 10);
      const confirmStart = now();
      let done = await measure("confirm", n, () =>
        call(path + "/confirm", "POST", { version: staged.preview.version }),
      );
      reset();
      while (done.status === "processing" && now() - confirmStart < 65000) {
        await new Promise((resolve) => setTimeout(resolve, 1500));
        const poll = await call(path);
        console.log(
          "poll",
          poll.status,
          poll.data.status ?? poll.data.error?.code,
        );
        if (poll.status !== 200) throw Error();
        done = poll.data;
      }
      results.push({
        n,
        totalWithTenPreviewsMs: now() - totalStart,
        confirmationThroughReceiptMs: now() - confirmStart,
        includingPolls: finish(),
      });
      if (
        done.status !== "confirmed" ||
        Number(
          (
            await h.admin.query(
              "select count(*) from invoices where import_id=$1",
              [staged.id],
            )
          ).rows[0].count,
        ) !== n
      )
        throw Error();
    }
    reset();
    const t = now();
    const batch = await Promise.all(
      [1, 2].map(() =>
        call(
          "imports?kind=invoices",
          "POST",
          form(invoices(100, randomUUID())),
        ),
      ),
    );
    if (batch.some((r) => r.data.status !== "ready")) throw Error();
    results.push({
      concurrent: 2,
      recordsEach: 100,
      ms: now() - t,
      metrics: finish(),
    });
    for (const r of batch)
      if (
        (
          await call("imports/" + r.data.id, "DELETE", {
            version: r.data.preview.version,
          })
        ).status !== 200
      )
        throw Error();
    if ((await call("auth/logout", "POST")).status !== 204) throw Error();
    writeFileSync(
      "../docs/performance/phase5-final.json",
      JSON.stringify({ failures: 0, results }, null, 2),
    );
  } finally {
    await h.close();
  }
}
main().catch(() => {
  console.error("Import benchmark failed");
  process.exitCode = 1;
});
