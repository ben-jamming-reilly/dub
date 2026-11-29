import { AsyncLocalStorage } from "node:async_hooks";
import fs from "node:fs";
import path from "node:path";

async function main() {
  // Schema imports use Next.js server logging, which expects this native global.
  Object.assign(globalThis, { AsyncLocalStorage });
  const { document } = await import("@/lib/openapi");
  fs.writeFileSync(
    path.join("openapi.json"),
    JSON.stringify(document, null, 2),
  );
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
