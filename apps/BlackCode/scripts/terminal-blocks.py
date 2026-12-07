"""
Genera renderer/vendor/terminal-blocks/blocks.woff2: los bloques (█ ▛ ▜) y los
marcos (│ ┌ ─) de la terminal, a la medida de la celda de Roboto Mono.

    python apps/BlackCode/scripts/terminal-blocks.py <ntx-blocks-roboto.ttf>

(necesita fontTools y brotli). Parte de la fuente de NTX, que explica de dónde
salen los dibujos: scripts/make-blocks.py de ese repo. Lo único que cambia acá es
cuánto asoma cada bloque fuera de su celda para pisarse con el vecino. La de NTX
asoma 0,024 em, que le alcanza a 13,5 px; a 11, el tamaño que tenía esta terminal, son
0,26 px y quedaban costuras. Para que un borde que cae en medio píxel quede
tapado hace falta asomar medio píxel: a los costados, 0,05 em. Arriba y abajo va
más, porque ahí además se redondea el alto del renglón, y lo que sobra lo
recorta el propio renglón. Los cortes de adentro (la mitad de ▐, los cuadrantes)
no se tocan.
"""

import sys
from pathlib import Path

from fontTools.ttLib import TTFont

COSTADO = 0.05
ALTO = 0.1
BLOQUES = [c for c in range(0x2580, 0x25A0) if c not in (0x2591, 0x2592, 0x2593)]
DESTINO = Path(__file__).resolve().parent.parent / 'renderer' / 'vendor' / 'terminal-blocks' / 'blocks.woff2'

font = TTFont(sys.argv[1])
em = font['head'].unitsPerEm
ascent, descent = font['hhea'].ascent, font['hhea'].descent
ex, ey = round(COSTADO * em), round(ALTO * em)
glyf, cmap = font['glyf'], font.getBestCmap()
for nombre in {cmap[c] for c in BLOQUES}:
    glifo = glyf[nombre]
    avance = font['hmtx'][nombre][0]
    for i, (x, y) in enumerate(glifo.coordinates):
        x = -ex if x <= 0 else avance + ex if x >= avance else x
        y = descent - ey if y <= descent else ascent + ey if y >= ascent else y
        glifo.coordinates[i] = (x, y)
    glifo.recalcBounds(glyf)
    font['hmtx'][nombre] = (avance, glifo.xMin)  # el rasterizador ubica con esto, no con el contorno
for registro in font['name'].names:
    if registro.nameID in (1, 4, 16):
        registro.string = 'BlackCode Blocks'
    elif registro.nameID == 6:
        registro.string = 'BlackCodeBlocks-Regular'
font.flavor = 'woff2'
font.save(DESTINO)
print(f'{DESTINO.name}: {len(cmap)} caracteres, asoman {ex} a los costados y {ey} arriba y abajo (em {em})')
