// Refresh the Coinbase tokenized-stock catalog for Base from the issuer API.
import { writeFile, readFile } from "node:fs/promises";

const seen = new Set();
const cursors = new Set();
const catalog = [];
let pageToken;
do {
  const url = new URL("https://api.coinbase.com/v1/tokenized-stocks");
  if (pageToken) url.searchParams.set("page_token", pageToken);
  const response = await fetch(url, { signal: AbortSignal.timeout(15_000) });
  if (!response.ok)
    throw new Error(`Coinbase catalog: HTTP ${response.status}`);
  const page = await response.json();
  if (!page || !Array.isArray(page.tokens) || !page.tokens.length)
    throw new Error("Invalid Coinbase page");
  const nextPageToken = page.next_page_token;
  if (
    nextPageToken != null &&
    (typeof nextPageToken !== "string" || !nextPageToken)
  )
    throw new Error("Invalid Coinbase cursor");
  for (const t of page.tokens) {
    // Symbols are the ticker plus "c"; class shares keep their dot (BRK.Bc).
    if (
      !t ||
      !/^0x[0-9a-f]{40}$/i.test(t.contract_address) ||
      !Number.isInteger(t.decimals) ||
      t.decimals < 0 ||
      t.decimals > 36 ||
      typeof t.symbol !== "string" ||
      !/^[A-Za-z0-9]+(\.[A-Za-z0-9]+)?$/.test(t.symbol) ||
      typeof t.name !== "string" ||
      !t.name ||
      typeof t.icon_url !== "string" ||
      !t.icon_url
    )
      throw new Error("Invalid Coinbase token");
    const address = t.contract_address.toLowerCase();
    if (seen.has(address)) throw new Error(`Duplicate token ${address}`);
    seen.add(address);
    catalog.push({
      address,
      symbol: t.symbol,
      name: t.name,
      decimals: t.decimals,
      iconUrl: t.icon_url,
    });
  }
  if (nextPageToken && cursors.has(nextPageToken))
    throw new Error(`Repeated Coinbase cursor ${nextPageToken}`);
  if (nextPageToken) cursors.add(nextPageToken);
  pageToken = nextPageToken;
} while (pageToken);
catalog.sort((a, b) => a.symbol.localeCompare(b.symbol));
const content = JSON.stringify(catalog, null, 2) + "\n";
for (const path of ["src/data/cbStocks.json"]) {
  const url = new URL(`../${path}`, import.meta.url);
  if (process.argv.includes("--check")) {
    if ((await readFile(url, "utf8")) !== content)
      throw new Error(
        `Catalog changed: run node scripts/syncCbStocks.mjs (${path})`,
      );
  } else await writeFile(url, content);
}
console.log(
  `${catalog.length} Coinbase stocks verified against the issuer API.`,
);
