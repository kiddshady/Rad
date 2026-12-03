// Los motores de Python de verdad (motor/habla_motor.py y escucha_motor.py),
// con torch, Qwen y Whisper de mentira: módulos falsos puestos delante en el
// PYTHONPATH. Sin GPU, sin modelos y sin audio real.
// Uso: node tools/test-blackcode-motores.mjs (salta si no hay Python con numpy)

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const MOTOR = path.join(ROOT, 'apps', 'BlackCode', 'motor');

const failures = [];
let hechas = 0;
const ok = (nombre, cond, extra = '') => { hechas++; if (!cond) failures.push(`${nombre}${extra ? `  → ${extra}` : ''}`); };

const PY = process.env.BLACKCODE_PY || 'python';
if (spawnSync(PY, ['-c', 'import numpy'], { encoding: 'utf8' }).status !== 0) {
  console.log('test-blackcode-motores: no hay Python con numpy, salteo');
  process.exit(0);
}

// ---------- los módulos de mentira ----------
const falsos = fs.mkdtempSync(path.join(os.tmpdir(), 'bc-motores-'));
fs.mkdirSync(path.join(falsos, 'torch'));
fs.writeFileSync(path.join(falsos, 'torch', '__init__.py'), [
  'class cuda:',
  '    @staticmethod',
  '    def is_available(): return False',
  '    @staticmethod',
  '    def empty_cache(): pass',
  '',
].join('\n'));
fs.writeFileSync(path.join(falsos, 'faster_qwen3_tts.py'), [
  'import json, os, sys',
  'class FasterQwen3TTS:',
  '    @staticmethod',
  '    def from_pretrained(nombre):',
  '        if os.environ.get("QWEN_FALLA"): raise RuntimeError("no se pudo cargar " + nombre)',
  '        m = FasterQwen3TTS(); m.nombre = nombre; return m',
  '    def warmup(self, prefill_len=0): pass',
  '    def generate_voice_clone_streaming(self, **kw):',
  '        for _ in range(2): yield [0.0] * 240, 24000, None',
  '',
].join('\n'));
fs.writeFileSync(path.join(falsos, 'whisper.py'), [
  'import os',
  'def load_model(nombre, device=None):',
  '    if os.environ.get("WHISPER_FALLA"): raise RuntimeError("no hay memoria para " + nombre)',
  '    class M:',
  '        def transcribe(self, audio, **kw): return {"text": " hola", "language": "es", "segments": []}',
  '    return M()',
  '',
].join('\n'));

/** Corre un motor, le manda `pedidos` (uno a uno, cuando `listo(ev)` dice) y junta los eventos hasta `fin(evs)`. */
function correr(archivo, pedidos, { fin, env = {}, ms = 20000 }) {
  return new Promise((resolve) => {
    const p = spawn(PY, ['-u', path.join(MOTOR, archivo)], { env: { ...process.env, PYTHONPATH: falsos, PYTHONIOENCODING: 'utf-8', ...env }, stdio: ['pipe', 'pipe', 'pipe'] });
    const evs = [];
    let resto = '';
    let err = '';
    const terminar = () => { clearTimeout(reloj); try { p.stdin.end(); } catch {} setTimeout(() => { try { p.kill(); } catch {} resolve({ evs, err }); }, 300); };
    const reloj = setTimeout(terminar, ms);
    p.stderr.on('data', (d) => { err += d; });
    p.stdout.on('data', (d) => {
      resto += d;
      let i;
      while ((i = resto.indexOf('\n')) >= 0) {
        const linea = resto.slice(0, i); resto = resto.slice(i + 1);
        try { evs.push(JSON.parse(linea)); } catch { continue; }
        if (evs.at(-1).ev === 'listo') for (const x of pedidos) p.stdin.write(`${JSON.stringify(x)}\n`);
        if (fin(evs)) terminar();
      }
    });
    p.on('exit', () => { clearTimeout(reloj); resolve({ evs, err }); });
  });
}

const muestra = path.join(falsos, 'muestra.wav');
fs.writeFileSync(muestra, '');

// ---------- habla: el modelo elegido es el que habla ----------
{
  const chico = 'Qwen/Qwen3-TTS-12Hz-0.6B-Base';
  const { evs, err } = await correr('habla_motor.py', [
    { op: 'cargar', modelo: chico, referencia: muestra },
    { op: 'decir', id: 't1.0', texto: 'Hola Fran.', idioma: 'Spanish' },
  ], { fin: (e) => e.some((x) => x.ev === 'fin' || x.ev === 'error') });
  const cargas = evs.filter((x) => x.ev === 'cargando').map((x) => x.modelo);
  ok('habla: con el 0.6B elegido, un «decir» sin modelo no carga el 1.7B', JSON.stringify(cargas) === JSON.stringify([chico]), JSON.stringify(cargas) + err.slice(-300));
  ok('habla: y dice con ese', evs.some((x) => x.ev === 'audio') && evs.some((x) => x.ev === 'fin' && x.id === 't1.0'), JSON.stringify(evs.map((x) => x.ev)));
}
{
  const { evs } = await correr('habla_motor.py', [
    { op: 'decir', id: 't1.0', texto: 'Hola.', idioma: 'Spanish', referencia: muestra },
  ], { fin: (e) => e.some((x) => x.ev === 'fin' || x.ev === 'error') });
  ok('habla: sin nada cargado, el de fábrica sigue siendo el 1.7B', evs.find((x) => x.ev === 'cargando')?.modelo === 'Qwen/Qwen3-TTS-12Hz-1.7B-Base', JSON.stringify(evs));
}

fs.rmSync(falsos, { recursive: true, force: true });
if (failures.length) {
  console.error(`test-blackcode-motores: ${failures.length} falla(s) de ${hechas}`);
  for (const f of failures) console.error('  ' + f);
  process.exit(1);
}
console.log(`test-blackcode-motores: ok (${hechas} comprobaciones: los motores de Python con módulos de mentira)`);
process.exit(0);
