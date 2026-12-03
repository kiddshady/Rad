// Krums · markdown → nodos (sin innerHTML), lo justo para los informes de los
// domingos: títulos, párrafos, listas, tablas, citas, código, separadores,
// negrita, cursiva, código en línea y links (se abren en el navegador).

function enLinea(texto) {
  const frag = document.createDocumentFragment();
  const re = /(\*\*([^*]+)\*\*|`([^`]+)`|\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)|\*([^*\s][^*]*)\*|_([^_\s][^_]*)_)/g;
  let ultimo = 0;
  for (const m of texto.matchAll(re)) {
    if (m.index > ultimo) frag.append(texto.slice(ultimo, m.index));
    let n;
    if (m[2] != null) { n = document.createElement('strong'); n.append(enLinea(m[2])); }
    else if (m[3] != null) { n = document.createElement('code'); n.textContent = m[3]; }
    else if (m[4] != null) {
      n = document.createElement('a');
      n.href = m[5];
      n.textContent = m[4];
      n.setAttribute('data-rad-tip', m[5]);
      n.addEventListener('click', (e) => { e.preventDefault(); window.rad.openExternal(m[5]); });
    } else { n = document.createElement('em'); n.textContent = m[6] ?? m[7]; }
    frag.append(n);
    ultimo = m.index + m[0].length;
  }
  if (ultimo < texto.length) frag.append(texto.slice(ultimo));
  return frag;
}

const celdas = (l) => l.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim());

export function markdown(texto) {
  const raiz = document.createElement('div');
  raiz.className = 'kr-md';
  const lineas = String(texto).replace(/\r/g, '').split('\n');
  for (let i = 0; i < lineas.length;) {
    const l = lineas[i];
    if (!l.trim()) { i++; continue; }
    let m;
    if (l.startsWith('```')) {
      const pre = document.createElement('pre');
      const cod = [];
      for (i++; i < lineas.length && !lineas[i].startsWith('```'); i++) cod.push(lineas[i]);
      i++;
      pre.textContent = cod.join('\n');
      raiz.append(pre);
    } else if ((m = l.match(/^(#{1,4})\s+(.*)$/))) {
      const t = document.createElement(`h${Math.min(4, m[1].length + 1)}`);
      t.append(enLinea(m[2]));
      raiz.append(t);
      i++;
    } else if (/^(-{3,}|\*{3,})\s*$/.test(l)) {
      raiz.append(document.createElement('hr'));
      i++;
    } else if (l.trim().startsWith('|') && /^\s*\|?\s*:?-{2,}/.test(lineas[i + 1] ?? '')) {
      const tabla = document.createElement('table');
      const cab = document.createElement('tr');
      for (const c of celdas(l)) { const th = document.createElement('th'); th.append(enLinea(c)); cab.append(th); }
      const thead = document.createElement('thead');
      thead.append(cab);
      const tbody = document.createElement('tbody');
      for (i += 2; i < lineas.length && lineas[i].trim().startsWith('|'); i++) {
        const tr = document.createElement('tr');
        for (const c of celdas(lineas[i])) { const td = document.createElement('td'); td.append(enLinea(c)); tr.append(td); }
        tbody.append(tr);
      }
      tabla.append(thead, tbody);
      const envuelta = document.createElement('div');
      envuelta.className = 'kr-md-tabla';
      envuelta.append(tabla);
      raiz.append(envuelta);
    } else if (/^\s*([-*]|\d+\.)\s+/.test(l)) {
      const ordenada = /^\s*\d+\./.test(l);
      const lista = document.createElement(ordenada ? 'ol' : 'ul');
      for (; i < lineas.length && /^\s*([-*]|\d+\.)\s+/.test(lineas[i]); i++) {
        const li = document.createElement('li');
        if (/^\s{2,}/.test(lineas[i])) li.className = 'kr-md-sub';
        li.append(enLinea(lineas[i].replace(/^\s*([-*]|\d+\.)\s+/, '')));
        lista.append(li);
      }
      raiz.append(lista);
    } else if (l.startsWith('>')) {
      const cita = document.createElement('blockquote');
      const partes = [];
      for (; i < lineas.length && lineas[i].startsWith('>'); i++) partes.push(lineas[i].replace(/^>\s?/, ''));
      cita.append(enLinea(partes.join(' ')));
      raiz.append(cita);
    } else {
      const p = document.createElement('p');
      const partes = [];
      for (; i < lineas.length && lineas[i].trim() && !/^(#{1,4}\s|```|>|\s*([-*]|\d+\.)\s+|\|)/.test(lineas[i]); i++) partes.push(lineas[i].trim());
      if (!partes.length) { partes.push(l.trim()); i++; }
      p.append(enLinea(partes.join(' ')));
      raiz.append(p);
    }
  }
  return raiz;
}
