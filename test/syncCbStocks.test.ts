import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  copyFileSync,
  mkdtempSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

const api = "https://api.coinbase.com/v1/tokenized-stocks";
const ant = {
  contract_address: `0x${"ab".repeat(20)}`,
  symbol: "ANTc",
  name: "Anthropic",
  decimals: 8,
  icon_url: "https://example.com/ant.png",
};
const nvda = {
  contract_address: `0x${"cd".repeat(20)}`,
  symbol: "NVDAc",
  name: "NVIDIA",
  decimals: 8,
  icon_url: "https://example.com/nvda.png",
};
const expected =
  JSON.stringify(
    [ant, nvda].map((t) => ({
      address: t.contract_address,
      symbol: t.symbol,
      name: t.name,
      decimals: t.decimals,
      iconUrl: t.icon_url,
    })),
    null,
    2,
  ) + "\n";
const unchanged = "unchanged\n";

const stubFetch = `
import { appendFileSync } from "node:fs";
const pages = JSON.parse(process.env.GREEKFI_STOCK_PAGES);
globalThis.fetch = async url => {
  appendFileSync(process.env.GREEKFI_STOCK_REQUESTS, new URL(url).href + "\\n");
  const page = pages.shift();
  if (!page) throw new Error("Unexpected catalog request");
  if (page.reject) throw new Error("Simulated fetch failure");
  return Response.json(page.body ?? page, { status: page.status ?? 200 });
};
`;

function runSync(pages: object[], { check = false, initial = unchanged } = {}) {
  const root = mkdtempSync(join(tmpdir(), "greekfi-stock-sync-"));
  try {
    mkdirSync(join(root, "scripts"));
    mkdirSync(join(root, "src", "data"), { recursive: true });
    const script = join(root, "scripts", "syncCbStocks.mjs");
    const preload = join(root, "stubFetch.mjs");
    const catalog = join(root, "src", "data", "cbStocks.json");
    const requests = join(root, "requests.txt");
    copyFileSync(
      new URL("../scripts/syncCbStocks.mjs", import.meta.url),
      script,
    );
    writeFileSync(preload, stubFetch);
    writeFileSync(catalog, initial);
    writeFileSync(requests, "");
    const result = spawnSync(
      process.execPath,
      ["--import", preload, script, ...(check ? ["--check"] : [])],
      {
        encoding: "utf8",
        env: {
          ...process.env,
          GREEKFI_STOCK_PAGES: JSON.stringify(pages),
          GREEKFI_STOCK_REQUESTS: requests,
        },
      },
    );
    return {
      status: result.status,
      stderr: result.stderr,
      content: readFileSync(catalog, "utf8"),
      requests: readFileSync(requests, "utf8").trim().split("\n"),
    };
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

test("one complete page writes the catalog", () => {
  const result = runSync([{ tokens: [ant, nvda] }]);
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.content, expected);
  assert.deepEqual(result.requests, [api]);
});

test("two pages produce the same complete catalog as one page", () => {
  const single = runSync([{ tokens: [ant, nvda] }]);
  const paginated = runSync([
    { tokens: [ant], next_page_token: "cursor +/=" },
    { tokens: [nvda] },
  ]);
  assert.equal(paginated.status, 0, paginated.stderr);
  assert.equal(paginated.content, single.content);
  assert.equal(paginated.requests.length, 2);
  assert.equal(
    new URL(paginated.requests[1]).searchParams.get("page_token"),
    "cursor +/=",
  );
});

test("--check compares the complete catalog", () => {
  const pages = [
    { tokens: [ant], next_page_token: "next" },
    { tokens: [nvda] },
  ];
  const complete = runSync(pages, { check: true, initial: expected });
  assert.equal(complete.status, 0, complete.stderr);
  assert.equal(complete.content, expected);
  const firstPageOnly =
    JSON.stringify(
      [
        {
          address: ant.contract_address,
          symbol: ant.symbol,
          name: ant.name,
          decimals: ant.decimals,
          iconUrl: ant.icon_url,
        },
      ],
      null,
      2,
    ) + "\n";
  const incomplete = runSync(pages, { check: true, initial: firstPageOnly });
  assert.notEqual(incomplete.status, 0);
  assert.match(incomplete.stderr, /Catalog changed/);
  assert.equal(incomplete.content, firstPageOnly);
});

test("duplicate addresses across pages fail before writing", () => {
  const duplicate = {
    ...nvda,
    contract_address: ant.contract_address.toUpperCase().replace("0X", "0x"),
  };
  const result = runSync([
    { tokens: [ant], next_page_token: "next" },
    { tokens: [duplicate] },
  ]);
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /Duplicate token/);
  assert.equal(result.content, unchanged);
});

test("a repeated cursor fails before writing", () => {
  const result = runSync([
    { tokens: [ant], next_page_token: "again" },
    { tokens: [nvda], next_page_token: "again" },
  ]);
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /Repeated Coinbase cursor/);
  assert.equal(result.content, unchanged);
});

test("a malformed later page fails before writing", () => {
  const result = runSync([
    { tokens: [ant], next_page_token: "next" },
    { tokens: "invalid" },
  ]);
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /Invalid Coinbase page/);
  assert.equal(result.content, unchanged);
});

test("an invalid token on a later page fails before writing", () => {
  const result = runSync([
    { tokens: [ant], next_page_token: "next" },
    { tokens: [{ ...nvda, name: null }] },
  ]);
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /Invalid Coinbase token/);
  assert.equal(result.content, unchanged);
});

test("an interrupted later fetch fails before writing", () => {
  const result = runSync([
    { tokens: [ant], next_page_token: "next" },
    { reject: true },
  ]);
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /Simulated fetch failure/);
  assert.equal(result.content, unchanged);
});

test("a failed later response fails before writing", () => {
  const result = runSync([
    { tokens: [ant], next_page_token: "next" },
    { status: 503, body: { tokens: [nvda] } },
  ]);
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /Coinbase catalog: HTTP 503/);
  assert.equal(result.content, unchanged);
});
