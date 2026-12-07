#![no_std]

use soroban_sdk::{
    contract, contracterror, contractevent, contractimpl, contracttype, token, Address, Env, Vec,
};

/// Abierto: solo quien creó el pozo dejó USDC.
/// Fondeado: las dos personas ya dejaron la misma cantidad.
/// Cerrado: los dos votos coincidieron y el ganador cobró.
/// Devuelto: cada quien recuperó lo suyo.
#[contracttype]
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
#[repr(u32)]
pub enum Estado {
    Abierto = 0,
    Fondeado = 1,
    Cerrado = 2,
    Devuelto = 3,
}

#[contracttype]
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
#[repr(u32)]
pub enum TipoMovimiento {
    Entro = 0,
    Pago = 1,
    Devolvio = 2,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Pozo {
    pub token: Address,
    pub monto: i128,
    pub plazo: u64,
    pub creador: Address,
    pub rival: Option<Address>,
    pub voto_creador: Option<Address>,
    pub voto_rival: Option<Address>,
    pub estado: Estado,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Movimiento {
    pub tipo: TipoMovimiento,
    pub quien: Address,
    pub monto: i128,
    pub cuando: u64,
}

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq, PartialOrd, Ord)]
#[repr(u32)]
pub enum Error {
    YaAbierto = 1,
    NoIniciado = 2,
    MontoInvalido = 3,
    PlazoInvalido = 4,
    NoEsParte = 5,
    MismoJugador = 6,
    FaltaRival = 7,
    GanadorInvalido = 8,
    EstadoIncorrecto = 9,
    PlazoNoVencido = 10,
    YaVoto = 11,
}

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Movio {
    #[topic]
    pub tipo: u32,
    pub quien: Address,
    pub monto: i128,
}

#[contracttype]
enum Clave {
    Token,
    Pozo,
    Movimientos,
}

const UMBRAL_TTL: u32 = 100_000;
const EXTENDER_TTL: u32 = 518_400;

#[contract]
pub struct Contrato;

#[contractimpl]
impl Contrato {
    pub fn __constructor(env: Env, token: Address) {
        env.storage().instance().set(&Clave::Token, &token);
        env.storage().instance().extend_ttl(UMBRAL_TTL, EXTENDER_TTL);
    }

    pub fn token(env: Env) -> Address {
        token_de(&env)
    }

    pub fn pozo(env: Env) -> Option<Pozo> {
        env.storage().instance().get(&Clave::Pozo)
    }

    pub fn movimientos(env: Env) -> Vec<Movimiento> {
        env.storage()
            .instance()
            .get(&Clave::Movimientos)
            .unwrap_or(Vec::new(&env))
    }

    /// Quien abre autoriza antes el `approve`. El contrato jala `monto` con
    /// `transfer_from` y lo guarda hasta que entre la otra persona.
    pub fn abrir(env: Env, creador: Address, monto: i128, plazo: u64) -> Result<(), Error> {
        creador.require_auth();
        if env.storage().instance().has(&Clave::Pozo) {
            return Err(Error::YaAbierto);
        }
        if monto <= 0 {
            return Err(Error::MontoInvalido);
        }
        if plazo <= env.ledger().timestamp() {
            return Err(Error::PlazoInvalido);
        }
        let token = token_de(&env);
        anotar(&env, TipoMovimiento::Entro, creador.clone(), monto);
        guardar(
            &env,
            &Pozo {
                token,
                monto,
                plazo,
                creador: creador.clone(),
                rival: None,
                voto_creador: None,
                voto_rival: None,
                estado: Estado::Abierto,
            },
        );
        cobrar(&env, &creador, monto);
        Ok(())
    }

    /// La segunda persona autoriza el mismo monto. El contrato lo jala y el
    /// pozo queda fondeado.
    pub fn entrar(env: Env, quien: Address) -> Result<(), Error> {
        quien.require_auth();
        let mut pozo = cargar(&env)?;
        if pozo.estado != Estado::Abierto {
            return Err(Error::EstadoIncorrecto);
        }
        if quien == pozo.creador {
            return Err(Error::MismoJugador);
        }
        let monto = pozo.monto;
        pozo.rival = Some(quien.clone());
        pozo.estado = Estado::Fondeado;
        anotar(&env, TipoMovimiento::Entro, quien.clone(), monto);
        guardar(&env, &pozo);
        cobrar(&env, &quien, monto);
        Ok(())
    }

    /// Cada parte vota una sola vez, y el ganador tiene que ser una de las dos.
    /// Si los votos coinciden, el contrato paga el pozo completo.
    pub fn votar(env: Env, quien: Address, ganador: Address) -> Result<(), Error> {
        quien.require_auth();
        let mut pozo = cargar(&env)?;
        if pozo.estado != Estado::Fondeado {
            return Err(Error::EstadoIncorrecto);
        }
        let rival = pozo.rival.clone().ok_or(Error::FaltaRival)?;
        let es_creador = if quien == pozo.creador {
            true
        } else if quien == rival {
            false
        } else {
            return Err(Error::NoEsParte);
        };
        if ganador != pozo.creador && ganador != rival {
            return Err(Error::GanadorInvalido);
        }
        if es_creador {
            if pozo.voto_creador.is_some() {
                return Err(Error::YaVoto);
            }
            pozo.voto_creador = Some(ganador.clone());
        } else if pozo.voto_rival.is_some() {
            return Err(Error::YaVoto);
        } else {
            pozo.voto_rival = Some(ganador.clone());
        }

        let acuerdo = match (&pozo.voto_creador, &pozo.voto_rival) {
            (Some(uno), Some(otro)) if uno == otro => Some(uno.clone()),
            _ => None,
        };

        if let Some(destino) = acuerdo {
            let total = pozo.monto.checked_mul(2).ok_or(Error::MontoInvalido)?;
            let token = pozo.token.clone();
            pozo.estado = Estado::Cerrado;
            anotar(&env, TipoMovimiento::Pago, destino.clone(), total);
            guardar(&env, &pozo);
            pagar(&env, &token, &destino, total);
        } else {
            guardar(&env, &pozo);
        }
        Ok(())
    }

    /// Pasado el plazo, una de las dos partes recupera lo depositado.
    /// Si las dos habían entrado, cada quien recibe su parte.
    pub fn reclamar(env: Env, quien: Address) -> Result<(), Error> {
        quien.require_auth();
        let pozo = cargar(&env)?;
        if pozo.estado != Estado::Abierto && pozo.estado != Estado::Fondeado {
            return Err(Error::EstadoIncorrecto);
        }
        if !es_parte(&pozo, &quien) {
            return Err(Error::NoEsParte);
        }
        if env.ledger().timestamp() < pozo.plazo {
            return Err(Error::PlazoNoVencido);
        }
        devolver(&env, pozo);
        Ok(())
    }

    /// Si la otra persona no entró, quien abrió el pozo puede llevarse su USDC
    /// sin esperar el plazo.
    pub fn cancelar(env: Env, quien: Address) -> Result<(), Error> {
        quien.require_auth();
        let pozo = cargar(&env)?;
        if pozo.estado != Estado::Abierto {
            return Err(Error::EstadoIncorrecto);
        }
        if quien != pozo.creador {
            return Err(Error::NoEsParte);
        }
        devolver(&env, pozo);
        Ok(())
    }
}

fn token_de(env: &Env) -> Address {
    env.storage()
        .instance()
        .get(&Clave::Token)
        .unwrap_or_else(|| panic!("token"))
}

fn cargar(env: &Env) -> Result<Pozo, Error> {
    env.storage()
        .instance()
        .get(&Clave::Pozo)
        .ok_or(Error::NoIniciado)
}

fn es_parte(pozo: &Pozo, quien: &Address) -> bool {
    if quien == &pozo.creador {
        return true;
    }
    match &pozo.rival {
        Some(rival) => quien == rival,
        None => false,
    }
}

fn guardar(env: &Env, pozo: &Pozo) {
    env.storage().instance().set(&Clave::Pozo, pozo);
    env.storage().instance().extend_ttl(UMBRAL_TTL, EXTENDER_TTL);
}

fn anotar(env: &Env, tipo: TipoMovimiento, quien: Address, monto: i128) {
    Movio {
        tipo: tipo as u32,
        quien: quien.clone(),
        monto,
    }
    .publish(env);
    let mut lista: Vec<Movimiento> = env
        .storage()
        .instance()
        .get(&Clave::Movimientos)
        .unwrap_or(Vec::new(env));
    lista.push_back(Movimiento {
        tipo,
        quien,
        monto,
        cuando: env.ledger().timestamp(),
    });
    env.storage().instance().set(&Clave::Movimientos, &lista);
}

fn cobrar(env: &Env, de: &Address, monto: i128) {
    let token_id = token_de(env);
    token::TokenClient::new(env, &token_id).transfer_from(
        &env.current_contract_address(),
        de,
        &env.current_contract_address(),
        &monto,
    );
}

fn pagar(env: &Env, token_id: &Address, hacia: &Address, monto: i128) {
    if monto <= 0 {
        return;
    }
    token::TokenClient::new(env, token_id).transfer(&env.current_contract_address(), hacia, &monto);
}

fn devolver(env: &Env, mut pozo: Pozo) {
    let token = pozo.token.clone();
    let creador = pozo.creador.clone();
    let rival = pozo.rival.clone();
    let monto = pozo.monto;
    let ambos = pozo.estado == Estado::Fondeado;
    pozo.estado = Estado::Devuelto;
    anotar(env, TipoMovimiento::Devolvio, creador.clone(), monto);
    if ambos {
        if let Some(otro) = rival.clone() {
            anotar(env, TipoMovimiento::Devolvio, otro, monto);
        }
    }
    guardar(env, &pozo);
    pagar(env, &token, &creador, monto);
    if ambos {
        if let Some(otro) = rival {
            pagar(env, &token, &otro, monto);
        }
    }
}

mod test;
