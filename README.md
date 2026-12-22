## Qué es

Página estática con los resultados y la **posición en la tabla** de los Leones del Escogido, el FC Barcelona y los
Philadelphia 76ers, en cada competición donde juegan, desde la temporada 2011-12 hasta la actual:

| Equipo | Competiciones |
|---|---|
| Escogido | LIDOM (temporada regular, Round Robin, Serie final) y Serie del Caribe cuando fue campeón |
| Barça | LaLiga, Champions League, Copa del Rey, Supercopa de España, Supercopa de Europa, Mundial de Clubes, Europa League |
| 76ers | Temporada regular (Este), NBA Cup, Play-In, Playoffs |

- En «Elegir equipos» se marca cualquiera de los de LIDOM, LaLiga y la NBA (`datos/equipos.json`); la elección se guarda en el
  navegador. Los tres de la tabla tienen historial desde 2011-12; los demás, la temporada actual y la anterior
  (`--todo` baja el resto).
- `scripts/actualizar.mjs` (Node 20+, sin dependencias) descarga juegos, tablas y rondas de ESPN (NBA y fútbol) y de
  statsapi.mlb.com (LIDOM y Serie del Caribe), y escribe `datos/*.json`. Ninguna fuente pide clave.
- `.github/workflows/actualizar.yml` lo corre cada hora, en el minuto 23 (rehace la temporada actual en las competiciones donde juega cada equipo; la anterior
  y el resto de competiciones, una vez al día) y hace
  commit de `datos/`; Vercel redespliega. Si falla un equipo, se conservan sus datos anteriores y se guardan los demás.
- Arriba sale el próximo juego de cada equipo (hora de RD) y cada tabla tiene «Ver detalles» con estadísticas del deporte.
- La página solo lee sus propios JSON y pinta con `textContent`; las cabeceras de seguridad están en `vercel.json`.

Las fuentes no son oficiales de las ligas y alguna cifra puede diferir: ESPN da al Barça 2011-12 un 27-8-3 (oficial:
28-7-3). La tabla de la Serie del Caribe se calcula con los juegos de la fase de grupos (en 2012 y 2013 la fuente no
etiqueta las fases); la del Round Robin de la LIDOM también, con desempate por el juego de desempate si lo hubo. La NBA
Cup no tiene tabla de grupo: solo el récord del equipo.

## Ejecutar en local

```powershell
node scripts/actualizar.mjs --todo   # baja las 16 temporadas; sin --todo, la actual y la anterior
node --test scripts/                 # pruebas, sin red
npx serve .                          # o cualquier servidor estático
```

<!-- publicar-github:inicio (bloque generado; escribe tus notas fuera de él) -->
## Ficha técnica (generada)

## Stack y arquitectura

- CSS: 1 archivo(s)
- HTML: 1 archivo(s)
- JavaScript: 1 archivo(s)

## Estructura principal

```text
.github/
  dependabot.yml
  workflows/
datos/
  barcelona.json
  escogido.json
  sixers.json
DOCS/
  DECISIONES_Y_DESARROLLO.md
scripts/
  actualizar.mjs
.gitignore
app.js
estilos.css
index.html
README.md
vercel.json
```

## Requisitos

_Pendiente de revisión: no hay evidencia suficiente en el repositorio._

## Instalación y ejecución

_Pendiente de revisión: no hay evidencia suficiente en el repositorio._

## Estado actual

- Versión: sin tags
- Rama: main
- Historia del desarrollo: [DOCS/DECISIONES_Y_DESARROLLO.md](DOCS/DECISIONES_Y_DESARROLLO.md)
<!-- publicar-github:fin -->
