import dotenv from "dotenv";
import axios from "axios";
import path from "path";

interface AbacusAccountResponse {
  results: Array<{
    accountType: string;
    [key: string]: any;
  }>;
  nextPage?: string;
}

const BASE_URL = "https://abacus-mock-production.up.railway.app";
dotenv.config({ path: path.resolve(__dirname, "../../.env") });
const token = Buffer.from(process.env.EMAIL as string).toString("base64");

async function discoverTypes() {
  const accountTypes = new Set<string>();
  let nextPage: string | undefined;

  console.log("Scanning Abacus for unique account types...");

  try {
    do {
      const res = await axios.get<AbacusAccountResponse>(`${BASE_URL}/v1/ledger-accounts`, {
        headers: { Authorization: `Bearer ${token}` },
        params: { max: 20, page: nextPage },
      });

      res.data.results.forEach((acc) => accountTypes.add(acc.accountType));
      nextPage = res.data.nextPage;
    } while (nextPage);

    console.log("Discovery complete.");
    console.log("Found account types:");
    console.log(Array.from(accountTypes).sort());
  } catch (err: any) {
    console.error("Error:", err.response?.data || err.message);
  }
}

discoverTypes();
