# Pozo

Dos personas dejan la misma cantidad de USDC en un contrato. El dinero sale solo si las dos firman al mismo ganador. Si el plazo se vence sin ese acuerdo, cada quien recupera lo suyo.

## El problema

Dos personas cierran un trato chico que pasa afuera: quién ganó una partida, quién paga el viaje, quién se queda con una cuenta. El USDC tiene que moverse antes de que el trato quede cerrado.

Hoy lo manda una de las dos desde su wallet. Quien envía primero se queda esperando. Si el otro desaparece, el USDC ya no está.

## Para quién es

Para dos personas que ya se conocen y las dos pueden firmar con una wallet en Testnet. No es una casa de apuestas ni un mercado abierto. El contrato no decide quién ganó: eso lo dicen las dos firmas.

## Por qué el dinero se mueve así

El USDC es el de Circle en Testnet. El contrato no lo recibe con un `transfer` firmado en la misma llamada. Cada persona hace `approve` por el monto del pozo y el contrato lo cobra con `transfer_from`. Así el cobro queda limitado a lo que esa wallet autorizó, y `entrar` o `abrir` exigen la firma de quien pone el dinero. Un tercero no puede jalar el allowance de otro.

El USDC queda en el contrato, no en la wallet de ninguno de los dos. `votar` no paga con un solo voto. Paga el pozo completo solo cuando los dos votos nombran a la misma persona, y esa persona tiene que ser una de las dos.

Si los votos no coinciden, o si la segunda persona nunca entra, el dinero no se queda atrapado. Pasado el plazo, `reclamar` devuelve a cada quien lo que depositó. Si la segunda todavía no entró, quien abrió puede `cancelar` y recuperar el suyo sin esperar.

Una wallet que no es parte puede llamar `votar` o `reclamar`. El contrato lo rechaza y el saldo no se mueve. Eso lo cubre `ajeno_no_saca_el_pozo`.

## Cómo probar el contrato

Hace falta Rust y el target del host. Desde la raíz:

```sh
cargo test
```

Eso corre el contrato en local, sin red. Cubre el cobro con allowance, el pago cuando los dos votos coinciden, la devolución al vencer el plazo, la cancelación si falta la otra persona, y el rechazo a quien no es parte.

## Cómo abrir la página

Desde `web`, con la extensión LOBSTR en Testnet:

```sh
npm install
npm run dev
```

1. Conecta la wallet.
2. Si no tiene XLM de Testnet, usa «Pedir XLM de prueba».
3. Pide USDC de Testnet en el faucet de Circle y crea la trustline. El emisor es `GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5`.
4. Abrir el pozo pide dos firmas: el `approve` y después el cobro. Entrar pide las mismas dos.
5. Cuando las dos ya dejaron USDC, cada una vota al ganador.
6. La pestaña Transparencia muestra el saldo del contrato y cada movimiento. El enlace abre esa transacción en Stellar Expert.

## Contrato en Testnet

El token es el SAC de USDC: `CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA`.

`CD423QHG7JWGOTVHHEKY6GVETKORAOLST4LT54FFH34XUXSAGXQDSOXY`

[Contrato en Stellar Expert](https://stellar.expert/explorer/testnet/contract/CD423QHG7JWGOTVHHEKY6GVETKORAOLST4LT54FFH34XUXSAGXQDSOXY)

[Transacción de despliegue](https://stellar.expert/explorer/testnet/tx/39ad78f9bae435ef7923ee7f15571b3562128f8e570778ced9faf042febb83ed)
