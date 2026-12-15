// Descarga los resultados de los tres equipos y los guarda en datos/<id>.json.
// Uso: node scripts/actualizar.mjs          -> solo la temporada en curso (lo que corre a diario)
//      node scripts/actualizar.mjs --todo   -> las últimas 15 temporadas (o si falta el archivo)
// Fuentes públicas sin clave: ESPN (NBA, LaLiga) y statsapi.mlb.com (LIDOM).
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";

const ANIOS = 15;
const hoy = new Date();
const anio = hoy.getUTCFullYear();
const mes = hoy.getUTCMonth() + 1;

const etiqueta = (inicio) => `${inicio}-${String((inicio + 1) % 100).padStart(2, "0")}`;

async function json(url) {
  const r = await fetch(url, { headers: { "user-agent": "marcadores-deportivos" } });
  if (!r.ok) throw new Error(`${r.status} en ${url}`); // falla entera: nunca se sobrescriben datos buenos con vacíos
  return r.json();
}

// Los datos vienen de fuera: solo pasan valores simples con forma conocida.
function juego(fecha, rival, local, nuestro, suyo, fase) {
  const n = Number(nuestro), s = Number(suyo);
  if (!/^\d{4}-\d{2}-\d{2}/.test(fecha) || !Number.isFinite(n) || !Number.isFinite(s)) return null;
  return { fecha: fecha.slice(0, 10), rival: String(rival).slice(0, 60), local: !!local, nuestro: n, suyo: s, fase };
}

async function espn(ruta, idEquipo, temporadaApi, tipos) {
  const juegos = [];
  for (const tipo of tipos) {
    const extra = tipo ? `&seasontype=${tipo}` : "";
    const datos = await json(`https://site.api.espn.com/apis/site/v2/sports/${ruta}/teams/${idEquipo}/schedule?season=${temporadaApi}${extra}`);
    for (const e of datos.events ?? []) {
      const c = e.competitions?.[0];
      if (!c?.status?.type?.completed) continue;
      const yo = c.competitors.find((x) => x.team?.id === String(idEquipo));
      const otro = c.competitors.find((x) => x !== yo);
      if (!yo || !otro) continue;
      const pts = (x) => x.score?.value ?? x.score;
      // ESPN da la hora en UTC: un juego nocturno caería al día siguiente.
      const fecha = new Date(e.date).toLocaleDateString("en-CA", { timeZone: "America/Santo_Domingo" });
      const j = juego(fecha, otro.team.displayName, yo.homeAway === "home", pts(yo), pts(otro),
        tipo === 3 ? "Playoffs" : "Regular");
      if (j) juegos.push(j);
    }
  }
  return juegos;
}

async function lidom(inicio) {
  const datos = await json(`https://statsapi.mlb.com/api/v1/schedule?sportId=17&teamId=671&season=${inicio}&gameType=R,D,L,F,W`);
  const juegos = [];
  for (const g of (datos.dates ?? []).flatMap((d) => d.games)) {
    if (g.status?.abstractGameState !== "Final") continue;
    const local = g.teams.home.team.id === 671;
    const [yo, otro] = local ? [g.teams.home, g.teams.away] : [g.teams.away, g.teams.home];
    const j = juego(g.officialDate, otro.team.name, local, yo.score, otro.score, g.gameType === "R" ? "Regular" : "Postemporada");
    if (j) juegos.push(j);
  }
  return juegos;
}

// inicio = año en que arranca la temporada en curso para cada liga.
const EQUIPOS = [
  { id: "escogido", nombre: "Leones del Escogido", liga: "LIDOM", inicio: mes >= 9 ? anio : anio - 1,
    bajar: (i) => lidom(i) },
  { id: "barcelona", nombre: "FC Barcelona", liga: "LaLiga", inicio: mes >= 7 ? anio : anio - 1,
    bajar: (i) => espn("soccer/esp.1", 83, i, [null]) },
  { id: "sixers", nombre: "Philadelphia 76ers", liga: "NBA", inicio: mes >= 9 ? anio : anio - 1,
    bajar: (i) => espn("basketball/nba", 20, i + 1, [2, 3]) },
];

const todo = process.argv.includes("--todo");
await mkdir("datos", { recursive: true });
for (const eq of EQUIPOS) {
  const archivo = `datos/${eq.id}.json`;
  let previo = null;
  try { previo = JSON.parse(await readFile(archivo, "utf8")); } catch { /* primera vez */ }
  const temporadas = { ...(previo?.temporadas ?? {}) };
  const desde = todo || !previo ? eq.inicio - ANIOS : eq.inicio;
  for (let i = desde; i <= eq.inicio; i++) {
    const juegos = (await eq.bajar(i)).sort((a, b) => b.fecha.localeCompare(a.fecha));
    if (juegos.length) temporadas[etiqueta(i)] = juegos;
  }
  for (const t of Object.keys(temporadas)) if (Number(t.slice(0, 4)) < eq.inicio - ANIOS) delete temporadas[t];
  const salida = { equipo: eq.nombre, liga: eq.liga, actualizado: hoy.toISOString().slice(0, 10), temporadas };
  await writeFile(`${archivo}.tmp`, JSON.stringify(salida));
  await rename(`${archivo}.tmp`, archivo);
  console.log(eq.id, Object.keys(temporadas).length, "temporadas");
}
