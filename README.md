## Qué es

Página estática con los resultados de los Leones del Escogido (LIDOM), el FC Barcelona (LaLiga) y los
Philadelphia 76ers (NBA), desde la temporada 2011-12 hasta la actual.

- `scripts/actualizar.mjs` (Node 20+, sin dependencias) descarga los juegos terminados de ESPN (NBA y LaLiga)
  y de statsapi.mlb.com (LIDOM) y los guarda en `datos/*.json`. Ninguna fuente pide clave.
- `.github/workflows/actualizar.yml` lo corre cada día a las 10:23 UTC y hace commit de `datos/`; Vercel redespliega.
- La página solo lee sus propios JSON y pinta con `textContent`; las cabeceras de seguridad están en `vercel.json`.

Las fuentes no son oficiales de las ligas. Ejemplo conocido: ESPN da al Barça 2011-12 un 27-8-3 (oficial: 28-7-3).

## Ejecutar en local

```powershell
node scripts/actualizar.mjs --todo   # baja las 16 temporadas; sin --todo, solo la temporada en curso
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
