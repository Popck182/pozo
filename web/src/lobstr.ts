import {
  getPublicKey,
  isConnected,
  signTransaction,
} from "@lobstrco/signer-extension-api";

export async function hayExtension(): Promise<boolean> {
  return isConnected();
}

export async function conectar(): Promise<string> {
  return getPublicKey();
}

export async function firmar(xdr: string): Promise<string> {
  return signTransaction(xdr);
}
