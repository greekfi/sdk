import type { Chain } from "./types";

export function alchemyUrl(chain: Chain, apiKey: string): string {
  if (!chain.rpc.alchemy) throw new Error(`${chain.name} has no Alchemy network`);
  return `https://${chain.rpc.alchemy}.g.alchemy.com/v2/${apiKey}`;
}

export function drpcUrl(chain: Chain, apiKey: string): string {
  if (!chain.rpc.drpc) throw new Error(`${chain.name} has no dRPC network`);
  return `https://lb.drpc.live/${chain.rpc.drpc}/${apiKey}`;
}

/**
 * Keyed providers first, each only when the chain names it and its key is given (Alchemy, then dRPC), then the
 * chain's public fallbacks.
 */
export function rpcUrls(chain: Chain, alchemyKey?: string, drpcKey?: string): string[] {
  return [
    ...(alchemyKey && chain.rpc.alchemy ? [alchemyUrl(chain, alchemyKey)] : []),
    ...(drpcKey && chain.rpc.drpc ? [drpcUrl(chain, drpcKey)] : []),
    ...chain.rpc.fallback,
  ];
}
