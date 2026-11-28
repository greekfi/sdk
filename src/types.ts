export type Address = `0x${string}`;

/** "underlying": what options are written on. "stable": the quote asset. "other": mintable but not listed in the structured UIs. */
export type TokenKind = "underlying" | "stable" | "other";

export interface Token {
  symbol: string;
  name: string;
  decimals: number;
  kind: TokenKind;
  address: Address;
  /** Coinbase tokenized stock (Base). */
  cbStock?: true;
  /** US equity ticker for other tokenized stocks, priced from the equity market (e.g. "AAPL"). */
  ticker?: string;
  iconUrl?: string;
}

export interface Deployment {
  release: string;
  factory: Address;
  optionTemplate: Address;
  receiptTemplate: Address;
  optionUtils: Address;
  factoryDeployer: Address;
  /** First block with the Factory; where OptionCreated scans start. */
  deploymentBlock: number;
}

export interface Chain {
  id: number;
  /** Filename-safe identifier. */
  key: string;
  name: string;
  nativeCurrency: { name: string; symbol: string; decimals: number };
  explorer: string;
  rpc: {
    /** Alchemy network name, e.g. "base-mainnet". Omitted where the chain isn't on the Alchemy app. */
    alchemy?: string;
    /** dRPC network name, e.g. "hemi" (https://lb.drpc.live/<drpc>/<key>). Tried after Alchemy. */
    drpc?: string;
    /** Public RPCs tried after the keyed providers. */
    fallback: string[];
  };
  deployment: Deployment;
  /** Symbol of the stablecoin markets on this chain are quoted and paid in. */
  quote: string;
  tokens: Token[];
}
