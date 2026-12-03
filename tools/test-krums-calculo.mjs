// Krums: las cuentas (renderer/calculo.js) y el CSV y la agrupación del
// consumo de Venice (main/), con node pelado. Los números esperados son los
// que dio el panel HTML de la primera charla (3/12/2026) con los mismos datos.
// Uso: node tools/test-krums-calculo.mjs

import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { resumir, tablaRelaciones, enFecha } from '../apps/Krums/renderer/calculo.js';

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
await assert.rejects(() => datos.borrar('registro', 0, { ...todo.registro[1] }), /cambió/, 'no borra otra fila');
await datos.borrar('registro', 0, todo.registro[0]);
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

fs.rmSync(tmp, { recursive: true, force: true });
console.log(`test de Krums: ${n} en verde`);
