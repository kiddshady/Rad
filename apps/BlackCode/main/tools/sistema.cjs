'use strict';

// Los programas del sistema, con su ruta entera.
//
// Por qué (auditoría de Gemini, SYS-1, 9/12/2026): en Windows, `spawn('cmd.exe',
// …, { cwd })` busca el ejecutable PRIMERO en el `cwd` del hijo y recién después
// en System32 y el PATH (lo hace libuv, imitando a cmd). Un `cmd.exe` o un
// `powershell.exe` plantado en la carpeta donde trabaja el agente (un repo
// clonado, un zip bajado) corría en lugar del de Windows con el primer comando,
// por inocente que fuera la tarjeta que se aprobó. Lo mismo con `py` en
// run_code y con la terminal del panel.
//
// Ojo al probarlo: Claude Code corre con NoDefaultCurrentDirectoryInExePath=1,
// que apaga esa búsqueda, y desde su shell el bug NO se ve. La app de Fran no la
// tiene. El test la borra del entorno antes de probar.

const fs = require('node:fs');
const path = require('node:path');

const raiz = (env = process.env) => env.SystemRoot || env.SYSTEMROOT || env.windir || 'C:\\Windows';

/** C:\Windows\System32\<nombre>. */
const deSistema = (nombre, env = process.env) => path.join(raiz(env), 'System32', nombre);

/** El PowerShell 5.1 de Windows, con su ruta. */
const powershell51 = (env = process.env) => path.join(raiz(env), 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');

/**
 * La ruta entera de `nombre` buscándolo SOLO en el PATH (nunca en el cwd), o
 * null. Sin extensión, prueba las de PATHEXT, como Windows.
 */
function enPath(nombre, env = process.env, existe = fs.existsSync) {
  const exts = path.extname(nombre)
    ? ['']
    : String(env.PATHEXT || '.COM;.EXE;.BAT;.CMD').split(';').filter(Boolean).map((e) => e.toLowerCase());
  for (const dir of String(env.PATH || env.Path || '').split(path.delimiter)) {
    // una entrada vacía o relativa («.») es el cwd: justo lo que se evita
    if (!dir || !path.isAbsolute(dir)) continue;
    for (const ext of exts) {
      const p = path.join(dir, nombre + ext);
      try { if (existe(p)) return p; } catch { /* sigue */ }
    }
  }
  return null;
}

module.exports = { deSistema, powershell51, enPath, raiz };
