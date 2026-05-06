import { Pool } from "pg";
import { getSyncConfig } from "../utils/syncUtils";
import { runQaChecks } from "./checks";

async function run() {
  const { dbUrl } = getSyncConfig();
  const pool = new Pool({ connectionString: dbUrl });

  try {
    const results = await runQaChecks(pool);

    let failed = 0;
    console.log("QA checks");
    console.log("---------");
    for (const result of results) {
      const status = result.passed ? "PASS" : "FAIL";
      if (!result.passed) {
        failed += 1;
      }
      console.log(`[${status}] ${result.name} -> ${result.details}`);
    }

    console.log("---------");
    console.log(`Total checks: ${results.length}`);
    console.log(`Failed checks: ${failed}`);

    if (failed > 0) {
      process.exitCode = 1;
    }
  } finally {
    await pool.end();
  }
}

run().catch((err: any) => {
  console.error(err.response?.data || err.message);
  process.exitCode = 1;
});
