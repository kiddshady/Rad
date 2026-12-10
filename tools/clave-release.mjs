// La clave privada de los releases, cifrada con una contraseña que tipea Fran.
//
// Fran eligió (10/12/2026) que la clave vaya cifrada y que la contraseña la
// tipee él en cada release: así un agente con shell en la UCX puede leer el
// archivo, pero no firmar con él.
//
// Formato del archivo (.radkey, JSON):
//   { formato: 'rad-release-key-v1', kdf: { nombre: 'scrypt', N, r, p, sal },
//     cifrado: 'aes-256-gcm', iv, tag, datos, publica }
// La privada va en PKCS#8 DER, cifrada con AES-256-GCM; la llave sale de la
// contraseña por scrypt (N = 2^17: ~0,3 s y 128 MB por intento, para que
// probar contraseñas contra una copia robada sea caro). El cifrado PEM de Node
// usa PBKDF2 con 2048 vueltas: demasiado barato. `publica` va en claro para
// saber de qué clave es sin la contraseña; el GCM la autentica (AAD).
//
// La contraseña nunca va por la línea de comandos ni se imprime: se pide en la
// terminal sin eco. RAD_RELEASE_KEY_PASS la toma del entorno (para los tests y
// para quien elija otra cosa).

import crypto from 'node:crypto';
import fs from 'node:fs';
import readline from 'node:readline';

const FORMATO = 'rad-release-key-v1';
const KDF = { nombre: 'scrypt', N: 2 ** 17, r: 8, p: 1 };
export const MINIMO = 12;

const llaveDe = (pass, kdf, sal) => crypto.scryptSync(pass.normalize('NFC'), sal, 32, { N: kdf.N, r: kdf.r, p: kdf.p, maxmem: 256 * 1024 * 1024 });
const publicaDe = (privada) => crypto.createPublicKey(privada).export({ format: 'der', type: 'spki' }).toString('base64');

/** Cifra una privada ed25519 con la contraseña. Devuelve el texto del .radkey. */
export function cifrar(privada, pass, kdf = KDF) {
  if (privada?.asymmetricKeyType !== 'ed25519') throw new Error('la clave no es ed25519');
  if (typeof pass !== 'string' || pass.length < MINIMO) throw new Error(`la contraseña tiene que tener al menos ${MINIMO} caracteres`);
  const sal = crypto.randomBytes(16);
  const iv = crypto.randomBytes(12);
  const publica = publicaDe(privada);
  const c = crypto.createCipheriv('aes-256-gcm', llaveDe(pass, kdf, sal), iv);
  c.setAAD(Buffer.from(`${FORMATO}\n${publica}`));
  const datos = Buffer.concat([c.update(privada.export({ format: 'der', type: 'pkcs8' })), c.final()]);
  return `${JSON.stringify({
    formato: FORMATO,
    kdf: { ...kdf, sal: sal.toString('base64') },
    cifrado: 'aes-256-gcm',
    iv: iv.toString('base64'),
    tag: c.getAuthTag().toString('base64'),
    datos: datos.toString('base64'),
    publica,
  }, null, 2)}\n`;
}

/** Descifra un .radkey. Con la contraseña mala tira «contraseña incorrecta». */
export function descifrar(texto, pass) {
  let j;
  try { j = JSON.parse(texto); } catch { throw new Error('el archivo de la clave no es un .radkey'); }
  if (j?.formato !== FORMATO || j.kdf?.nombre !== 'scrypt' || j.cifrado !== 'aes-256-gcm') throw new Error('el archivo de la clave no es un .radkey');
  let der;
  try {
    const d = crypto.createDecipheriv('aes-256-gcm', llaveDe(String(pass ?? ''), j.kdf, Buffer.from(j.kdf.sal, 'base64')), Buffer.from(j.iv, 'base64'));
    d.setAAD(Buffer.from(`${FORMATO}\n${j.publica}`));
    d.setAuthTag(Buffer.from(j.tag, 'base64'));
    der = Buffer.concat([d.update(Buffer.from(j.datos, 'base64')), d.final()]);
  } catch {
    throw new Error('contraseña incorrecta (o el archivo de la clave está dañado)');
  }
  const privada = crypto.createPrivateKey({ key: der, format: 'der', type: 'pkcs8' });
  if (privada.asymmetricKeyType !== 'ed25519' || publicaDe(privada) !== j.publica) throw new Error('el archivo de la clave está dañado');
  return privada;
}

/** La pública de un .radkey, sin la contraseña. */
export function publicaDelArchivo(texto) {
  try { return JSON.parse(texto)?.publica ?? null; } catch { return null; }
}

/** Pide la contraseña en la terminal, sin mostrar lo que se tipea. */
export function pedirContrasena(pregunta) {
  return new Promise((ok, mal) => {
    if (!process.stdin.isTTY) {
      mal(new Error('no hay una terminal para tipear la contraseña: correlo vos en tu terminal (o con RAD_RELEASE_KEY_PASS)'));
      return;
    }
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    let preguntando = true;
    // readline escribe cada tecla por acá: solo se deja pasar la pregunta.
    rl._writeToOutput = (s) => { if (preguntando) rl.output.write(s); };
    rl.question(pregunta, (r) => {
      rl.close();
      process.stdout.write('\n');
      ok(r);
    });
    preguntando = false;
  });
}

/** La contraseña: del entorno, o pedida en la terminal. */
export async function contrasena(pregunta) {
  return process.env.RAD_RELEASE_KEY_PASS || pedirContrasena(pregunta);
}

/** Abre la clave de RAD_RELEASE_KEY (un .radkey cifrado). */
export async function abrir(ruta) {
  if (!ruta) throw new Error('falta RAD_RELEASE_KEY: la ruta al .radkey de la clave de los releases');
  if (!fs.existsSync(ruta)) throw new Error('RAD_RELEASE_KEY apunta a un archivo que no está');
  const texto = fs.readFileSync(ruta, 'utf8');
  return descifrar(texto, await contrasena('Contraseña de la clave de los releases: '));
}
