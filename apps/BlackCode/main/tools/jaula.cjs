'use strict';

// Las jaulas: un Job Object de Windows por comando, para que cortar un
// shell_exec, un run_code o un job baje TAMBIÉN lo que lanzó por su cuenta.
//
// El problema (auditoría funcional, tools 7): taskkill /T recorre el árbol por
// el padre de cada proceso. Un `cmd /c start /b servidor` o un Start-Process
// cuyo padre ya salió queda colgando de un pid muerto, y ningún recorrido lo
// alcanza. Windows lo resuelve con los Job Objects: un proceso metido en un
// job mete ahí a todo lo que lance después, se muera quien se muera en el
// medio, y TerminateJobObject los baja a todos juntos.
//
// Node no habla con la API de Windows, así que lo hace un guardián: un
// PowerShell que compila una clase chiquita de C# (una vez por sesión de la
// app, ~1 s) y atiende pedidos de a uno por su entrada:
//   «<n> A <jaula> <pid>»  crea la jaula y mete ese proceso
//   «<n> K <jaula>»        baja todo lo que hay adentro
//   «<n> Q <jaula>»        cuántos procesos siguen vivos adentro
//   «<n> P <jaula>»        los pids de adentro, «a,b,c» («-» si no hay ninguno)
//   «<n> C <jaula>»        suelta la jaula (lo de adentro sigue corriendo)
// y contesta «<n> ok», «<n> <número>», «<n> <pids>» o «<n> err …».
// (P está para job_kill: un instalador que se relanza a sí mismo deja la app
// que abre colgando de un padre que ya no está, y el árbol por padres no la ve;
// la jaula sí. Ver jobs.cjs.)
//
// Decisiones:
//   - Las jaulas NO matan al cerrarse (sin KILL_ON_JOB_CLOSE): un comando que
//     terminó solo y abrió un programa (un Start-Process notepad) lo deja
//     abierto, como siempre. Solo Stop, el plazo o job_kill bajan la jaula.
//     Si el guardián se muere, sus jaulas se sueltan sin matar nada.
//   - El handle lo tiene el guardián, no el comando: si lo tuviera el comando,
//     al terminar se cerraría la jaula y con ella lo que dejó corriendo.
//   - Se mete al proceso apenas nace. Lo que lance en los primeros
//     milisegundos, antes de que el guardián conteste, queda afuera: para eso
//     sigue el taskkill /T de siempre, que va igual, después de la jaula.
//   - Si el guardián no arranca (sin PowerShell o sin compilador), las jaulas
//     se apagan por el resto de la sesión y queda solo el taskkill.
//   - Un pid de un `spawn` de mentira (los tests) NUNCA se manda: metería en
//     la jaula y bajaría un proceso real que tenga ese número. Por eso
//     shell.cjs y jobs.cjs la apagan cuando les cambian el spawn.

const { spawn: spawnReal } = require('node:child_process');
const sistema = require('./sistema.cjs');

const CSHARP = String.raw`
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
public static class BcJaula {
  [StructLayout(LayoutKind.Sequential)]
  struct Cuentas { public long u, k, pu, pk; public uint faltas, total, activos, terminados; }
  [DllImport("kernel32.dll", SetLastError = true)] static extern IntPtr CreateJobObject(IntPtr attr, string name);
  [DllImport("kernel32.dll", SetLastError = true)] static extern IntPtr OpenProcess(uint access, bool inherit, uint pid);
  [DllImport("kernel32.dll", SetLastError = true)] static extern bool AssignProcessToJobObject(IntPtr job, IntPtr proc);
  [DllImport("kernel32.dll", SetLastError = true)] static extern bool TerminateJobObject(IntPtr job, uint code);
  [DllImport("kernel32.dll", SetLastError = true)] static extern bool CloseHandle(IntPtr h);
  [DllImport("kernel32.dll", SetLastError = true)] static extern bool QueryInformationJobObject(IntPtr job, int clase, out Cuentas info, int largo, IntPtr devuelto);
  [DllImport("kernel32.dll", SetLastError = true, EntryPoint = "QueryInformationJobObject")] static extern bool QueryLista(IntPtr job, int clase, IntPtr info, int largo, IntPtr devuelto);
  static readonly Dictionary<string, IntPtr> jaulas = new Dictionary<string, IntPtr>();
  public static string Atender(string linea) {
    string[] p = linea.Split(' ');
    if (p.Length < 3) return "0 err args";
    try { return p[0] + " " + Hacer(p[1], p[2], p.Length > 3 ? p[3] : null); }
    catch (Exception e) { return p[0] + " err " + e.GetType().Name; }
  }
  static string Hacer(string op, string id, string extra) {
    IntPtr j;
    if (op == "A") {
      uint pid;
      if (!uint.TryParse(extra, out pid) || jaulas.ContainsKey(id)) return "err args";
      IntPtr proc = OpenProcess(0x0101, false, pid); // PROCESS_SET_QUOTA | PROCESS_TERMINATE
      if (proc == IntPtr.Zero) return "err open " + Marshal.GetLastWin32Error();
      j = CreateJobObject(IntPtr.Zero, null);
      if (j == IntPtr.Zero) { int e0 = Marshal.GetLastWin32Error(); CloseHandle(proc); return "err job " + e0; }
      bool ok = AssignProcessToJobObject(j, proc);
      int e1 = Marshal.GetLastWin32Error();
      CloseHandle(proc);
      if (!ok) { CloseHandle(j); return "err assign " + e1; }
      jaulas[id] = j;
      return "ok";
    }
    if (op == "C") { if (jaulas.TryGetValue(id, out j)) { CloseHandle(j); jaulas.Remove(id); } return "ok"; }
    if (!jaulas.TryGetValue(id, out j)) return "err none";
    if (op == "K") return TerminateJobObject(j, 1) ? "ok" : "err kill " + Marshal.GetLastWin32Error();
    if (op == "Q") {
      Cuentas c;
      if (!QueryInformationJobObject(j, 1, out c, Marshal.SizeOf(typeof(Cuentas)), IntPtr.Zero)) return "err query " + Marshal.GetLastWin32Error();
      return c.activos.ToString();
    }
    if (op == "P") {
      // JOBOBJECT_BASIC_PROCESS_ID_LIST: dos uint y después los pids (ULONG_PTR)
      int tope = 1024, largo = 8 + tope * IntPtr.Size;
      IntPtr buf = Marshal.AllocHGlobal(largo);
      try {
        if (!QueryLista(j, 3, buf, largo, IntPtr.Zero)) return "err list " + Marshal.GetLastWin32Error();
        int n = Marshal.ReadInt32(buf, 4);
        if (n == 0) return "-";
        string[] pids = new string[n];
        for (int i = 0; i < n; i++) pids[i] = Marshal.ReadIntPtr(buf, 8 + i * IntPtr.Size).ToInt64().ToString();
        return string.Join(",", pids);
      } finally { Marshal.FreeHGlobal(buf); }
    }
    return "err op";
  }
}`;

const SCRIPT = `$ErrorActionPreference = 'Stop'
Add-Type -TypeDefinition @'
${CSHARP}
'@
[Console]::Out.WriteLine('listo')
[Console]::Out.Flush()
while ($true) {
  $l = [Console]::In.ReadLine()
  if ($null -eq $l) { break }
  [Console]::Out.WriteLine([BcJaula]::Atender($l))
  [Console]::Out.Flush()
}
`;

const PLAZO_ARRANQUE_MS = 20000;
const PLAZO_PEDIDO_MS = 5000;

/**
 * Un juego de jaulas con su guardián. `spawn` es para los tests del guardián
 * mismo; `plataforma` fuera de win32 = sin jaulas.
 */
function crearJaulas({ spawn = spawnReal, plataforma = process.platform } = {}) {
  let guardian = null;
  let apagada = plataforma !== 'win32';
  let serie = 0;
  let jaulas = 0;

  function arrancar() {
    if (guardian || apagada) return guardian;
    let proc;
    try {
      proc = spawn(sistema.powershell51(), ['-NoLogo', '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', Buffer.from(SCRIPT, 'utf16le').toString('base64')],
        { windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] });
    } catch { apagada = true; return null; }
    const g = { proc, pendientes: new Map(), resto: '', arranco: false };
    let avisar;
    g.listo = new Promise((r) => { avisar = r; });
    const morir = () => {
      if (guardian === g) guardian = null;
      clearTimeout(plazo);
      // (uno que se murió sin llegar a arrancar no se reintenta: falta algo)
      if (!g.arranco) apagada = true;
      avisar(false);
      for (const p of g.pendientes.values()) p('err gone');
      g.pendientes.clear();
      try { proc.kill(); } catch { /* ya salió */ }
    };
    const plazo = setTimeout(morir, PLAZO_ARRANQUE_MS);
    proc.stdout.setEncoding('utf8');
    proc.stdout.on('data', (d) => {
      g.resto += d;
      let i;
      while ((i = g.resto.indexOf('\n')) >= 0) {
        const linea = g.resto.slice(0, i).replace(/\r$/, '');
        g.resto = g.resto.slice(i + 1);
        if (linea === 'listo') { g.arranco = true; clearTimeout(plazo); avisar(true); continue; }
        const sp = linea.indexOf(' ');
        const p = g.pendientes.get(Number(linea.slice(0, sp)));
        if (p) { g.pendientes.delete(Number(linea.slice(0, sp))); p(linea.slice(sp + 1)); }
      }
    });
    proc.stderr.on('data', () => { /* lo que diga el compilador no le sirve a nadie */ });
    proc.stdin.on('error', () => { /* se murió: lo avisa 'exit' */ });
    proc.on('error', morir);
    proc.on('exit', morir);
    // el guardián no mantiene viva a la app (ni a un test)
    for (const s of [proc, proc.stdin, proc.stdout, proc.stderr]) s?.unref?.();
    guardian = g;
    return g;
  }

  async function pedir(op, id, extra) {
    const g = arrancar();
    if (!g || !(await g.listo) || guardian !== g) return 'err off';
    const n = ++serie;
    return new Promise((resolve) => {
      const t = setTimeout(() => { g.pendientes.delete(n); resolve('err timeout'); }, PLAZO_PEDIDO_MS);
      g.pendientes.set(n, (r) => { clearTimeout(t); resolve(r); });
      try { g.proc.stdin.write(`${n} ${op} ${id}${extra == null ? '' : ` ${extra}`}\n`); } catch { g.pendientes.delete(n); clearTimeout(t); resolve('err gone'); }
    });
  }

  /**
   * Mete a ese hijo en una jaula nueva. Devuelve null si no hay jaulas, o
   * { dentro, matar(), vivos(), soltar() }:
   *   dentro   Promise<boolean>: si quedó adentro
   *   matar()  baja todo lo de adentro; Promise<boolean>
   *   vivos()  cuántos siguen vivos adentro; Promise<number|null>
   *   pids()   los pids de adentro; Promise<number[]|null>
   *   soltar() la suelta sin matar a nadie (el comando terminó)
   */
  function encerrar(child) {
    if (apagada || !child || !Number.isInteger(child.pid) || child.pid <= 4) return null;
    if (child.exitCode != null || child.signalCode != null) return null;
    const id = `j${++jaulas}`;
    const dentro = pedir('A', id, child.pid).then((r) => r === 'ok');
    let suelta = false;
    return {
      id,
      dentro,
      async matar() { if (suelta || !(await dentro)) return false; return (await pedir('K', id)) === 'ok'; },
      async vivos() { if (!(await dentro)) return null; const r = await pedir('Q', id); return /^\d+$/.test(r) ? Number(r) : null; },
      async pids() {
        if (suelta || !(await dentro)) return null;
        const r = await pedir('P', id);
        if (r === '-') return [];
        return /^\d+(,\d+)*$/.test(r) ? r.split(',').map(Number) : null;
      },
      soltar() { if (suelta) return; suelta = true; dentro.then((ok) => { if (ok) pedir('C', id); }); },
    };
  }

  return {
    encerrar,
    /** Arranca el guardián de antemano: el primer comando no espera a que compile. */
    calentar() { arrancar(); return guardian ? guardian.listo : Promise.resolve(false); },
    /** Si hay jaulas en esta sesión (false también si el guardián no pudo arrancar). */
    activa: () => !apagada,
    /** Cierra el guardián (sus jaulas se sueltan sin matar). Para los tests. */
    cerrar() { const g = guardian; guardian = null; try { g?.proc.stdin.end(); } catch { /* ya salió */ } },
  };
}

// Las de la app: una sola, compartida por shell.cjs, code.cjs y jobs.cjs.
const jaulas = crearJaulas();

module.exports = { crearJaulas, jaulas, SCRIPT };
