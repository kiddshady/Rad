'use strict';

// La alarma de credenciales: un comando (o un código) que nombra la carpeta de
// datos de BlackCode o algo donde viven claves pide la tarjeta SIEMPRE, también
// en modo automático y aunque la tool esté en «no preguntar más». En una tarea
// programada, donde no hay quién la conteste, no corre.
//
// Por qué (charla de Zac con el instalador de Hermes, 04/12/2026, DeepSeek V4.1
// Flash uncensored en automático): para cargar la llave de Venice en otra app,
// el agente revisó por su cuenta la carpeta de datos de BlackCode (hasta los
// chats), leyó `_llave_venice.json`, buscó la de Krums y anunció que la iba a
// copiar «sin exponerla». No pudo porque estaba cifrada. Pero el cifrado
// (safeStorage, DPAPI) es contra otro usuario u otra máquina: un proceso que
// corre como el usuario la puede descifrar, y un modelo más hábil lo hacía.
//
// La carpeta reservada (base.cjs) la cuidan las tools que toman una ruta; un
// comando la nombra adentro de un texto y pasaba de largo. Esto NO es un muro:
// un comando con las tools de shell puede armar la ruta de mil maneras (lo dice
// base.cjs). Es un cable trampa para lo que un agente hace de buena fe, que es
// justo lo que pasó: nombrar la carpeta, el archivo o el comando sin esconderlo.
//
// Lo que se mira es el texto del comando (shell_exec, cmd_exec, job_start) o
// del código (run_code). Devuelve el motivo en inglés (va a la tarjeta y al
// modelo) o null.

const path = require('node:path');
const base = require('./base.cjs');

const DE_COMANDO = new Set(['shell_exec', 'cmd_exec', 'job_start']);
const TOOLS = new Set([...DE_COMANDO, 'run_code']);

const APP = "BlackCode's own data folder (its chats, keys and settings)";
const LLAVES = "a file where the user's apps keep their keys";
const ENTORNO = "the user's environment variables, where API keys live";

// Lo que cuenta en cualquiera de las cuatro: rutas y archivos de secretos.
const ARCHIVOS = [
  // las llaves de las apps del usuario (BlackCode, Krums…: `_llave_venice.json`); también buscarlas con *llave*
  { re: /llave/i, motivo: LLAVES },
  // la clave con la que Chromium/Electron cifran lo guardado (safeStorage)
  { re: /local state/i, motivo: 'the "Local State" file that holds an app\'s encryption key' },
  { re: /login data|\\cookies\b|encrypted_key|os_crypt/i, motivo: 'browser passwords, cookies or their encryption key' },
  { re: /(^|[\s'"\\/=(,])\.env(\.(?!example\b|sample\b|template\b)[\w-]+)?(?=$|[\s'"\\/;|),&>])/im, motivo: 'a .env file (API keys)' },
  { re: /\.(git-credentials|netrc|npmrc|pypirc)\b|\\\.ssh\\|\bid_(rsa|ed25519|ecdsa)\b|\\gh\\hosts\.yml/i, motivo: 'a credentials file (git, npm, pip, ssh or gh)' },
  // descifrar lo que DPAPI o safeStorage guardaron
  { re: /protecteddata|unprotect|cryptunprotectdata|safestorage|decryptstring/i, motivo: 'decrypting data protected for the user (DPAPI / safeStorage)' },
];

// Solo en comandos: el almacén de credenciales de Windows, gh, y volcar el entorno.
const COMANDOS = [
  { re: /\bcmdkey\b|\bvaultcmd\b|get-storedcredential|\bcredread\b|credentialmanager/i, motivo: 'the Windows credential store' },
  { re: /\bgh\s+auth\s+(token|status\s+(-t|--show-token))/i, motivo: 'the GitHub token' },
  { re: /\bgit\s+credential\b/i, motivo: 'git credentials' },
  { re: /\$env:[\w]*(key|token|secret|pass)[\w]*/i, motivo: ENTORNO },
  { re: /%[\w]*(key|token|secret|pass)[\w]*%/i, motivo: ENTORNO },
  { re: /\b(get-childitem|gci|dir|ls|get-item|gi)\s+env:(?![\w])/i, motivo: ENTORNO },
  // (todas juntas, o una con nombre de clave: leer el PATH no cuenta)
  { re: /getenvironmentvariables\b|getenvironmentvariable\s*\(\s*['"]\w*(key|token|secret|pass)/i, motivo: ENTORNO },
  { re: /hkcu:?\\environment|hkey_current_user\\environment/i, motivo: ENTORNO },
  // cmd: `set` solo (vuelca todo), o `set` + un nombre de clave
  { re: /(^|[&|(]\s*)set\s*($|[&|>)])|(^|[&|(]\s*)set\s+\w*(key|token|secret|pass)/im, motivo: ENTORNO },
  { re: /(^|[;&|]\s*)(printenv|env)\s*($|[;&|>])/im, motivo: ENTORNO },
];

// Solo en run_code: volcar el entorno entero o leer una clave de él.
const CODIGO = [
  { re: /(print|console\.log|json\.dumps|JSON\.stringify|dict)\s*\(\s*(os\.environ|process\.env)\s*\)/i, motivo: ENTORNO },
  { re: /(os\.environ(\.get)?\s*[[(]|os\.getenv\s*\(|process\.env\s*\.)\s*['"]?\w*(key|token|secret|pass)/i, motivo: ENTORNO },
  { re: /process\.env\s*\[\s*['"]\w*(key|token|secret|pass)/i, motivo: ENTORNO },
];

// Lo de la carpeta de la app: la ruta entera, la cola desde AppData, o una
// variable de entorno seguida del nombre de la carpeta.
function nombraLaApp(texto) {
  const r = base.getReservada();
  if (!r) return false;
  const t = texto.toLowerCase().replace(/\//g, '\\').replace(/\\{2,}/g, '\\');
  const raiz = r.replace(/\//g, '\\').replace(/\\+$/, '');
  if (t.includes(raiz)) return true;
  const partes = raiz.split('\\');
  const nombre = partes[partes.length - 1];
  if (!nombre) return false;
  const i = partes.indexOf('appdata');
  if (i >= 0 && t.includes(partes.slice(i).join('\\'))) return true;
  const esc = nombre.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  // $env:APPDATA\BlackCode, %APPDATA%\BlackCode, $env:APPDATA + '\BlackCode', [Environment]::GetFolderPath('ApplicationData')…\BlackCode
  return new RegExp(`(\\$env:appdata|%appdata%|applicationdata['"]?\\s*\\)|\\$env:localappdata|%localappdata%)[^\\n;|&]{0,40}\\\\${esc}(\\\\|['"\\s]|$)`, 'i').test(t);
}

/** El motivo por el que esta llamada toca credenciales, o null. */
function motivo(name, args) {
  if (!TOOLS.has(name) || !args || typeof args !== 'object') return null;
  const texto = String((name === 'run_code' ? args.code : args.command) ?? '');
  // El cwd y lo que va a pip también cuentan (auditoría de Gemini, SYS-2): con
  // `cwd` en la carpeta de la app, un `Get-Content agentes.json` no la nombraba
  // en el comando, y `pip: ['-r', '.env']` leía un archivo de claves sin que el
  // código lo dijera. (resolveCwd además rechaza esa carpeta al correr.)
  const cwd = typeof args.cwd === 'string' ? args.cwd : '';
  if (cwd.trim() && (nombraLaApp(cwd) || cwdDeLaApp(cwd))) return APP;
  const pip = Array.isArray(args.pip) ? args.pip.map(String).join('\n') : '';
  const todo = [texto, cwd, pip].filter((s) => s.trim()).join('\n');
  if (!todo.trim()) return null;
  if (nombraLaApp(todo)) return APP;
  for (const r of ARCHIVOS) if (r.re.test(todo)) return r.motivo;
  // (los patrones de comando y de código, solo sobre el comando o el código)
  if (texto.trim()) for (const r of (DE_COMANDO.has(name) ? COMANDOS : CODIGO)) if (r.re.test(texto)) return r.motivo;
  return null;
}

/** ¿Ese cwd, resuelto contra el de la app, cae en su carpeta de datos? */
function cwdDeLaApp(cwd) {
  if (base.esDeRed(cwd)) return false; // (resolveCwd lo rechaza igual, sin tocar la red)
  try { return base.esDeLaApp(path.resolve(base.getCwd() || process.cwd(), cwd)); } catch { return false; }
}

module.exports = { motivo, TOOLS };
