'use strict';
// Una clave al portapapeles de Windows, para pegarla en otro lado (ElevenLabs,
// el celu). No se queda ahí: pasado un minuto, si el portapapeles todavía la
// tiene, se vacía. Antes quedaba hasta que se copiara otra cosa (auditoría del
// 02/12/2026).
//
// Y no entra al historial de Win+V ni al portapapeles en la nube (1.41.0):
// Windows respeta tres formatos que van junto con el texto,
// ExcludeClipboardContentFromMonitorProcessing, CanIncludeInClipboardHistory = 0
// y CanUploadToCloudClipboard = 0. Electron no deja escribirlos junto con el
// texto (cada write vacía lo anterior), así que lo hace un PowerShell con
// WinForms, que arma un solo DataObject con todo. La clave le llega por la
// entrada, nunca en la línea de comandos (se vería en la lista de procesos).
// Si eso falla, se copia como antes, con Electron.

const { spawn: spawnReal } = require('node:child_process');
const sistema = require('./tools/sistema.cjs');

const SECRETO_MS = 60e3;
const PLAZO_MS = 10e3;

const SCRIPT = `$ErrorActionPreference = 'Stop'
[Console]::InputEncoding = [System.Text.Encoding]::UTF8
Add-Type -AssemblyName System.Windows.Forms
$t = [Console]::In.ReadToEnd()
$d = New-Object System.Windows.Forms.DataObject
$d.SetData([System.Windows.Forms.DataFormats]::UnicodeText, $t)
foreach ($f in 'ExcludeClipboardContentFromMonitorProcessing', 'CanIncludeInClipboardHistory', 'CanUploadToCloudClipboard') {
  $d.SetData($f, (New-Object System.IO.MemoryStream(,[byte[]](0, 0, 0, 0))))
}
[System.Windows.Forms.Clipboard]::SetDataObject($d, $true, 10, 100)
[Console]::Out.Write('ok')
`;

/** Pone `texto` en el portapapeles fuera del historial. Promise<boolean>. */
function escribirFueraDelHistorial(texto, { spawn = spawnReal, plazoMs = PLAZO_MS } = {}) {
  return new Promise((resolve) => {
    let proc;
    try {
      proc = spawn(sistema.powershell51(), ['-NoLogo', '-NoProfile', '-NonInteractive', '-Sta', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', Buffer.from(SCRIPT, 'utf16le').toString('base64')],
        { windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'] });
    } catch { resolve(false); return; }
    let salida = '';
    let listo = false;
    const fin = (ok) => { if (listo) return; listo = true; clearTimeout(t); resolve(ok); };
    const t = setTimeout(() => { try { proc.kill(); } catch { /* ya salió */ } fin(false); }, plazoMs);
    proc.stdout?.setEncoding?.('utf8');
    proc.stdout?.on('data', (d) => { salida += d; });
    proc.on('error', () => fin(false));
    proc.on('close', (code) => fin(code === 0 && salida.trim() === 'ok'));
    proc.stdin?.on('error', () => { /* se murió: lo dice 'close' */ });
    proc.stdin?.end(texto, 'utf8');
  });
}

/**
 * Copia `texto` y lo saca del portapapeles a los `ms` si sigue ahí.
 * Con el portapapeles de verdad de Electron en Windows (el que tiene
 * `availableFormats`), lo escribe fuera del historial; uno de mentira (los
 * tests) recibe `writeText` como siempre. Devuelve Promise<true>.
 */
async function copiarSecreto(clipboard, texto, { ms = SECRETO_MS, reloj = setTimeout, privado = null } = {}) {
  const fuera = privado ?? (process.platform === 'win32' && typeof clipboard?.availableFormats === 'function' ? escribirFueraDelHistorial : null);
  let puesto = false;
  if (fuera) { try { puesto = await fuera(texto); } catch { puesto = false; } }
  if (!puesto) clipboard.writeText(texto);
  const t = reloj(() => {
    try { if (clipboard.readText() === texto) clipboard.clear(); } catch { /* sin portapapeles */ }
  }, ms);
  t?.unref?.();
  return true;
}

module.exports = { copiarSecreto, escribirFueraDelHistorial, SECRETO_MS, SCRIPT };
