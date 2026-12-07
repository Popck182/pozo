import {
  Address,
  Asset,
  BASE_FEE,
  Contract,
  Horizon,
  Networks,
  Operation,
  TransactionBuilder,
  nativeToScVal,
  rpc,
  scValToNative,
  xdr,
} from "@stellar/stellar-sdk";
import {
  CONTRATO_ID,
  EXPERT,
  EXPERT_API,
  FAUCET,
  HORIZON,
  RPC,
  USDC_EMISOR,
  USDC_SAC,
  hayContrato,
} from "./contrato";
import { firmar } from "./lobstr";
import { estado, tipo } from "./texto";

const servidor = new rpc.Server(RPC);
const horizon = new Horizon.Server(HORIZON);

const LECTURA = USDC_EMISOR;

export type Pozo = {
  token: string;
  monto: bigint;
  plazo: number;
  creador: string;
  rival: string | null;
  votoCreador: string | null;
  votoRival: string | null;
  estado: string;
};

export type Movimiento = {
  tipo: string;
  quien: string;
  monto: bigint;
  cuando: number;
  hash: string | null;
};

export function enlaceFriendbot(cuenta: string): string {
  return `https://friendbot.stellar.org?addr=${encodeURIComponent(cuenta)}`;
}

export function enlaceFaucet(): string {
  return FAUCET;
}

export function enlaceExpertContrato(): string {
  return `${EXPERT}/contract/${CONTRATO_ID}`;
}

export function enlaceExpertTx(hash: string): string {
  return `${EXPERT}/tx/${hash}`;
}

export async function leerDecimales(): Promise<number> {
  const valor = await simular(USDC_SAC, "decimals");
  return Number(scValToNative(valor));
}

export async function leerSaldo(direccion: string): Promise<bigint> {
  const valor = await simular(USDC_SAC, "balance", new Address(direccion).toScVal());
  return BigInt(scValToNative(valor));
}

export async function leerPozo(): Promise<Pozo | null> {
  exigirContrato();
  const valor = await simular(CONTRATO_ID, "pozo");
  const nativo = scValToNative(valor);
  if (nativo == null) return null;
  const datos = nativo as {
    token: string;
    monto: bigint | string;
    plazo: bigint | number;
    creador: string;
    rival: string | null;
    voto_creador: string | null;
    voto_rival: string | null;
    estado: unknown;
  };
  return {
    token: String(datos.token),
    monto: BigInt(datos.monto),
    plazo: Number(datos.plazo),
    creador: String(datos.creador),
    rival: datos.rival ? String(datos.rival) : null,
    votoCreador: datos.voto_creador ? String(datos.voto_creador) : null,
    votoRival: datos.voto_rival ? String(datos.voto_rival) : null,
    estado: estado(datos.estado),
  };
}

export async function leerMovimientos(): Promise<Movimiento[]> {
  exigirContrato();
  const [valor, txs] = await Promise.all([
    simular(CONTRATO_ID, "movimientos"),
    leerTransacciones(),
  ]);
  const lista = scValToNative(valor) as Array<{
    tipo: unknown;
    quien: string;
    monto: bigint | string;
    cuando: bigint | number;
  }>;
  const usados = new Set<string>();
  return lista.map((item) => {
    const nombre = tipo(item.tipo);
    const cuando = Number(item.cuando);
    const tx = txs.find((candidata) => {
      if (usados.has(candidata.hash) || candidata.ts !== cuando) return false;
      return funciones(nombre).includes(candidata.funcion);
    });
    if (tx) usados.add(tx.hash);
    return {
      tipo: nombre,
      quien: String(item.quien),
      monto: BigInt(item.monto),
      cuando,
      hash: tx?.hash ?? null,
    };
  });
}

export async function abrir(cuenta: string, monto: bigint, plazo: number): Promise<void> {
  exigirContrato();
  await autorizar(cuenta, monto);
  await enviar(
    CONTRATO_ID,
    cuenta,
    "abrir",
    new Address(cuenta).toScVal(),
    nativeToScVal(monto, { type: "i128" }),
    nativeToScVal(BigInt(plazo), { type: "u64" }),
  );
}

export async function entrar(cuenta: string, monto: bigint): Promise<void> {
  exigirContrato();
  await autorizar(cuenta, monto);
  await enviar(CONTRATO_ID, cuenta, "entrar", new Address(cuenta).toScVal());
}

export async function votar(cuenta: string, ganador: string): Promise<void> {
  exigirContrato();
  await enviar(
    CONTRATO_ID,
    cuenta,
    "votar",
    new Address(cuenta).toScVal(),
    new Address(ganador).toScVal(),
  );
}

export async function reclamar(cuenta: string): Promise<void> {
  exigirContrato();
  await enviar(CONTRATO_ID, cuenta, "reclamar", new Address(cuenta).toScVal());
}

export async function cancelar(cuenta: string): Promise<void> {
  exigirContrato();
  await enviar(CONTRATO_ID, cuenta, "cancelar", new Address(cuenta).toScVal());
}

export async function crearTrustline(cuenta: string): Promise<void> {
  const origen = await horizon.loadAccount(cuenta);
  const tx = new TransactionBuilder(origen, {
    fee: BASE_FEE,
    networkPassphrase: Networks.TESTNET,
  })
    .addOperation(Operation.changeTrust({ asset: new Asset("USDC", USDC_EMISOR) }))
    .setTimeout(90)
    .build();
  const firmada = TransactionBuilder.fromXDR(await firmar(tx.toXDR()), Networks.TESTNET);
  const envio = await horizon.submitTransaction(firmada);
  if (!envio.successful) {
    throw new Error("La trustline de USDC no se creó.");
  }
}

async function autorizar(cuenta: string, monto: bigint) {
  const ledger = await servidor.getLatestLedger();
  const vence = ledger.sequence + 500_000;
  await enviar(
    USDC_SAC,
    cuenta,
    "approve",
    new Address(cuenta).toScVal(),
    new Address(CONTRATO_ID).toScVal(),
    nativeToScVal(monto, { type: "i128" }),
    xdr.ScVal.scvU32(vence),
  );
}

function funciones(nombre: string): string[] {
  if (nombre === "Entro") return ["abrir", "entrar"];
  if (nombre === "Pago") return ["votar"];
  return ["reclamar", "cancelar"];
}

type TxExpert = { hash: string; ts: number; funcion: string };

async function leerTransacciones(): Promise<TxExpert[]> {
  let respuesta: Response;
  try {
    respuesta = await fetch(`${EXPERT_API}/tx?account=${CONTRATO_ID}&limit=20&order=asc`);
  } catch {
    return [];
  }
  if (!respuesta.ok) return [];
  const datos = (await respuesta.json()) as {
    _embedded?: { records?: Array<{ hash?: string; ts?: number; body?: string }> };
  };
  return (datos._embedded?.records ?? []).flatMap((registro) => {
    if (!registro.hash || registro.ts == null || !registro.body) return [];
    return [{ hash: registro.hash, ts: registro.ts, funcion: nombreFuncion(registro.body) }];
  });
}

function nombreFuncion(body: string): string {
  try {
    const tx = TransactionBuilder.fromXDR(body, Networks.TESTNET);
    const op = tx.operations[0];
    if (!op || op.type !== "invokeHostFunction") return "otra";
    const func = op.func;
    if (func.type !== "hostFunctionTypeInvokeContract") {
      return "despliegue";
    }
    return func.invokeContract.functionName.toString();
  } catch {
    return "otra";
  }
}

function exigirContrato() {
  if (!hayContrato()) {
    throw new Error("El contrato todavía no está desplegado en Testnet.");
  }
}

async function simular(contrato: string, metodo: string, ...argumentos: xdr.ScVal[]) {
  const origen = await cargarCuenta(LECTURA);
  const transaccion = new TransactionBuilder(origen, {
    fee: BASE_FEE,
    networkPassphrase: Networks.TESTNET,
  })
    .addOperation(new Contract(contrato).call(metodo, ...argumentos))
    .setTimeout(30)
    .build();
  const simulacion = await servidor.simulateTransaction(transaccion);
  if (rpc.Api.isSimulationError(simulacion) || !simulacion.result?.retval) {
    throw new Error(rpc.Api.isSimulationError(simulacion) ? simulacion.error : "No se pudo leer el contrato.");
  }
  return simulacion.result.retval;
}

async function enviar(contrato: string, cuenta: string, metodo: string, ...argumentos: xdr.ScVal[]) {
  const origen = await cargarCuenta(cuenta);
  const borrador = new TransactionBuilder(origen, {
    fee: BASE_FEE,
    networkPassphrase: Networks.TESTNET,
  })
    .addOperation(new Contract(contrato).call(metodo, ...argumentos))
    .setTimeout(180)
    .build();
  const simulacion = await servidor.simulateTransaction(borrador);
  if (rpc.Api.isSimulationError(simulacion)) {
    throw new Error(simulacion.error);
  }
  const lista = rpc.assembleTransaction(borrador, simulacion).build();
  const firmada = TransactionBuilder.fromXDR(await firmar(lista.toXDR()), Networks.TESTNET);
  const envio = await servidor.sendTransaction(firmada);
  if (envio.status === "ERROR") {
    throw new Error("La red rechazó la transacción.");
  }
  await esperar(envio.hash);
}

async function esperar(hash: string) {
  for (let intento = 0; intento < 30; intento += 1) {
    const transaccion = await servidor.getTransaction(hash);
    if (transaccion.status === rpc.Api.GetTransactionStatus.SUCCESS) return;
    if (transaccion.status === rpc.Api.GetTransactionStatus.FAILED) {
      throw new Error("La transacción falló en la red.");
    }
    await new Promise((resolver) => setTimeout(resolver, 1000));
  }
  throw new Error("La red tardó demasiado.");
}

async function cargarCuenta(cuenta: string) {
  try {
    return await servidor.getAccount(cuenta);
  } catch {
    throw new Error("Esta cuenta no tiene Testnet. Pide XLM de prueba con Friendbot.");
  }
}
