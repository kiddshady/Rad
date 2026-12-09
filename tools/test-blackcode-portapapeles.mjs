// Test del portapapeles de las claves de BlackCode (apps/BlackCode/main/portapapeles.cjs):
// la clave del celu y la de Calls se copian FUERA del historial de Win+V y del
// portapapeles en la nube, y se borran solas al minuto. Con un PowerShell de
// mentira: el portapapeles de verdad de Fran no se toca.
// Uso: node tools/test-blackcode-portapapeles.mjs

import path from 'node:path';
import { EventEmitter } from 'node:events';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const { copiarSecreto, escribirFueraDelHistorial, SCRIPT } = require(path.join(ROOT, 'apps', 'BlackCode', 'main', 'portapapeles.cjs'));

const failures = [];
let hechas = 0;
const ok = (nombre, cond, detalle = '') => { hechas++; if (!cond) failures.push(`${nombre}${detalle ? ` — ${detalle}` : ''}`); };
const espera = (ms) => new Promise((r) => setTimeout(r, ms));

// Un PowerShell de mentira: anota cómo lo lanzaron y qué le llegó por la
// entrada, y contesta como se le diga.
function powershellFalso({ contesta = 'ok', code = 0, nunca = false } = {}) {
  const llamadas = [];
  const spawn = (bin, args) => {
    const p = new EventEmitter();
    const ll = { bin, args, entrada: '', matado: false };
    llamadas.push(ll);
    p.stdout = Object.assign(new EventEmitter(), { setEncoding() {} });
    p.stdin = Object.assign(new EventEmitter(), {
      end(texto) {
        ll.entrada = texto;
        if (nunca) return;
        setTimeout(() => { p.stdout.emit('data', contesta); p.emit('close', code); }, 5);
      },
    });
    p.kill = () => { ll.matado = true; };
    return p;
  };
  return { spawn, llamadas };
}
const falso = () => {
  let dentro = '';
  return { writeText: (t) => { dentro = t; }, readText: () => dentro, clear: () => { dentro = ''; }, poner: (t) => { dentro = t; }, ver: () => dentro };
};

// ---------- 1. el guion de PowerShell ----------
{
  for (const f of ['ExcludeClipboardContentFromMonitorProcessing', 'CanIncludeInClipboardHistory', 'CanUploadToCloudClipboard']) ok(`el guion marca ${f}`, SCRIPT.includes(`'${f}'`));
  ok('los tres formatos van en cero (excluir)', SCRIPT.includes('[byte[]](0, 0, 0, 0)'));
  ok('texto y formatos van en UN solo DataObject', (SCRIPT.match(/SetDataObject/g) ?? []).length === 1 && SCRIPT.includes('DataFormats]::UnicodeText'));
  ok('el texto se lee de la entrada en UTF-8', SCRIPT.includes('[Console]::In.ReadToEnd()') && SCRIPT.includes('InputEncoding = [System.Text.Encoding]::UTF8'));
}

// ---------- 2. escribirFueraDelHistorial ----------
{
  const ps = powershellFalso();
  const r = await escribirFueraDelHistorial('sk_clave-ñ-123', { spawn: ps.spawn });
  const ll = ps.llamadas[0];
  ok('escribe y contesta true', r === true);
  ok('va por PowerShell en STA y con el guion codificado', /\\System32\\WindowsPowerShell\\v1\.0\\powershell\.exe$/i.test(ll.bin) && path.isAbsolute(ll.bin) && ll.args.includes('-Sta') && ll.args.includes('-EncodedCommand'));
  ok('la clave le llega por la entrada', ll.entrada === 'sk_clave-ñ-123');
  ok('la clave NO va en la línea de comandos (se vería en la lista de procesos)', !ll.args.join(' ').includes('sk_clave'));
  ok('un PowerShell que falla da false', (await escribirFueraDelHistorial('x', { spawn: powershellFalso({ code: 1, contesta: '' }).spawn })) === false);
  const colgado = powershellFalso({ nunca: true });
  ok('uno que no contesta se corta y da false', (await escribirFueraDelHistorial('x', { spawn: colgado.spawn, plazoMs: 50 })) === false && colgado.llamadas[0].matado);
  ok('sin PowerShell da false', (await escribirFueraDelHistorial('x', { spawn: () => { throw new Error('ENOENT'); } })) === false);
}

// ---------- 3. copiarSecreto ----------
{
  // fuera del historial: no se usa writeText
  const c = falso();
  let escrito = null;
  let usoWriteText = false;
  const cl = { ...c, writeText: (t) => { usoWriteText = true; c.writeText(t); } };
  const r = await copiarSecreto(cl, 'clave-1', { ms: 60, privado: async (t) => { escrito = t; c.poner(t); return true; } });
  ok('copiarSecreto contesta true', r === true);
  ok('con el camino privado la clave no pasa por writeText', escrito === 'clave-1' && !usoWriteText);
  await espera(120);
  ok('…y igual se borra sola al rato', c.ver() === '');
  // si el camino privado falla, se copia como antes
  const c2 = falso();
  await copiarSecreto(c2, 'clave-2', { ms: 10e3, privado: async () => false });
  ok('si el camino privado falla, se copia igual con writeText', c2.ver() === 'clave-2');
  const c3 = falso();
  await copiarSecreto(c3, 'clave-3', { ms: 10e3, privado: async () => { throw new Error('x'); } });
  ok('…también si tira', c3.ver() === 'clave-3');
  // un portapapeles de mentira (sin availableFormats) va directo a writeText
  const c4 = falso();
  await copiarSecreto(c4, 'clave-4', { ms: 10e3 });
  ok('uno de mentira recibe writeText, sin PowerShell', c4.ver() === 'clave-4');
  // lo que copiaste después no se borra
  const c5 = falso();
  await copiarSecreto(c5, 'clave-5', { ms: 40 });
  c5.poner('otra cosa');
  await espera(90);
  ok('lo que se copió después no se borra', c5.ver() === 'otra cosa');
}

if (failures.length) {
  console.error(`test-blackcode-portapapeles: ${failures.length} falla(s) de ${hechas}`);
  for (const f of failures) console.error('  ' + f);
  process.exit(1);
}
console.log(`test-blackcode-portapapeles: ok (${hechas} comprobaciones: el guion con los tres formatos, la clave por la entrada y no por la línea de comandos, fallas y plazo, el respaldo con writeText, el borrado al rato)`);
process.exit(0);
