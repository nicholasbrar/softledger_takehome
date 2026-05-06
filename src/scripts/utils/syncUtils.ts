import dotenv from "dotenv";
import axios from "axios";
import fs from "fs";
import path from "path";

type PaginatedResponse<T> = {
  results: T[];
  nextPage: string | null;
};

export function getSyncConfig() {
  dotenv.config({ path: path.resolve(__dirname, "../../.env") });

  const email = process.env.EMAIL;
  const dbUrl = process.env.DB_URL;
  if (!email) {
    throw new Error("EMAIL is missing from src/.env");
  }
  if (!dbUrl) {
    throw new Error("DB_URL is missing from src/.env");
  }

  return {
    baseUrl: "https://abacus-mock-production.up.railway.app",
    token: Buffer.from(email).toString("base64"),
    dbUrl,
  };
}

export async function fetchAllPages<T>(
  baseUrl: string,
  token: string,
  endpointPath: string
): Promise<T[]> {
  let nextPage: string | undefined;
  const allResults: T[] = [];

  do {
    const res = await axios.get<PaginatedResponse<T>>(`${baseUrl}${endpointPath}`, {
      headers: { Authorization: `Bearer ${token}` },
      params: { max: 20, page: nextPage },
    });
    allResults.push(...res.data.results);
    nextPage = res.data.nextPage ?? undefined;
  } while (nextPage);

  return allResults;
}

export function toIdMap(rows: Array<{ id: string; external_id: string }>): Map<string, number> {
  return new Map(rows.map((row) => [row.external_id, Number(row.id)]));
}

export function writeJsonOutput(filePath: string, value: unknown) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, JSON.stringify(value, null, 2), "utf8");
}
