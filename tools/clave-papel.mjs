// La clave de los releases en papel: el .radkey (ya cifrado) en renglones que
// se pueden tipear de vuelta, y en un QR.
//
// La hoja lleva la clave CIFRADA: sin la contraseña no sirve. La contraseña
// va en otro papel y en otro lugar.
//
// Lo que entra en la hoja (formato 1, 144 bytes):
//   1  versión (1)        1  log2(N) de scrypt     1  r     1  p
//   16 sal                12 iv                    16 tag de GCM
//   48 la privada cifrada (PKCS#8 DER de ed25519: siempre 48)
//   44 la pública (SPKI DER de ed25519: siempre 44)
//   4  control de todo (sha256)
// En base32 (A-Z y 2-7: sin 0/O ni 1/I que se confundan, y el modo
// alfanumérico de un QR lo lleva entero) son 231 caracteres: 8 renglones de 30
// (el último más corto), cada uno con 2 caracteres de control propios, para
// saber cuál quedó mal tipeado.

import crypto from 'node:crypto';

const VERSION = 1;
const ALFABETO = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const POR_RENGLON = 30;
export const PREFIJO = 'RADKEY1:';
const LARGOS = { sal: 16, iv: 12, tag: 16, datos: 48, publica: 44 };

const b64 = (s) => Buffer.from(s, 'base64');
const sha = (buf) => crypto.createHash('sha256').update(buf).digest();

export function base32(buf) {
  let bits = 0;
  let valor = 0;
  let out = '';
  for (const byte of buf) {
    valor = (valor << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      out += ALFABETO[(valor >>> (bits - 5)) & 31];
      bits -= 5;
    }
    valor &= (1 << bits) - 1;
  }
  if (bits > 0) out += ALFABETO[(valor << (5 - bits)) & 31];
  return out;
}

export function desdeBase32(texto) {
  let bits = 0;
  let valor = 0;
  const out = [];
  for (const c of texto) {
    const i = ALFABETO.indexOf(c);
    if (i < 0) throw new Error(`«${c}» no es un carácter de la hoja`);
    valor = (valor << 5) | i;
    bits += 5;
    if (bits >= 8) {
      out.push((valor >>> (bits - 8)) & 255);
      bits -= 8;
    }
    valor &= (1 << bits) - 1;
  }
  return Buffer.from(out);
}

/** Lo que se tipea: mayúsculas, sin espacios ni guiones, 0→O y 1→I. */
export const normalizar = (s) => String(s).toUpperCase().replace(/[\s\-_.|]/g, '').replace(/0/g, 'O').replace(/1/g, 'I').replace(/8/g, 'B');

const controlDe = (n, texto) => base32(sha(Buffer.from(`${n}:${texto}`))).slice(0, 2);

/** El .radkey (texto) a lo que va en la hoja. */
export function aPapel(radkey) {
  const j = JSON.parse(radkey);
  if (j?.formato !== 'rad-release-key-v1' || j.kdf?.nombre !== 'scrypt' || j.cifrado !== 'aes-256-gcm') throw new Error('no es un .radkey');
  const logN = Math.log2(j.kdf.N);
  if (!Number.isInteger(logN) || logN < 1 || logN > 30 || j.kdf.r > 255 || j.kdf.p > 255) throw new Error('parámetros de scrypt que no entran en la hoja');
  const partes = { sal: b64(j.kdf.sal), iv: b64(j.iv), tag: b64(j.tag), datos: b64(j.datos), publica: b64(j.publica) };
  for (const [k, largo] of Object.entries(LARGOS)) if (partes[k].length !== largo) throw new Error(`${k} mide ${partes[k].length} bytes, se esperaban ${largo}`);
  const cuerpo = Buffer.concat([Buffer.from([VERSION, logN, j.kdf.r, j.kdf.p]), partes.sal, partes.iv, partes.tag, partes.datos, partes.publica]);
  const bytes = Buffer.concat([cuerpo, sha(cuerpo).subarray(0, 4)]);
  const codigo = base32(bytes);
  const renglones = [];
  for (let i = 0; i < codigo.length; i += POR_RENGLON) {
    const n = renglones.length + 1;
    const texto = codigo.slice(i, i + POR_RENGLON);
    renglones.push({ n, texto, control: controlDe(n, texto) });
  }
  return { codigo, qr: PREFIJO + codigo, renglones, publica: j.publica };
}

/** Un renglón para leer: de a 5, con su número y su control. */
// (el último es más corto: se rellena para que su control quede en la columna)
export const renglonImpreso = ({ n, texto, control }) => `${String(n).padStart(2)}  ${texto.match(/.{1,5}/g).join(' ').padEnd(POR_RENGLON + POR_RENGLON / 5 - 1)}  · ${control}`;

/**
 * De la hoja al .radkey. Acepta el texto del QR (RADKEY1:…), o los renglones
 * tipeados como en la hoja (con o sin número y control). Si un renglón trae su
 * control y no coincide, lo dice con su número.
 */
export function dePapel(entrada) {
  const texto = String(entrada).trim();
  let codigo;
  const qr = texto.replace(/\s+/g, '').toUpperCase();
  if (qr.startsWith(PREFIJO)) {
    codigo = normalizar(qr.slice(PREFIJO.length));
  } else {
    const malos = [];
    const partes = [];
    for (const linea of texto.split(/\r?\n/).map((l) => l.trim()).filter(Boolean)) {
      // «3  ABCDE FGHIJ …  · XY», o el renglón pelado.
      // (el número tiene 1 o 2 cifras: un grupo de 5 de la hoja puede ser
      // todo cifras, pero nunca 1 o 2 seguidas de un espacio)
      const m = linea.match(/^(\d{1,2})\s+(.*?)\s*(?:[·|:]\s*([A-Za-z2-7]{2}))?$/);
      if (m && m[3]) {
        const n = Number(m[1]);
        const t = normalizar(m[2]);
        if (controlDe(n, t) !== normalizar(m[3])) malos.push(n);
        partes.push(t);
      } else {
        partes.push(normalizar(m ? m[2] : linea));
      }
    }
    if (malos.length) throw new Error(`no coincide el control del renglón ${malos.join(', ')}: revisalo letra por letra`);
    codigo = partes.join('');
  }
  const bytes = desdeBase32(codigo);
  if (bytes.length < 144) throw new Error(`faltan caracteres: la hoja trae ${codigo.length} y son 231`);
  const cuerpo = bytes.subarray(0, 140);
  if (!sha(cuerpo).subarray(0, 4).equals(bytes.subarray(140, 144))) throw new Error('el control general no coincide: algún renglón está mal (o falta uno)');
  if (cuerpo[0] !== VERSION) throw new Error(`hoja de una versión que no conozco (${cuerpo[0]})`);
  let i = 4;
  const toma = (n) => { const b = cuerpo.subarray(i, i + n); i += n; return b.toString('base64'); };
  const sal = toma(LARGOS.sal);
  const iv = toma(LARGOS.iv);
  const tag = toma(LARGOS.tag);
  const datos = toma(LARGOS.datos);
  const publica = toma(LARGOS.publica);
  return `${JSON.stringify({
    formato: 'rad-release-key-v1',
    kdf: { nombre: 'scrypt', N: 2 ** cuerpo[1], r: cuerpo[2], p: cuerpo[3], sal },
    cifrado: 'aes-256-gcm',
    iv, tag, datos, publica,
  }, null, 2)}\n`;
}

/** ¿Dos .radkey son la misma clave cifrada? (el orden de los campos no importa) */
export function mismaClave(a, b) {
  const x = JSON.parse(a);
  const y = JSON.parse(b);
  return ['iv', 'tag', 'datos', 'publica'].every((k) => x[k] === y[k]) && x.kdf.sal === y.kdf.sal && x.kdf.N === y.kdf.N && x.kdf.r === y.kdf.r && x.kdf.p === y.kdf.p;
}
