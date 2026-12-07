const ESTADOS = ["Abierto", "Fondeado", "Cerrado", "Devuelto"];
const TIPOS = ["Entro", "Pago", "Devolvio"];

export function textoUsdc(monto: bigint, decimales: number): string {
  const signo = monto < 0n ? "-" : "";
  const absoluto = monto < 0n ? -monto : monto;
  const base = 10n ** BigInt(decimales);
  const entero = absoluto / base;
  const frac = (absoluto % base).toString().padStart(decimales, "0").replace(/0+$/, "");
  return frac ? `${signo}${entero}.${frac}` : `${signo}${entero}`;
}

export function aUnidades(texto: string, decimales: number): bigint {
  const limpio = texto.trim();
  if (!/^\d+(\.\d+)?$/.test(limpio)) {
    throw new Error("Escribe el monto como 1 o 1.5.");
  }
  const [entero, frac = ""] = limpio.split(".");
  if (frac.length > decimales) {
    throw new Error(`USDC usa ${decimales} decimales.`);
  }
  const escala = 10n ** BigInt(decimales);
  return BigInt(entero) * escala + BigInt(frac.padEnd(decimales, "0") || "0");
}

export function corto(direccion: string): string {
  if (direccion.length < 10) return direccion;
  return `${direccion.slice(0, 4)}…${direccion.slice(-4)}`;
}

export function cuando(segundos: number): string {
  return new Date(segundos * 1000).toLocaleString();
}

export function nombre(valor: unknown, tabla: string[]): string {
  if (typeof valor === "number") return tabla[valor] ?? String(valor);
  if (typeof valor === "string") return valor;
  if (valor && typeof valor === "object" && "tag" in valor) {
    return String((valor as { tag: unknown }).tag);
  }
  return String(valor ?? "");
}

export function estado(valor: unknown): string {
  return nombre(valor, ESTADOS);
}

export function tipo(valor: unknown): string {
  return nombre(valor, TIPOS);
}

const ERRORES: Record<string, string> = {
  "#1": "El pozo ya está abierto.",
  "#2": "El pozo todavía no existe.",
  "#3": "El monto no sirve.",
  "#4": "El plazo ya pasó.",
  "#5": "Esa wallet no es parte del pozo.",
  "#6": "Quien abre el pozo no puede entrar otra vez.",
  "#7": "Falta la otra persona.",
  "#8": "El ganador tiene que ser una de las dos personas.",
  "#9": "El pozo no está en ese paso.",
  "#10": "El plazo todavía no se vence.",
  "#11": "Esa wallet ya votó.",
  "#13": "Falta la trustline de USDC en la cuenta que recibe.",
};

export function explicar(error: unknown): string {
  const texto = error instanceof Error ? error.message : String(error);
  for (const [codigo, frase] of Object.entries(ERRORES)) {
    if (texto.includes(codigo)) return frase;
  }
  return texto;
}
