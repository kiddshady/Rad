'use strict';

// Un servidor MCP que NO se va cuando le cierran la entrada (como los que abren
// un puerto o tienen un temporizador). Para test-blackcode-mcp.mjs: anota su pid
// en el archivo que le digan, así se comprueba que al cerrar no quede vivo. Con
// «mudo» no contesta el saludo: queda conectando.

const fs = require('node:fs');

fs.writeFileSync(process.argv[2], String(process.pid));
setInterval(() => {}, 1000);
let resto = '';
process.stdin.on('data', (d) => {
  resto += d;
  for (let i; (i = resto.indexOf('\n')) >= 0;) {
    const m = JSON.parse(resto.slice(0, i));
    resto = resto.slice(i + 1);
    if (m.id === undefined || process.argv[3] === 'mudo') continue;
    const result = m.method === 'initialize'
      ? { protocolVersion: m.params.protocolVersion, capabilities: { tools: {} }, serverInfo: { name: 'terco', version: '1' } }
      : { tools: [] };
    process.stdout.write(`${JSON.stringify({ jsonrpc: '2.0', id: m.id, result })}\n`);
  }
});
