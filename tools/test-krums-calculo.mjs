// Krums: las cuentas (renderer/calculo.js) y el CSV y la agrupación del
// consumo de Venice (main/), con node pelado. Los números esperados son los
// que dio el panel HTML de la primera charla (3/12/2026) con los mismos datos.
// Uso: node tools/test-krums-calculo.mjs

import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { resumir, tablaRelaciones, enFecha, cartera, resumenBitcoin, relaciones } from '../apps/Krums/renderer/calculo.js';

const require = createRequire(import.meta.url);
const csv = require('../apps/Krums/main/csv.cjs');
const cerca = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg}: ${a} (esperado ${b} ± ${tol})`);
let n = 0;
const prueba = (nombre, fn) => { fn(); n++; console.log(`  ok  ${nombre}`); };

const tablas = {
  registro: [
    { fecha: '2026-12-02', hora: '10:15', tipo: 'cripto', monto_ars: '25000' },
    { fecha: '2026-12-02', hora: '10:40', tipo: 'cripto', monto_ars: '50000' },
    { fecha: '2026-12-02', hora: '11:05', tipo: 'creditos_venice', monto_ars: '9000', usd_credito: '5' },
  ],
  movimientos: [
    { fecha: '2026-12-02', orden: '1', accion: 'Recibido', eth: '0', diem: '0.0100' },
    { fecha: '2026-12-02', orden: '2', accion: 'Recibido', eth: '0.0150', diem: '0' },
    { fecha: '2026-12-02', orden: '3', accion: 'Staking en Venice', eth: '0', diem: '-0.0100' },
    { fecha: '2026-12-02', orden: '4', accion: 'Swap ETH a DIEM', eth: '-0.0140', diem: '0.0125' },
    { fecha: '2026-12-02', orden: '5', accion: 'Staking en Venice', eth: '0', diem: '-0.0125' },
  ],
  consumo: [
    { fecha: '2026-12-01', consumo_usd: '1.20', credito_diem_usd: '0' },
    { fecha: '2026-12-02', consumo_usd: '0.90', credito_diem_usd: '0' },
    { fecha: '2026-12-03', consumo_usd: '0.60', credito_diem_usd: '0' },
  ],
  referencias: [{ fecha: '2026-12-02', diem_usd: '1800', eth_usd: '1600', fuente: 'CoinGecko horario' }],
};
const serie = [
  { f: '2025-12-04', diem_usd: 141, eth_usd: 3189, dolar: 1498.8 },
  { f: '2026-11-03', diem_usd: 1645, eth_usd: 2250, dolar: 1655.71 },
  { f: '2026-12-01', diem_usd: 1900, eth_usd: 1700, dolar: 1742.44 },
  { f: '2026-12-02', diem_usd: 1850, eth_usd: 1680, dolar: 1750 },
  { f: '2026-12-03', diem_usd: 1700, eth_usd: 1600, dolar: 1760 },
];

console.log('test de Krums (cuentas)');

// (un caso inventado, con cuentas que se hacen a mano: no son datos de nadie)
prueba('lo puesto, lo que llegó y lo de hoy dan lo que da a mano', () => {
  const r = resumir(tablas, serie);
  assert.equal(r.puestoCripto, 75000);
  cerca(r.puestoUsd, 75000 / 1750, 1e-9, 'puesto en USD al dólar cripto del día');
  cerca(r.llegadaUsd, 0.01 * 1800 + 0.015 * 1600, 1e-9, 'lo que llegó, a precio de la compra (42)');
  cerca(r.llegadaArs, 42 * 1750, 1e-6, 'lo que llegó, en pesos');
  cerca(r.dolarEfectivo, 75000 / 42, 1e-6, 'dólar efectivo de la compra');
  cerca(r.staking, 0.0225, 1e-9, 'DIEM en staking según los movimientos');
  cerca(r.ethSuelto, 0.001, 1e-9, 'ETH suelto');
  assert.equal(r.diemSuelto, 0);
  cerca(r.hoyUsd, 0.0225 * 1700 + 0.001 * 1600, 1e-6, 'valor de hoy (39,85)');
  cerca(r.difUsd, r.hoyUsd - r.puestoUsd, 1e-9, 'diferencia');
  cerca(r.swapEthPorDiem, 1.12, 1e-9, 'ETH por DIEM del swap');
  assert.equal(r.puestoCreditos, 9000);
  cerca(r.dolarCreditos, 1800, 1e-9, 'dólar de la recarga');
  cerca(r.consumoPromedio, 0.9, 1e-9, 'consumo promedio');
  cerca(r.cubierto, 0.0225 / 0.9, 1e-9, 'parte cubierta');
  assert.equal(r.fuenteStaking, 'movimientos');
});

prueba('lo leído en vivo le gana a los movimientos', () => {
  const r = resumir(tablas, serie, { stakingPorDia: 0.02, eth: 0.0009, diem: 0, saldoUsd: 4.25 });
  assert.equal(r.staking, 0.02);
  assert.equal(r.ethSuelto, 0.0009);
  assert.equal(r.saldoUsd, 4.25);
  assert.equal(r.fuenteStaking, 'Venice');
  assert.equal(r.fuenteBilletera, 'billetera');
});

prueba('sin datos no rompe', () => {
  const r = resumir({}, serie);
  assert.equal(r.puestoCripto, 0);
  assert.equal(r.dolarEfectivo, null);
  assert.equal(r.cubierto, null);
  const v = resumir({}, []);
  assert.equal(v.hoyUsd, 0);
});

prueba('enFecha toma el último anterior y la tabla de relaciones', () => {
  assert.equal(enFecha(serie, '2026-12-02').f, '2026-12-02');
  assert.equal(enFecha(serie, '2026-11-20').f, '2026-11-03');
  const t = tablaRelaciones(serie, tablas.referencias, 1.12);
  assert.equal(t[0].nombre, 'Hoy');
  cerca(t[0].diem_eth, 1700 / 1600, 1e-9, 'DIEM en ETH hoy');
  cerca(t[0].diem_ars, 1700 * 1760, 1e-6, 'DIEM en pesos hoy');
  assert.match(t[1].nombre, /Al comprar \(02\/12\/2026\)/);
  cerca(t[1].diem_ars, 1800 * 1750, 1e-6, 'DIEM en pesos al comprar');
  assert.equal(t.at(-1).nombre, 'Tu swap');
});

prueba('el CSV va y vuelve con comas, comillas y renglones', () => {
  const filas = [{ a: 'uno, dos', b: 'dijo "hola"', c: '3' }, { a: '', b: 'x', c: '' }];
  const texto = csv.stringify(['a', 'b', 'c'], filas);
  const vuelta = csv.parse(texto);
  assert.deepEqual(vuelta.columnas, ['a', 'b', 'c']);
  assert.deepEqual(vuelta.filas, filas);
  assert.deepEqual(csv.parse('﻿a,b\r\n1,2\r\n').filas, [{ a: '1', b: '2' }]);
});

// Lo de disco y lo de Venice van aparte: datos.cjs y venice.cjs se cargan con
// KRUMS_DATA en una carpeta descartable (y venice.cjs pide electron: se lo
// simula, solo para agrupar).
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'krums-test-'));
process.env.KRUMS_DATA = tmp;
const datos = require('../apps/Krums/main/datos.cjs');
await datos.agregar('registro', { fecha: '2026-12-05', hora: '10:00', tipo: 'cripto', monto_ars: '1000' });
await datos.agregar('registro', { fecha: '2026-12-02', hora: '10:15', tipo: 'cripto', monto_ars: '25000,5' });
let todo = await datos.todo();
assert.deepEqual(todo.registro.map((r) => r.fecha), ['2026-12-02', '2026-12-05'], 'agregar ordena por fecha');
assert.equal(todo.registro[0].monto_ars, '25000.5', 'la coma decimal pasa a punto');
await datos.agregar('registro', { fecha: '2026-12-03', hora: '11:05', tipo: 'creditos_venice', monto_ars: '$ 12.345,67' });
assert.equal((await datos.todo()).registro[1].monto_ars, '12345.67', 'con coma, los puntos son de miles');
await datos.borrar('registro', 1, (await datos.todo()).registro[1]);
await assert.rejects(() => datos.agregar('registro', { fecha: '2/12/2026', monto_ars: '1' }), /AAAA-MM-DD/);
await assert.rejects(() => datos.agregar('registro', { fecha: '2026-12-02', monto_ars: 'mucho' }), /número/);
await assert.rejects(() => datos.borrar('registro', 0, { ...todo.registro[0], monto_ars: '1' }), /ya no está así/, 'no borra otra fila');
assert.equal((await datos.todo()).registro.length, todo.registro.length, 'el rechazo no toca el archivo');
// El lugar quedó viejo (entró otra fila más arriba): se borra la elegida, no la que está ahora ahí.
await datos.borrar('registro', todo.registro.length - 1, todo.registro[0]);
assert.ok(!(await datos.todo()).registro.some((f) => JSON.stringify(f) === JSON.stringify(todo.registro[0])), 'borró la elegida');
todo = await datos.todo();
assert.deepEqual(todo.registro.map((r) => r.fecha), ['2026-12-05']);
await datos.agregar('consumo', { fecha: '2026-12-01', consumo_usd: '1.20', credito_diem_usd: '0', nota: 'a mano' });
await datos.agregar('consumo', { fecha: '2026-12-02', consumo_usd: '0.90', credito_diem_usd: '0', nota: 'a mano' });
await datos.ponerConsumo([{ fecha: '2026-12-02', consumo_usd: '1.1', credito_diem_usd: '0.02', nota: 'API de Venice' }, { fecha: '2026-12-03', consumo_usd: '0.7', credito_diem_usd: '0.02', nota: 'API de Venice' }]);
todo = await datos.todo();
assert.deepEqual(todo.consumo.map((r) => `${r.fecha} ${r.consumo_usd} ${r.nota}`), ['2026-12-01 1.20 a mano', '2026-12-02 1.1 API de Venice', '2026-12-03 0.7 API de Venice']);
assert.ok(!fs.readdirSync(tmp).some((f) => f.endsWith('.tmp')), 'no quedan .tmp');
fs.writeFileSync(path.join(tmp, 'informe-2026-12-06.md'), '# hola');
fs.writeFileSync(path.join(tmp, 'informe-2026-12-13.md'), '# chau');
assert.deepEqual((await datos.informes()).map((i) => i.fecha), ['2026-12-13', '2026-12-06']);
assert.equal(await datos.informe('informe-2026-12-06.md'), '# hola');
await assert.rejects(() => datos.informe('../registro.csv'), /informe/);
n++; console.log('  ok  los datos en disco');

// venice.cjs pide electron (safeStorage) al cargarse: para probar agrupar
// alcanza con uno de mentira en la caché de require.
const electronPath = require.resolve('electron');
require.cache[electronPath] = { id: electronPath, filename: electronPath, loaded: true, exports: { safeStorage: {} } };
const venice = require('../apps/Krums/main/venice.cjs');
const dias = venice.agrupar([
  { timestamp: '2026-12-02T02:30:00.000Z', amount: 0.5, currency: 'USD', sku: 'llm', inferenceDetails: {} },   // 1/12 a las 23:30 en Argentina
  { timestamp: '2026-12-02T15:00:00.000Z', amount: 0.3, currency: 'USD', sku: 'llm', inferenceDetails: {} },
  { timestamp: '2026-12-02T16:00:00.000Z', amount: 0.02, currency: 'DIEM', sku: 'image', inferenceDetails: null },
  { timestamp: '2026-12-02T20:28:00.000Z', amount: 5, currency: 'USD', sku: 'credit-purchase', notes: 'Credit purchase', inferenceDetails: null },
]);
assert.deepEqual(dias.map((d) => [d.fecha, d.consumo_usd, d.credito_diem_usd]), [['2026-12-01', '0.5000', '0.0000'], ['2026-12-02', '0.3200', '0.0200']]);
n++; console.log('  ok  el consumo de Venice, por día de Argentina y sin las compras');

// ---- Bitcoin y la cartera entera (0.5.0) ----

const serieBtc = [
  { f: '2026-12-02', diem_usd: 1800, eth_usd: 1600, btc_usd: 88000, dolar: 1500 },
  { f: '2026-12-05', diem_usd: 2000, eth_usd: 2000, btc_usd: 90000, dolar: 1500 },
];
const tablasBtc = {
  ...tablas,
  binance: [
    { fecha: '2026-12-03', hora: '12:00', operacion: 'Compra', moneda: 'BTC', ars: '132000', cantidad: '0.001', precio_ars: '132000000' },
    { fecha: '2026-12-03', hora: '12:30', operacion: 'Retiro', moneda: 'BTC', cantidad: '0.0006', destino: 'bc1…' },
    { fecha: '2026-12-03', hora: '13:00', operacion: 'Compra', moneda: 'ETH', ars: '30000', cantidad: '0.01' },
  ],
  bitcoin: [{ fecha: '2026-12-03', hora: '12:45', accion: 'Recibido', btc: '0.0006', nota: '', tx: 'a'.repeat(64) }],
};

prueba('Bitcoin: compras, dónde está y lo que vale', () => {
  const b = resumenBitcoin(tablasBtc, serieBtc, { binance: { BTC: '0.0004' } });
  assert.equal(b.compras, 1);
  assert.equal(b.pagadoArs, 132000);
  cerca(b.enBilletera, 0.0006, 1e-12, 'billetera por movimientos');
  assert.equal(b.fuenteBilletera, 'movimientos');
  cerca(b.enBinance, 0.0004, 1e-12, 'en Binance');
  cerca(b.total, 0.001, 1e-12, 'total');
  cerca(b.hoyArs, 0.001 * 90000 * 1500, 1e-6, 'vale hoy');
  cerca(b.difCompras, 135000 - 132000, 1e-6, 'diferencia de las compras');
  cerca(b.precioPromedioArs, 132000000, 1e-3, 'precio promedio');
  // Lo leído de la red le gana a los movimientos
  const r = resumenBitcoin(tablasBtc, serieBtc, { btc: 0.0005, btcPendiente: 0.0001 });
  assert.equal(r.enBilletera, 0.0005);
  assert.equal(r.fuenteBilletera, 'red');
  assert.equal(r.enBinance, null);
  // Sin nada, todo en cero y sin dividir por cero
  const v = resumenBitcoin({}, serieBtc);
  assert.equal(v.total, 0);
  assert.equal(v.precioPromedioArs, null);
  assert.equal(v.difCompras, null);
});

prueba('la cartera suma Base, Bitcoin y Binance (con los pesos sin usar)', () => {
  const c = cartera(tablasBtc, serieBtc, { binance: { BTC: '0.0004', ARS: '15000', USDT: '2', XYZ: '5' } });
  const de = (m) => c.filas.filter((f) => f.moneda === m);
  assert.deepEqual([...new Set(c.filas.map((f) => f.moneda))].slice(0, 3), ['BTC', 'ETH', 'DIEM'], 'orden de las monedas: Bitcoin primero');
  cerca(de('BTC').reduce((a, f) => a + f.cantidad, 0), 0.001, 1e-12, 'BTC en dos lugares');
  assert.ok(de('BTC').some((f) => f.lugar === 'En Binance'));
  const ars = de('ARS')[0];
  assert.equal(ars.lugar, 'En Binance, sin usar');
  cerca(ars.ars, 15000, 1e-6, 'los pesos valen lo que son');
  cerca(de('USDT')[0].usd, 2, 1e-9, 'una stablecoin a 1 dólar');
  assert.deepEqual(c.sinPrecio, ['XYZ'], 'lo que no tiene precio se marca y no suma');
  const sumaUsd = c.filas.reduce((a, f) => a + (f.usd ?? 0), 0);
  cerca(c.totalUsd, sumaUsd, 1e-9, 'el total es la suma de las filas');
  cerca(c.difArs, c.totalArs - c.puestoCripto, 1e-6, 'la diferencia contra lo puesto');
  assert.equal(c.binanceLeido, true);
  assert.equal(cartera(tablasBtc, serieBtc).binanceLeido, false);
  // Sin precio de BTC (un día viejo), BTC queda sin precio y no rompe
  const sinBtc = cartera(tablasBtc, [{ f: '2026-12-05', diem_usd: 2000, eth_usd: 2000, dolar: 1500 }]);
  assert.ok(sinBtc.sinPrecio.includes('BTC'));
});

prueba('las relaciones con BTC (y sin él)', () => {
  const r = relaciones(serieBtc[1]);
  assert.equal(r.btc_usd, 90000);
  assert.equal(r.btc_ars, 90000 * 1500);
  cerca(r.eth_btc, 2000 / 90000, 1e-12, 'ETH en BTC');
  const sin = relaciones({ diem_usd: 1, eth_usd: 1, dolar: 1 });
  assert.equal(sin.btc_usd, null);
  assert.equal(sin.btc_ars, null);
  const t = tablaRelaciones(serieBtc, [{ fecha: '2026-12-02', diem_usd: '1800', eth_usd: '1600' }]);
  assert.equal(t[1].btc_usd, 88000, 'al comprar, el BTC de ese día si la referencia no lo trae');
});

const bitcoin = require('../apps/Krums/main/bitcoin.cjs');
prueba('las direcciones de Bitcoin: las públicas sí, lo demás no', () => {
  const dir = 'bc1qar0srrr7xfkvy5l643lydnw9re59gtzzwf5mdq';
  assert.deepEqual(bitcoin.validar(` ${dir} `), [dir]);
  assert.deepEqual(bitcoin.validar(`${dir}, 1BvBMSEYstWetqTFn5Au4m4GFg7xJaNVN2 ${dir}`), [dir, '1BvBMSEYstWetqTFn5Au4m4GFg7xJaNVN2'], 'varias, sin repetir');
  assert.throws(() => bitcoin.validar('5HueCGU8rMjxEXxiPuD5BDku4MkFqeZyd4dZ1jvhTVqvbTLvyTJ'), /CLAVE PRIVADA/);
  assert.throws(() => bitcoin.validar(`xprv${'9'.repeat(107)}`), /CLAVE PRIVADA/);
  assert.throws(() => bitcoin.validar('abandon ability able about above absent absorb abstract absurd abuse access accident'), /frase semilla/);
  assert.throws(() => bitcoin.validar(`0x${'ab'.repeat(20)}`), /Base/);
  assert.throws(() => bitcoin.validar(`xpub${'9'.repeat(107)}`), /xpub/);
  assert.throws(() => bitcoin.validar('hola'), /no es una dirección/);
  assert.throws(() => bitcoin.validar('  '), /Pegá/);
});

prueba('una transacción de Bitcoin, vista desde las direcciones propias', () => {
  const mias = new Set(['bc1mia', 'bc1vuelto']);
  const t = (vin, vout, fee = 500) => ({ txid: 'f'.repeat(64), fee, status: { confirmed: true, block_time: Date.parse('2026-12-04T15:30:00Z') / 1000 }, vin: vin.map(([a, v]) => ({ prevout: { scriptpubkey_address: a, value: v } })), vout: vout.map(([a, v]) => ({ scriptpubkey_address: a, value: v })) });
  const recibido = bitcoin.aMovimiento(t([['bc1otro', 100500]], [['bc1mia', 60000], ['bc1otro2', 40000]]), mias);
  assert.deepEqual([recibido.fecha, recibido.hora, recibido.accion, recibido.btc, recibido.nota], ['2026-12-04', '12:30', 'Recibido', '0.0006', '']);
  const enviado = bitcoin.aMovimiento(t([['bc1mia', 60000]], [['bc1otro', 30000], ['bc1vuelto', 29500]]), mias);
  assert.deepEqual([enviado.accion, enviado.btc, enviado.nota], ['Enviado', '-0.000305', 'incluye 0.000005 BTC de comisión de la red']);
  const propio = bitcoin.aMovimiento(t([['bc1mia', 60000]], [['bc1vuelto', 59500]]), mias);
  assert.deepEqual([propio.accion, propio.btc], ['Entre tus direcciones', '-0.000005']);
  assert.equal(bitcoin.aTexto(100000000), '1');
  assert.equal(bitcoin.aTexto(-1), '-0.00000001');
});

prueba('juntar movimientos de Bitcoin: sin duplicar y completando lo cargado a mano', () => {
  const amano = [{ fecha: '2026-12-04', hora: '20:00', accion: 'Recibido', btc: '0.0006', nota: 'de Binance', tx: '' }];
  const leido = [{ fecha: '2026-12-04', hora: '12:30', accion: 'Recibido', btc: '0.0006', nota: '', tx: 'f'.repeat(64) }, { fecha: '2026-12-05', hora: '09:00', accion: 'Enviado', btc: '-0.0001', nota: '', tx: 'e'.repeat(64) }];
  const r = bitcoin.juntar(amano, leido);
  assert.equal(r.completadas, 1);
  assert.equal(r.sumadas, 1);
  assert.equal(r.filas[0].nota, 'de Binance', 'lo cargado a mano conserva su nota');
  assert.equal(r.filas[0].tx, 'f'.repeat(64));
  const otra = bitcoin.juntar(r.filas, leido);
  assert.equal(otra.sumadas + otra.completadas, 0, 'leerlo de nuevo no cambia nada');
});

await datos.ponerBitcoin([{ fecha: '2026-12-04', hora: '12:30', accion: 'Recibido', btc: '0.0006', nota: '', tx: 'f'.repeat(64) }]);
await datos.ponerBitcoin([{ fecha: '2026-12-04', hora: '12:30', accion: 'Recibido', btc: '0.0006', nota: '', tx: 'f'.repeat(64) }]);
todo = await datos.todo();
assert.equal(todo.bitcoin.length, 1, 'movimientos_bitcoin.csv sin duplicados');
assert.ok(fs.readFileSync(path.join(tmp, 'movimientos_bitcoin.csv'), 'utf8').startsWith('fecha,hora,accion,btc,nota,tx'));
n++; console.log('  ok  movimientos_bitcoin.csv en disco');

// La red de Base: la punta se deja para la próxima, y el cursor no la saltea.
{
  const onchain = require('../apps/Krums/main/onchain.cjs');
  const pedidos = [];
  const rpc = async (m, p) => {
    if (m === 'eth_blockNumber') return '0x3e8'; // 1000
    if (m === 'eth_getLogs') { pedidos.push(parseInt(p[0].toBlock, 16)); return []; }
    return '0x1';
  };
  const dir = `0x${'1'.repeat(40)}`;
  const r = await onchain.leer({ rpc, direccion: dir, desde: 900, fechaInicio: '2026-12-01' });
  assert.ok(r.hasta < 1000 && Math.max(...pedidos) === r.hasta, 'el cursor queda donde se leyó de verdad');
  assert.equal((await onchain.leer({ rpc, direccion: dir, desde: 995, fechaInicio: '2026-12-01' })).hasta, 995, 'el cursor no vuelve atrás');
  const j = onchain.juntar([{ fecha: '2026-12-09', orden: '1', accion: 'Envío', eth: '-0.01', diem: '0' }], [{ fecha: '2026-12-09', hora: '10:00', accion: 'Enviado', eth: '-0.01', diem: '0', tx: '0xaa' }]);
  assert.deepEqual([j.sumadas, j.completadas], [0, 1], 'un «Envío» a mano es el «Enviado» de la red');
  n++; console.log('  ok  la punta de la cadena, el cursor y los envíos a mano');
}

// Cambiar la dirección con una lectura en curso: la nueva se lee, no recibe la de antes.
{
  const antes = globalThis.fetch;
  const vistas = [];
  globalThis.fetch = async (url) => { vistas.push(String(url)); await new Promise((ok) => setTimeout(ok, 30)); return { ok: true, json: async () => [] }; };
  let dirs = ['bc1qaaaaaaaaaaaaaaa'];
  const store = { read: () => ({ direcciones: dirs }) };
  const poner = async () => ({ sumadas: 0 });
  const a = bitcoin.sincronizar(store, { desde: '2026-12-01', poner });
  assert.equal(bitcoin.sincronizar(store, { desde: '2026-12-01', poner }), a, 'la misma dirección comparte la lectura');
  dirs = ['bc1qcccccccccccccccc'];
  await Promise.all([a, bitcoin.sincronizar(store, { desde: '2026-12-01', poner })]);
  globalThis.fetch = antes;
  assert.ok(vistas.some((u) => u.includes('bc1qccc')), 'leyó la dirección nueva');
  n++; console.log('  ok  cambiar la dirección en plena lectura');
}

fs.rmSync(tmp, { recursive: true, force: true });
console.log(`test de Krums: ${n} en verde`);
