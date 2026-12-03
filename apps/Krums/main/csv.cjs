'use strict';

// CSV mínimo: comas, comillas dobles para los campos que las necesitan y
// renglones \n (lee también \r\n). Es lo que escriben la app, generar_panel.py
// y una persona que abre el archivo a mano: nada más raro que eso.

function parse(texto) {
  const filas = [];
  let campo = '';
  let fila = [];
  let comillas = false;
  const s = String(texto).replace(/^﻿/, '');
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (comillas) {
      if (c === '"' && s[i + 1] === '"') { campo += '"'; i++; }
      else if (c === '"') comillas = false;
      else campo += c;
    } else if (c === '"') comillas = true;
    else if (c === ',') { fila.push(campo); campo = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && s[i + 1] === '\n') i++;
      fila.push(campo); campo = '';
      if (fila.some((x) => x !== '')) filas.push(fila);
      fila = [];
    } else campo += c;
  }
  fila.push(campo);
  if (fila.some((x) => x !== '')) filas.push(fila);
  if (!filas.length) return { columnas: [], filas: [] };
  const [columnas, ...resto] = filas;
  return {
    columnas: columnas.map((c) => c.trim()),
    filas: resto.map((r) => Object.fromEntries(columnas.map((c, j) => [c.trim(), (r[j] ?? '').trim()]))),
  };
}

const celda = (v) => {
  const t = v == null ? '' : String(v);
  return /[",\n\r]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
};

function stringify(columnas, filas) {
  return [columnas.join(','), ...filas.map((f) => columnas.map((c) => celda(f[c])).join(','))].join('\n') + '\n';
}

module.exports = { parse, stringify };
