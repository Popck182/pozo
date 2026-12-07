#![cfg(test)]

use super::*;
use soroban_sdk::{
    testutils::{Address as _, Ledger},
    token::{StellarAssetClient, TokenClient},
    Address, Env,
};

const AHORA: u64 = 1_000;
const PLAZO: u64 = 10_000;
const MONTO: i128 = 10_000_000;
const FONDO: i128 = 50_000_000;
const VENCE: u32 = 10_000;

struct Mesa<'a> {
    client: ContratoClient<'a>,
    id: Address,
    token: TokenClient<'a>,
    admin: StellarAssetClient<'a>,
    a: Address,
    b: Address,
    ajeno: Address,
}

fn mesa(env: &Env) -> Mesa<'_> {
    env.mock_all_auths();
    env.ledger().set_timestamp(AHORA);
    env.ledger().set_sequence_number(100);

    let emisor = Address::generate(env);
    let sac = env.register_stellar_asset_contract_v2(emisor);
    let token_id = sac.address();
    let token = TokenClient::new(env, &token_id);
    let admin = StellarAssetClient::new(env, &token_id);

    let a = Address::generate(env);
    let b = Address::generate(env);
    let ajeno = Address::generate(env);
    admin.mint(&a, &FONDO);
    admin.mint(&b, &FONDO);
    admin.mint(&ajeno, &FONDO);

    let id = env.register(Contrato, (token_id,));
    token.approve(&a, &id, &MONTO, &VENCE);
    token.approve(&b, &id, &MONTO, &VENCE);
    token.approve(&ajeno, &id, &(MONTO * 2), &VENCE);

    Mesa {
        client: ContratoClient::new(env, &id),
        id,
        token,
        admin,
        a,
        b,
        ajeno,
    }
}

fn entrar_los_dos(m: &Mesa) {
    m.client.abrir(&m.a, &MONTO, &PLAZO);
    m.client.entrar(&m.b);
}

#[test]
fn ajeno_no_saca_el_pozo() {
    let env = Env::default();
    let m = mesa(&env);
    entrar_los_dos(&m);

    assert_eq!(
        m.client.try_votar(&m.ajeno, &m.a),
        Err(Ok(Error::NoEsParte))
    );
    env.ledger().set_timestamp(PLAZO);
    assert_eq!(
        m.client.try_reclamar(&m.ajeno),
        Err(Ok(Error::NoEsParte))
    );
    assert_eq!(m.client.try_cancelar(&m.ajeno), Err(Ok(Error::EstadoIncorrecto)));

    assert_eq!(m.token.balance(&m.id), MONTO * 2);
    assert_eq!(m.token.balance(&m.a), FONDO - MONTO);
    assert_eq!(m.token.balance(&m.b), FONDO - MONTO);
    assert_eq!(m.token.balance(&m.ajeno), FONDO);
}

#[test]
fn acuerdo_paga_al_ganador() {
    let env = Env::default();
    let m = mesa(&env);
    entrar_los_dos(&m);

    m.client.votar(&m.a, &m.b);
    assert_eq!(m.token.balance(&m.id), MONTO * 2);
    assert_eq!(m.client.pozo().unwrap().estado, Estado::Fondeado);

    m.client.votar(&m.b, &m.b);

    assert_eq!(m.token.balance(&m.b), FONDO + MONTO);
    assert_eq!(m.token.balance(&m.a), FONDO - MONTO);
    assert_eq!(m.token.balance(&m.id), 0);
    assert_eq!(m.client.pozo().unwrap().estado, Estado::Cerrado);
    assert_eq!(m.client.movimientos().len(), 3);
}

#[test]
fn un_voto_no_elige_a_un_tercero() {
    let env = Env::default();
    let m = mesa(&env);
    entrar_los_dos(&m);

    assert_eq!(
        m.client.try_votar(&m.a, &m.ajeno),
        Err(Ok(Error::GanadorInvalido))
    );
    assert_eq!(m.token.balance(&m.id), MONTO * 2);
}

#[test]
fn sin_approve_no_entra() {
    let env = Env::default();
    let m = mesa(&env);
    m.client.abrir(&m.a, &MONTO, &PLAZO);

    let c = Address::generate(&env);
    m.admin.mint(&c, &FONDO);

    assert!(m.client.try_entrar(&c).is_err());
    assert_eq!(m.token.balance(&m.id), MONTO);
    assert_eq!(m.token.balance(&c), FONDO);
    assert!(m.client.pozo().unwrap().rival.is_none());
}

#[test]
fn sin_acuerdo_el_plazo_devuelve() {
    let env = Env::default();
    let m = mesa(&env);
    entrar_los_dos(&m);

    m.client.votar(&m.a, &m.a);
    m.client.votar(&m.b, &m.b);
    assert_eq!(m.token.balance(&m.id), MONTO * 2);

    env.ledger().set_timestamp(PLAZO - 1);
    assert_eq!(
        m.client.try_reclamar(&m.a),
        Err(Ok(Error::PlazoNoVencido))
    );

    env.ledger().set_timestamp(PLAZO);
    m.client.reclamar(&m.b);

    assert_eq!(m.token.balance(&m.a), FONDO);
    assert_eq!(m.token.balance(&m.b), FONDO);
    assert_eq!(m.token.balance(&m.id), 0);
    assert_eq!(m.client.pozo().unwrap().estado, Estado::Devuelto);
}

#[test]
fn cancelar_antes_del_rival_devuelve() {
    let env = Env::default();
    let m = mesa(&env);
    m.client.abrir(&m.a, &MONTO, &PLAZO);

    assert_eq!(m.client.try_cancelar(&m.b), Err(Ok(Error::NoEsParte)));
    m.client.cancelar(&m.a);

    assert_eq!(m.token.balance(&m.a), FONDO);
    assert_eq!(m.token.balance(&m.id), 0);
    assert_eq!(m.client.pozo().unwrap().estado, Estado::Devuelto);
    assert_eq!(
        m.client.try_entrar(&m.b),
        Err(Ok(Error::EstadoIncorrecto))
    );
}
