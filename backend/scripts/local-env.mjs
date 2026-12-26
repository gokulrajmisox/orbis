import { randomBytes } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
const template = readFileSync(
  new URL("../.env.example", import.meta.url),
  "utf8",
);
const values = template
  .replace(
    "SESSION_SECRET=",
    "SESSION_SECRET=" + randomBytes(32).toString("hex"),
  )
  .replace(
    "SEED_PASSWORD=",
    "SEED_PASSWORD=" + randomBytes(24).toString("hex"),
  );
writeFileSync(new URL("../.env", import.meta.url), values, {
  flag: "wx",
  mode: 0o600,
});
