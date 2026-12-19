import { spawnSync } from "node:child_process";
import { existsSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const apiDir = join(process.cwd(), "src", "app", "api");
const backupDir = join(process.cwd(), ".pages-api-backup");

if (existsSync(backupDir)) {
  throw new Error(`Temporary API backup already exists: ${backupDir}`);
}

let moved = false;
try {
  if (existsSync(apiDir)) {
    renameSync(apiDir, backupDir);
    moved = true;
  }

  const result = spawnSync("npm", ["run", "build"], {
    cwd: process.cwd(),
    env: process.env,
    stdio: "inherit",
  });

  if (result.status !== 0) {
    process.exitCode = result.status ?? 1;
  } else {
    writeFileSync(join(process.cwd(), "out", ".nojekyll"), "");
  }
} finally {
  if (moved) {
    renameSync(backupDir, apiDir);
  }
}
