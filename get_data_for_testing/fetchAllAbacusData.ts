import dotenv from "dotenv";
import axios from "axios";
import fs from "fs";
import path from "path";

type PaginatedResponse<T> = {
  results: T[];
  nextPage: string | null;
};

type BaseEntity = {
  id: string;
};

const BASE_URL = "https://abacus-mock-production.up.railway.app";
const ROOT_DIR = __dirname;
const DATA_DIR = path.join(ROOT_DIR, "data");
const SRC_ENV_PATH = path.join(ROOT_DIR, "..", "src", ".env");

dotenv.config({ path: SRC_ENV_PATH });

const email = process.env.EMAIL;
if (!email) {
  throw new Error(`Missing EMAIL in env file: ${SRC_ENV_PATH}`);
}

const token = Buffer.from(email).toString("base64");

const client = axios.create({
  baseURL: BASE_URL,
  headers: {
    Authorization: `Bearer ${token}`,
  },
});

async function sleep(ms: number) {
  await new Promise((resolve) => setTimeout(resolve, ms));
}

async function getWithRateLimitRetry<T>(url: string, params?: Record<string, unknown>) {
  let attempt = 0;
  const maxAttempts = 6;

  while (true) {
    try {
      return await client.get<T>(url, { params });
    } catch (err: any) {
      const status = err.response?.status;
      if (status !== 429 || attempt >= maxAttempts - 1) {
        throw err;
      }

      const retryAfterHeader = err.response?.headers?.["retry-after"];
      const retryAfterSeconds = Number(retryAfterHeader);
      const waitMs = Number.isFinite(retryAfterSeconds)
        ? retryAfterSeconds * 1000
        : 1500 * (attempt + 1);

      console.log(`Rate limited on ${url}, waiting ${waitMs}ms then retrying...`);
      await sleep(waitMs);
      attempt += 1;
    }
  }
}

function ensureDir(dirPath: string) {
  fs.mkdirSync(dirPath, { recursive: true });
}

function writeJson(filePath: string, value: unknown) {
  fs.writeFileSync(filePath, JSON.stringify(value, null, 2), "utf8");
}

function pad(num: number): string {
  return String(num).padStart(3, "0");
}

async function fetchListAndDetails<T extends BaseEntity>(
  listPath: string,
  detailPathPrefix: string,
  outputFolderName: string
) {
  const resourceDir = path.join(DATA_DIR, outputFolderName);
  const pagesDir = path.join(resourceDir, "list-pages");
  const byIdDir = path.join(resourceDir, "by-id");

  ensureDir(resourceDir);
  ensureDir(pagesDir);
  ensureDir(byIdDir);

  let nextPage: string | undefined;
  let pageNumber = 1;
  const allResults: T[] = [];
  const pageSummaries: Array<{
    page: number;
    itemCount: number;
    nextPage: string | null;
  }> = [];

  do {
    const res = await getWithRateLimitRetry<PaginatedResponse<T>>(listPath, {
      max: 20,
      page: nextPage,
    });

    const currentPage = res.data;
    allResults.push(...currentPage.results);
    pageSummaries.push({
      page: pageNumber,
      itemCount: currentPage.results.length,
      nextPage: currentPage.nextPage,
    });

    writeJson(path.join(pagesDir, `page-${pad(pageNumber)}.json`), currentPage);

    nextPage = currentPage.nextPage ?? undefined;
    pageNumber += 1;
  } while (nextPage);

  writeJson(path.join(resourceDir, "all.json"), {
    count: allResults.length,
    results: allResults,
  });

  writeJson(path.join(resourceDir, "pagination-summary.json"), {
    listPath,
    pageCount: pageSummaries.length,
    totalItems: allResults.length,
    pages: pageSummaries,
  });

  for (const item of allResults) {
    const detail = await getWithRateLimitRetry<T>(`${detailPathPrefix}/${item.id}`);
    writeJson(path.join(byIdDir, `${item.id}.json`), detail.data);
  }

  console.log(
    `[${outputFolderName}] wrote ${allResults.length} records across ${pageSummaries.length} pages`
  );
}

async function fetchHealth() {
  ensureDir(DATA_DIR);
  const res = await getWithRateLimitRetry("/health");
  writeJson(path.join(DATA_DIR, "health.json"), res.data);
}

async function run() {
  ensureDir(DATA_DIR);

  await fetchHealth();
  await fetchListAndDetails("/v1/vendors", "/v1/vendors", "vendors");
  await fetchListAndDetails(
    "/v1/ledger-accounts",
    "/v1/ledger-accounts",
    "ledger-accounts"
  );
  await fetchListAndDetails("/v1/bills", "/v1/bills", "bills");
  await fetchListAndDetails(
    "/v1/bill-payments",
    "/v1/bill-payments",
    "bill-payments"
  );

  console.log(`Done. Data written to: ${DATA_DIR}`);
}

run().catch((err: any) => {
  console.error(err.response?.data || err.message);
  process.exitCode = 1;
});
