import { spawnSync } from "node:child_process";
import { verified } from "./guard.js";
import { seed } from "../prisma/seed.js";
import { required } from "../src/config/env.js";
async function main() {
  const cmd = process.argv[2];
  if (!cmd || !["deploy", "status", "seed", "test"].includes(cmd))
    throw Error();
  const test = cmd === "test";
  const { c, direct } = await verified(test);
  try {
    const invoke = (args: string[], env: NodeJS.ProcessEnv, show = false) => {
      const r = spawnSync(process.execPath, args, {
        env,
        stdio: show ? "inherit" : "pipe",
        timeout: 480000,
      });
      if (r.status !== 0) {
        console.error(
          "Failed stage:",
          args.slice(1, 3).join(" "),
          "exit",
          r.status,
        );
        throw Error("Command failed");
      }
    };
    const env = {
      ...process.env,
      DIRECT_URL: direct.href,
      SHADOW_DATABASE_URL: "",
    };
    if (cmd === "seed") {
      await seed(c, required(process.env, "SEED_PASSWORD"));
      return;
    }
    const cli = "node_modules/prisma/build/index.js";
    if (cmd !== "status") invoke([cli, "migrate", "deploy"], env, true);
    invoke([cli, "migrate", "status"], env, true);
    invoke(
      [
        cli,
        "migrate",
        "diff",
        "--from-config-datasource",
        "--to-schema",
        "prisma/schema.prisma",
        "--exit-code",
      ],
      env,
      true,
    );
    if (test)
      invoke(
        ["node_modules/vitest/vitest.mjs", "run", "--no-file-parallelism", "tests/integration"],
        { ...env, ORBIS_TEST_APPROVED: "yes" },
        true,
      );
  } finally {
    await c.end();
  }
}
main()
  .then(() => console.log("Verified command completed"))
  .catch(() => {
    console.error(
      "Database command blocked or failed. Verify development environment, pinned target, runtime role, migration status and schema drift.",
    );
    process.exitCode = 1;
  });
