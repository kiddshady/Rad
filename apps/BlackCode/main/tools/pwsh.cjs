'use strict';

// El PowerShell de los comandos de los agentes (shell_exec y job_start): pwsh 7
// si está instalado, Windows PowerShell 5.1 (powershell.exe) si no.
//
// Hasta la 1.45.0 iba siempre la 5.1, y tiene dos defectos que el agente pagaba
// (la charla de Zac con el instalador de Hermes, 04/12/2026):
//   - A otros programas les pasa mal los argumentos con comillas adentro:
//     `gh api … --jq '.a | "x y"'` llegaba partido («accepts 1 arg(s),
//     received 3»). pwsh 7.3+ los pasa enteros.
//   - El stderr de un programa, redirigido con 2>&1, se vuelve un
//     NativeCommandError (con su «En línea: 1 Carácter:»), y un programa que
//     escribe en stderr y sale con 0 deja el comando en exit 1: la app lo
//     contaba como error. En pwsh 7 el exit code es el del programa.
//
// Va con -NoProfile: el profile de pwsh es el del usuario (el de su terminal),
// pesado y con cosas suyas, y un comando de un agente no lo necesita. (La 5.1
// no tiene profile, así que antes daba lo mismo.) La terminal del panel busca
// igual, pero ella SÍ quiere el profile (y no comparte nada con esto).

const fs = require('node:fs');
const path = require('node:path');
const sistema = require('./sistema.cjs');

const PS7 = [
  'C:\\Program Files\\PowerShell\\7\\pwsh.exe',
  'C:\\Program Files (x86)\\PowerShell\\7\\pwsh.exe',
];

/** { file, kind: 'pwsh' | 'powershell' }: el primero que exista. */
function buscar(env = process.env, existe = fs.existsSync) {
  for (const p of PS7) {
    try { if (existe(p)) return { file: p, kind: 'pwsh' }; } catch { /* sigue */ }
  }
  // pwsh instalado en otro lado: que lo resuelva el PATH
  for (const dir of String(env.PATH || env.Path || '').split(path.delimiter)) {
    if (!dir) continue;
    const p = path.join(dir, 'pwsh.exe');
    try { if (existe(p)) return { file: p, kind: 'pwsh' }; } catch { /* sigue */ }
  }
  return { file: sistema.powershell51(env), kind: 'powershell' };
}

// Se busca una vez por sesión de la app: instalar pwsh con la app abierta pide reiniciarla.
let elegido = null;
const powershell = () => (elegido ??= buscar());

/** El nombre con que lo nombran los mensajes («could not start pwsh.exe»). */
const nombre = () => path.basename(powershell().file);

/** Los argumentos de un comando, con la salida en UTF-8. En pwsh, sin
 *  colores: un error o un stderr con 2>&1 salía con sus códigos ANSI, y al
 *  modelo le llegaba «[31;1maviso[0m». (La 5.1 no los pone.) */
const argsDe = (cmd) => ['-NoLogo', '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command',
  `[Console]::OutputEncoding=[System.Text.Encoding]::UTF8; ${powershell().kind === 'pwsh' ? "$PSStyle.OutputRendering='PlainText'; " : ''}${cmd}`];

/** Para los tests: fija cuál se usa (null vuelve a buscar). */
function fijar(x) { elegido = x ?? null; }

module.exports = { powershell, nombre, argsDe, buscar, fijar, PS7 };
