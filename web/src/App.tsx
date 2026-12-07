import { useCallback, useEffect, useState } from "react";
import { CONTRATO_ID, hayContrato, USDC_SAC } from "./contrato";
import { conectar, hayExtension } from "./lobstr";
import {
  abrir,
  cancelar,
  crearTrustline,
  enlaceExpertContrato,
  enlaceExpertTx,
  enlaceFaucet,
  enlaceFriendbot,
  entrar,
  leerDecimales,
  leerMovimientos,
  leerPozo,
  leerSaldo,
  reclamar,
  votar,
  type Movimiento,
  type Pozo,
} from "./red";
import { aUnidades, corto, cuando, explicar, textoUsdc } from "./texto";

type Vista = "pozo" | "claro";

export function App() {
  const [vista, setVista] = useState<Vista>("pozo");
  const [cuenta, setCuenta] = useState("");
  const [aviso, setAviso] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [decimales, setDecimales] = useState(7);
  const [pozo, setPozo] = useState<Pozo | null>(null);
  const [movimientos, setMovimientos] = useState<Movimiento[]>([]);
  const [saldo, setSaldo] = useState<bigint | null>(null);
  const [mio, setMio] = useState<bigint | null>(null);
  const [monto, setMonto] = useState("1");
  const [horas, setHoras] = useState("24");
  const [listo, setListo] = useState(false);

  const cargar = useCallback(async (publica: string) => {
    if (!hayContrato()) return;
    const [datos, lista, caja, dec] = await Promise.all([
      leerPozo(),
      leerMovimientos(),
      leerSaldo(CONTRATO_ID),
      leerDecimales(),
    ]);
    setPozo(datos);
    setMovimientos(lista);
    setSaldo(caja);
    setDecimales(dec);
    if (publica) setMio(await leerSaldo(publica));
    setListo(true);
  }, []);

  useEffect(() => {
    if (!hayContrato()) return;
    cargar("").catch((error: unknown) => setAviso(explicar(error)));
  }, [cargar]);

  async function alConectar() {
    setAviso("");
    setOcupado(true);
    try {
      if (!(await hayExtension())) {
        setAviso("Instala la extensión LOBSTR y ábrela en Testnet.");
        return;
      }
      const publica = await conectar();
      setCuenta(publica);
      await cargar(publica);
    } catch (error) {
      setAviso(explicar(error));
    } finally {
      setOcupado(false);
    }
  }

  async function hacer(accion: () => Promise<void>) {
    if (!cuenta) {
      setAviso("Conecta LOBSTR antes de firmar.");
      return;
    }
    setAviso("");
    setOcupado(true);
    try {
      await accion();
      await cargar(cuenta);
    } catch (error) {
      setAviso(explicar(error));
    } finally {
      setOcupado(false);
    }
  }

  function alAbrir() {
    let unidades: bigint;
    try {
      unidades = aUnidades(monto, decimales);
    } catch (error) {
      setAviso(explicar(error));
      return;
    }
    const espera = Number(horas);
    if (!Number.isInteger(espera) || espera < 1 || espera > 720) {
      setAviso("El plazo va de 1 a 720 horas.");
      return;
    }
    const plazo = Math.floor(Date.now() / 1000) + espera * 3600;
    void hacer(() => abrir(cuenta, unidades, plazo));
  }

  return (
    <main>
      <p className="red">Testnet · USDC</p>
      <h1>Pozo</h1>
      <p>
        Dos personas dejan la misma cantidad. El contrato la guarda. La suelta solo si las dos
        firman al mismo ganador, o la devuelve si se vence el plazo.
      </p>
      <p className="cuenta">
        {cuenta ? `Wallet ${corto(cuenta)}` : "Todavía no hay una wallet conectada."}
        {mio != null ? ` · ${textoUsdc(mio, decimales)} USDC` : ""}
      </p>
      <div className="fila">
        <button type="button" disabled={ocupado} onClick={() => void alConectar()}>
          Conectar LOBSTR
        </button>
        {cuenta ? (
          <a href={enlaceFriendbot(cuenta)}>Pedir XLM de prueba</a>
        ) : null}
        <a href={enlaceFaucet()}>Pedir USDC de prueba</a>
        {cuenta ? (
          <button
            type="button"
            className="secundario"
            disabled={ocupado}
            onClick={() => void hacer(() => crearTrustline(cuenta))}
          >
            Crear trustline USDC
          </button>
        ) : null}
      </div>
      {aviso ? <p className="aviso">{aviso}</p> : null}
      <nav>
        <button type="button" onClick={() => setVista("pozo")}>
          El pozo
        </button>
        <button type="button" onClick={() => setVista("claro")}>
          Transparencia
        </button>
      </nav>
      {!hayContrato() ? (
        <p>El contrato todavía no está desplegado en Testnet.</p>
      ) : !listo ? (
        aviso ? null : <p>Leyendo el contrato…</p>
      ) : vista === "claro" ? (
        <Transparencia decimales={decimales} saldo={saldo} movimientos={movimientos} />
      ) : (
        <section className="panel">
          <Acciones
            cuenta={cuenta}
            pozo={pozo}
            decimales={decimales}
            monto={monto}
            horas={horas}
            ocupado={ocupado}
            alMonto={setMonto}
            alHoras={setHoras}
            alAbrir={alAbrir}
            alEntrar={() => pozo && void hacer(() => entrar(cuenta, pozo.monto))}
            alVotar={(ganador) => void hacer(() => votar(cuenta, ganador))}
            alReclamar={() => void hacer(() => reclamar(cuenta))}
            alCancelar={() => void hacer(() => cancelar(cuenta))}
          />
        </section>
      )}
    </main>
  );
}

function Transparencia({
  decimales,
  saldo,
  movimientos,
}: {
  decimales: number;
  saldo: bigint | null;
  movimientos: Movimiento[];
}) {
  return (
    <section>
      <p className="etiqueta">Saldo del contrato</p>
      <p className="saldo">{saldo == null ? "…" : `${textoUsdc(saldo, decimales)} USDC`}</p>
      <p>
        <a href={enlaceExpertContrato()}>Ver el contrato en Stellar Expert</a>
      </p>
      {movimientos.length === 0 ? (
        <p>Todavía no hay movimientos.</p>
      ) : (
        <ul className="lista">
          {movimientos.map((movimiento) => (
            <li key={`${movimiento.tipo}-${movimiento.cuando}-${movimiento.quien}`}>
              <p className="etiqueta">{etiqueta(movimiento.tipo)}</p>
              <p>
                {textoUsdc(movimiento.monto, decimales)} USDC · {corto(movimiento.quien)} ·{" "}
                {cuando(movimiento.cuando)}
              </p>
              {movimiento.hash ? (
                <a href={enlaceExpertTx(movimiento.hash)}>Ver el movimiento en Stellar Expert</a>
              ) : (
                <a href={enlaceExpertContrato()}>El movimiento todavía se indexa en Stellar Expert</a>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function etiqueta(tipoMovimiento: string): string {
  if (tipoMovimiento === "Entro") return "Entró";
  if (tipoMovimiento === "Pago") return "Se pagó";
  return "Se devolvió";
}

function Acciones({
  cuenta,
  pozo,
  decimales,
  monto,
  horas,
  ocupado,
  alMonto,
  alHoras,
  alAbrir,
  alEntrar,
  alVotar,
  alReclamar,
  alCancelar,
}: {
  cuenta: string;
  pozo: Pozo | null;
  decimales: number;
  monto: string;
  horas: string;
  ocupado: boolean;
  alMonto: (valor: string) => void;
  alHoras: (valor: string) => void;
  alAbrir: () => void;
  alEntrar: () => void;
  alVotar: (ganador: string) => void;
  alReclamar: () => void;
  alCancelar: () => void;
}) {
  if (!pozo) {
    return (
      <>
        <h2>Abrir</h2>
        <p>Firmas dos veces: primero el approve del USDC, después el contrato lo jala.</p>
        <div className="fila">
          <label>
            USDC <input value={monto} onChange={(evento) => alMonto(evento.target.value)} />
          </label>
          <label>
            Horas{" "}
            <input value={horas} onChange={(evento) => alHoras(evento.target.value)} />
          </label>
          <button type="button" disabled={ocupado} onClick={alAbrir}>
            Abrir el pozo
          </button>
        </div>
      </>
    );
  }

  const texto = textoUsdc(pozo.monto, decimales);
  const vencio = Date.now() / 1000 >= pozo.plazo;
  const soyCreador = cuenta === pozo.creador;
  const soyRival = cuenta !== "" && cuenta === pozo.rival;
  const miVoto = soyCreador ? pozo.votoCreador : soyRival ? pozo.votoRival : null;

  return (
    <>
      <h2>{pozo.estado}</h2>
      <p className="meta">
        {texto} USDC cada uno · plazo {cuando(pozo.plazo)}
        {pozo.token === USDC_SAC ? "" : " · el token de este pozo no es USDC de Testnet"}
      </p>
      <p className="meta">
        Abrió {corto(pozo.creador)}
        {pozo.rival ? ` · entró ${corto(pozo.rival)}` : " · falta la otra persona"}
      </p>
      {pozo.estado === "Abierto" && soyCreador ? (
        <button type="button" className="secundario" disabled={ocupado} onClick={alCancelar}>
          Cancelar y recuperar
        </button>
      ) : null}
      {pozo.estado === "Abierto" && cuenta && !soyCreador ? (
        <button type="button" disabled={ocupado} onClick={alEntrar}>
          Entrar con {texto} USDC
        </button>
      ) : null}
      {pozo.estado === "Fondeado" && pozo.rival && (soyCreador || soyRival) && !miVoto ? (
        <div className="fila">
          <button type="button" disabled={ocupado} onClick={() => alVotar(pozo.creador)}>
            Gana {corto(pozo.creador)}
          </button>
          <button type="button" disabled={ocupado} onClick={() => alVotar(pozo.rival ?? "")}>
            Gana {corto(pozo.rival)}
          </button>
        </div>
      ) : null}
      {pozo.estado === "Fondeado" && miVoto ? (
        <p>Ya votaste por {corto(miVoto)}. Falta que el otro voto diga lo mismo.</p>
      ) : null}
      {pozo.estado === "Fondeado" && pozo.votoCreador && pozo.votoRival && pozo.votoCreador !== pozo.votoRival ? (
        <p>Los votos no coinciden. Al vencer el plazo cada quien recupera lo suyo.</p>
      ) : null}
      {(pozo.estado === "Abierto" || pozo.estado === "Fondeado") && vencio && (soyCreador || soyRival) ? (
        <button type="button" disabled={ocupado} onClick={alReclamar}>
          Reclamar la devolución
        </button>
      ) : null}
      {pozo.estado === "Cerrado" ? <p>El ganador ya cobró el pozo.</p> : null}
      {pozo.estado === "Devuelto" ? <p>Cada quien recuperó lo que había dejado.</p> : null}
    </>
  );
}
