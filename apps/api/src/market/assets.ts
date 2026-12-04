/**
 * Assets the agents cover: Hedera ecosystem tokens that both data sources list.
 * IDs were checked against the live APIs on 2026-12-04 (see history.md).
 */
export const ASSETS = {
  HBAR: {
    coingeckoId: "hedera-hashgraph",
    saucerswapTokenId: "0.0.1456986",
    name: "Hedera (HBAR)",
  },
  SAUCE: { coingeckoId: "saucerswap", saucerswapTokenId: "0.0.731861", name: "SaucerSwap (SAUCE)" },
  PACK: { coingeckoId: "hashpack", saucerswapTokenId: "0.0.4794920", name: "HashPack (PACK)" },
  USDC: { coingeckoId: "usd-coin", saucerswapTokenId: "0.0.456858", name: "USD Coin (USDC)" },
} as const;

export type AssetSymbol = keyof typeof ASSETS;
export const ASSET_SYMBOLS = Object.keys(ASSETS) as AssetSymbol[];

export function parseAsset(value: string | null | undefined): AssetSymbol | undefined {
  const upper = (value ?? "").toUpperCase();
  return (ASSET_SYMBOLS as string[]).includes(upper) ? (upper as AssetSymbol) : undefined;
}
