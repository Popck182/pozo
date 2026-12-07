export const CONTRATO_ID = "CD423QHG7JWGOTVHHEKY6GVETKORAOLST4LT54FFH34XUXSAGXQDSOXY";

export const USDC_SAC = "CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA";

export const USDC_EMISOR = "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5";

export const RPC = "https://soroban-testnet.stellar.org";

export const HORIZON = "https://horizon-testnet.stellar.org";

export const EXPERT = "https://stellar.expert/explorer/testnet";

export const EXPERT_API = "https://api.stellar.expert/explorer/testnet";

export const FAUCET = "https://faucet.circle.com/";

export function hayContrato(): boolean {
  return CONTRATO_ID.startsWith("C");
}
