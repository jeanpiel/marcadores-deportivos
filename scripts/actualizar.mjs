// Descarga resultados, tablas y rondas de los tres equipos y los guarda en datos/<id>.json.
// Uso: node scripts/actualizar.mjs          -> solo la temporada en curso (lo que corre a diario)
//      node scripts/actualizar.mjs --todo   -> las últimas 15 temporadas (o si falta el archivo / tiene el formato viejo)
// Fuentes públicas sin clave: ESPN (NBA y fútbol) y statsapi.mlb.com (LIDOM y Serie del Caribe).
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

const ANIOS = 15;
const MLB = "https://statsapi.mlb.com/api/v1";
const ESPN = "https://site.api.espn.com/apis";
const RD_SERIE_DEL_CARIBE = 1191; // la selección que juega la Serie es el campeón de la LIDOM

// ---------------------------------------------------------------------------
// Funciones puras (probadas en actualizar.test.mjs)
// ---------------------------------------------------------------------------

const num = (x) => (x === null || x === undefined || x === "" || !Number.isFinite(+x) ? null : +x);
const limpiar = (s) => String(s ?? "").trim().slice(0, 60);
export const etiqueta = (inicio) => `${inicio}-${String((inicio + 1) % 100).padStart(2, "0")}`;

const RONDAS = [
  [/group|grupos/i, "Fase de grupos"], [/league phase/i, "Fase liga"], [/play-?offs?/i, "Play-off"],
  [/quarter/i, "Cuartos de final"], [/semi/i, "Semifinales"], [/third place|3rd place/i, "Tercer puesto"],
  [/(1st|first) round/i, "Primera ronda"], [/(2nd|second) round/i, "Segunda ronda"],
  [/(3rd|third) round/i, "Tercera ronda"], [/^final/i, "Final"],
];

export function traducirRonda(texto, estricto = false) {
  const t = String(texto ?? "").trim();
  const r = t.match(/round of (\d+)/i);
  if (r) return { 16: "Octavos de final", 32: "Dieciseisavos de final" }[r[1]] ?? `Ronda de ${r[1]}`;
  for (const [re, es] of RONDAS) if (re.test(t)) return es;
  return estricto ? "" : limpiar(t); // estricto: una nota libre ("2nd Leg - … on aggregate") no es una ronda
}

// Los datos vienen de fuera: solo pasan números finitos y textos recortados.
export function juego(fecha, rival, local, nuestro, suyo, fase, gano) {
  const n = num(nuestro), s = num(suyo);
  if (!/^\d{4}-\d{2}-\d{2}/.test(fecha) || n === null || s === null) return null;
  const j = { fecha: fecha.slice(0, 10), rival: limpiar(rival), local: !!local, nuestro: n, suyo: s, fase: limpiar(fase) };
  if (n === s && typeof gano === "boolean") j.gano = gano; // empate decidido en prórroga o penaltis
  return j;
}

export const ganado = (j) => j.nuestro > j.suyo || (j.nuestro === j.suyo && j.gano === true);

// juegos en orden cronológico; la última ronda jugada es hasta donde llegó
export function resumenCopa(asc) {
  const u = asc.at(-1);
  if (!u) return "";
  return u.fase === "Final" ? (ganado(u) ? "Campeón" : "Subcampeón") : u.fase;
}

// Supercopas: una final, a veces a ida y vuelta sin etiqueta de ronda (gana el global)
export function resumenFinal(asc, { cuatroEquipos = false } = {}) {
  const u = asc.at(-1);
  if (!u) return "";
  if (u.fase && u.fase !== "Final") return u.fase;
  if (cuatroEquipos && asc.length === 1 && !ganado(u)) return "Semifinales";
  const a = asc.at(-2);
  const dobles = a && a.rival === u.rival && !a.fase;
  const nuestro = u.nuestro + (dobles ? a.nuestro : 0), suyo = u.suyo + (dobles ? a.suyo : 0);
  return nuestro > suyo || (nuestro === suyo && u.gano === true) ? "Campeón" : "Subcampeón";
}

// Si la fuente no trae posición, se ordena por victorias; si la trae, se respeta.
export function numerar(filas) {
  const ok = filas.every((f) => f.pos > 0);
  const orden = [...filas].sort(ok ? (a, b) => a.pos - b.pos : (a, b) => b.g - a.g || a.p - b.p);
  return orden.map((f, i) => ({ ...f, pos: ok ? f.pos : i + 1 }));
}

// partidos: [{ a: {id, pts}, h: {id, pts}, desempate? }]. Un juego de desempate no suma al récord:
// solo decide el orden entre equipos empatados.
export function tablaDesdeJuegos(partidos, miId, nombres = new Map()) {
  const m = new Map(), gana = new Set();
  for (const { a, h, desempate } of partidos) {
    if (desempate) { gana.add(a.pts > h.pts ? `${a.id}>${h.id}` : `${h.id}>${a.id}`); continue; }
    for (const [x, y] of [[a, h], [h, a]]) {
      const f = m.get(x.id) ?? { id: x.id, pj: 0, g: 0, p: 0, cf: 0, cc: 0 };
      f.pj++; f.cf += +x.pts || 0; f.cc += +y.pts || 0;
      if (x.pts > y.pts) f.g++; else if (x.pts < y.pts) f.p++;
      m.set(x.id, f);
    }
  }
  const dif = (x, y) => (gana.has(`${x.id}>${y.id}`) ? -1 : gana.has(`${y.id}>${x.id}`) ? 1 : 0);
  return [...m.values()].sort((x, y) => y.g - x.g || x.p - y.p || dif(x, y)).map((f, i) => ({
    pos: i + 1, equipo: limpiar(nombres.get(f.id) ?? `Equipo ${f.id}`), pj: f.pj, g: f.g, p: f.p,
    d: detalles({ CF: f.cf, CC: f.cc, DIF: f.cf - f.cc }),
    ...(f.id === miId ? { yo: true } : {}),
  }));
}

const stat = (e, n) => num(e.stats?.find((s) => s.name === n)?.value);
const texto = (e, n) => e.stats?.find((s) => s.name === n)?.displayValue;

// Columnas extra de una tabla: {"Encabezado": "valor"}; las vacías no salen.
export const detalles = (o) => Object.fromEntries(
  Object.entries(o).filter(([, v]) => v !== undefined && v !== null && v !== "").map(([k, v]) => [k, limpiar(v)]));

const DETALLES_NBA = { PCT: "winPercent", JD: "gamesBehind", Local: "Home", Visita: "Road", Racha: "streak",
  "Últ. 10": "Last Ten Games", PPJ: "avgPointsFor", "PPJ rival": "avgPointsAgainst" };
const DETALLES_FUTBOL = { GF: "pointsFor", GC: "pointsAgainst", DG: "pointDifferential" };

export function proximo(fecha, rival, local, competicion, sede, sinHora) {
  if (!/^\d{4}-\d{2}-\d{2}T/.test(fecha) || Number.isNaN(Date.parse(fecha))) return null;
  return { fecha: new Date(fecha).toISOString(), rival: limpiar(rival), local: !!local, competicion: limpiar(competicion),
    sede: limpiar(sede), ...(sinHora ? { sinHora: true } : {}) };
}

// Se guardan varios: entre una actualización y otra, la página salta los que ya pasaron.
export const siguientes = (lista) => lista.filter(Boolean).sort((a, b) => a.fecha.localeCompare(b.fecha)).slice(0, 8);

// standings de ESPN -> tabla del grupo/conferencia donde está el equipo (null si no juega ahí)
export function tablaEspn(standings, idEquipo, { nba = false } = {}) {
  const id = String(idEquipo);
  const hijo = (standings.children ?? []).find((c) => c.standings?.entries?.some((e) => String(e.team?.id) === id));
  if (!hijo) return null;
  const filas = hijo.standings.entries.map((e) => {
    const g = stat(e, "wins"), p = stat(e, "losses"), emp = stat(e, "ties");
    return {
      pos: stat(e, nba ? "playoffSeed" : "rank") ?? 0, equipo: limpiar(e.team?.displayName),
      pj: stat(e, "gamesPlayed") ?? (g ?? 0) + (p ?? 0) + (emp ?? 0), g: g ?? 0,
      ...(nba || emp === null ? {} : { e: emp }), p: p ?? 0, ...(nba ? {} : { pts: stat(e, "points") ?? 0 }),
      ...(String(e.team?.id) === id ? { yo: true } : {}),
      d: detalles(Object.fromEntries(Object.entries(nba ? DETALLES_NBA : DETALLES_FUTBOL).map(([k, n]) => [k, texto(e, n)]))),
    };
  });
  return { grupo: hijo.name ?? "", filas: numerar(filas) };
}

export function etiquetaGrupo(nombre = "") {
  const g = nombre.match(/group\s+([a-z])\b/i);
  if (g) return `Grupo ${g[1].toUpperCase()}`;
  return /league phase/i.test(nombre) ? "Fase liga" : "";
}

export function posicionTexto(tabla) {
  const yo = tabla?.filas.find((f) => f.yo);
  return yo ? `${yo.pos}.º de ${tabla.filas.length}` : "";
}

export function rondaNba(titular) {
  const t = String(titular ?? "");
  if (/nba finals/i.test(t)) return "Finales de la NBA";
  if (/(1st|first) round/i.test(t)) return "Primera ronda";
  if (/semifinals/i.test(t)) return "Semifinales de conferencia";
  if (/finals/i.test(t)) return "Final de conferencia";
  return "";
}

export function faseCopaNba(titular) {
  const t = String(titular ?? "");
  return /championship/i.test(t) ? "Final" : traducirRonda(t.split(" - ")[1] ?? "");
}

// Una serie se decide al llegar a la mayoría de sus juegos; antes solo se dice cómo va.
export function resumenSerie(serie, juegos, gana, pierde) {
  const g = serie.filter(ganado).length, p = serie.length - g, meta = Math.floor(juegos / 2) + 1;
  return g >= meta ? gana : p >= meta ? pierde : `va ${g}-${p}`;
}

const ORDEN_PLAYOFFS = ["Primera ronda", "Semifinales de conferencia", "Final de conferencia", "Finales de la NBA"];

export function resumenPlayoffs(asc) {
  const llego = Math.max(...asc.map((j) => ORDEN_PLAYOFFS.indexOf(j.fase)));
  if (llego < 0) return "";
  const ronda = ORDEN_PLAYOFFS[llego];
  const final = ronda === "Finales de la NBA";
  const r = resumenSerie(asc.filter((j) => j.fase === ronda), 7, final ? "Campeón" : `${ronda}: avanzó`,
    final ? "Finalista" : `Eliminado en ${ronda[0].toLowerCase()}${ronda.slice(1)}`);
  return r.startsWith("va ") ? `${ronda}: ${r}` : r;
}

// La NBA Cup es de partidos únicos: ganar un cruce es avanzar, no quedar eliminado.
export function resumenNbaCup(copa) {
  const grupos = copa.filter((j) => j.fase === "Fase de grupos");
  const g = grupos.filter(ganado).length, rec = `${g}-${grupos.length - g}`;
  const u = copa.at(-1);
  if (u.fase === "Fase de grupos") return `Fase de grupos: ${rec}`;
  const sigue = u.fase !== "Final" && ganado(u);
  return `${sigue ? `${u.fase}: avanzó` : resumenCopa(copa)} (grupo ${rec})`;
}

// ---------------------------------------------------------------------------
// Descarga
// ---------------------------------------------------------------------------

const pedidos = new Map(); // las tablas de una liga son las mismas para todos sus equipos: una sola descarga

async function json(url) {
  if (!pedidos.has(url)) pedidos.set(url, pedir(url));
  return pedidos.get(url);
}

// ESPN responde 403 o 429 cuando recibe muchas peticiones seguidas: se espera y se reintenta.
async function pedir(url, esperas = [10_000]) {
  const r = await fetch(url, { headers: { "user-agent": "marcadores-deportivos" }, signal: AbortSignal.timeout(30_000) });
  if (r.ok) return r.json();
  if (![403, 429].includes(r.status) || !esperas.length) throw new Error(`${r.status} en ${url}`);
  await new Promise((listo) => setTimeout(listo, esperas[0]));
  return pedir(url, esperas.slice(1));
}

// Una competición opcional que falla no tumba el resto: se conserva lo anterior (o se omite).
async function protegido(id, previo, requerido, fn) {
  try {
    return await fn();
  } catch (e) {
    if (requerido) throw e; // sin la liga principal no se escribe nada: nunca se pisan datos buenos
    const viejo = previo?.competiciones?.find((c) => c.id === id);
    console.warn(`  ${id}: ${e.message}${viejo ? " (se conserva lo anterior)" : ""}`);
    return viejo ?? null;
  }
}

function competicion(id, nombre, tipo, asc, resumen, tabla) {
  return { id, nombre, tipo, resumen, ...(tabla ? { tabla } : {}), juegos: [...asc].reverse() };
}

const porFecha = (a, b) => a.fecha.localeCompare(b.fecha);

// ---- ESPN (fútbol y NBA) ----

async function eventos(ruta, id, temporada, tipo) {
  const extra = tipo ? `&seasontype=${tipo}` : "";
  const d = await json(`${ESPN}/site/v2/sports/${ruta}/teams/${id}/schedule?season=${temporada}${extra}`);
  const salida = [];
  for (const e of d.events ?? []) {
    const c = e.competitions?.[0];
    if (!c?.status?.type?.completed) continue;
    const yo = c.competitors?.find((x) => x.team?.id === String(id));
    const otro = c.competitors?.find((x) => x !== yo);
    if (!yo || !otro) continue;
    const pts = (x) => x.score?.value ?? x.score;
    salida.push({
      // ESPN da la hora en UTC: un juego nocturno caería al día siguiente.
      fecha: new Date(e.date).toLocaleDateString("en-CA", { timeZone: "America/Santo_Domingo" }),
      rival: otro.team.displayName, local: yo.homeAway === "home", nuestro: pts(yo), suyo: pts(otro),
      gano: yo.winner ? true : otro.winner ? false : undefined,
      ronda: e.seasonType?.name ?? "", nota: c.notes?.[0]?.headline ?? c.altGameNote ?? "",
    });
  }
  return salida.sort(porFecha);
}

const COMPETICIONES_BARCA = [
  { id: "laliga", nombre: "LaLiga", liga: "esp.1", tipo: "liga", tabla: true, requerido: true },
  { id: "champions", nombre: "Champions League", liga: "uefa.champions", tipo: "copa", tabla: true },
  { id: "copa", nombre: "Copa del Rey", liga: "esp.copa_del_rey", tipo: "copa" },
  { id: "supercopa", nombre: "Supercopa de España", liga: "esp.super_cup", tipo: "copa", finalUnica: true },
  { id: "supereuropa", nombre: "Supercopa de Europa", liga: "uefa.super_cup", tipo: "copa", finalUnica: true },
  { id: "mundialito", nombre: "Mundial de Clubes", liga: "fifa.cwc", tipo: "copa" },
  { id: "europa", nombre: "Europa League", liga: "uefa.europa", tipo: "copa", tabla: true },
];

async function compFutbol(c, inicio, id) {
  const ev = await eventos(`soccer/${c.liga}`, id, inicio, null);
  const fase = (x) => (c.tipo === "liga" ? "" : c.finalUnica ? traducirRonda(x.nota, true) : traducirRonda(x.ronda));
  const asc = ev.map((x) => juego(x.fecha, x.rival, x.local, x.nuestro, x.suyo, fase(x), x.gano)).filter(Boolean);
  if (!asc.length) return null;
  let tabla = null;
  if (c.tabla) {
    const bajar = () => json(`${ESPN}/v2/sports/soccer/${c.liga}/standings?season=${inicio}`).then((j) => tablaEspn(j, id));
    tabla = c.requerido ? await bajar() : await bajar().catch(() => null);
    if (tabla) tabla.grupo = etiquetaGrupo(tabla.grupo);
  }
  const pos = tabla ? posicionTexto(tabla) : "";
  let resumen;
  if (c.tipo === "liga") resumen = pos;
  else {
    // La Supercopa de España es de 4 equipos desde la temporada 2019-20 (ESPN no etiqueta la ronda).
    const fin = c.finalUnica ? resumenFinal(asc, { cuatroEquipos: c.id === "supercopa" && inicio >= 2019 }) : resumenCopa(asc);
    const grupo = tabla ? tabla.grupo : "";
    const eliminatorias = asc.some((j) => !/^Fase (de grupos|liga)$/.test(j.fase));
    const base = pos ? `${grupo ? `${grupo}: ` : ""}${pos}` : "";
    resumen = base ? (eliminatorias ? `${base} · ${fin}` : base) : fin;
  }
  return competicion(c.id, c.nombre, c.tipo, asc, resumen, tabla);
}

// ESPN bloquea si recibe demasiadas peticiones: cada hora solo se pregunta donde el equipo ya juega.
export function aConsultar(todas, previo, completa) {
  if (completa || !previo) return todas;
  return todas.filter((c) => c.requerido || previo.competiciones.some((p) => p.id === c.id));
}

// La corrida de las 10 UTC (y --todo) lo consulta todo, para descubrir competiciones nuevas.
const completa = () => new Date().getUTCHours() === 10 || process.argv.includes("--todo");

async function barca(inicio, previo, id) {
  const comps = [];
  for (const c of aConsultar(COMPETICIONES_BARCA, previo, completa())) {
    const comp = await protegido(c.id, previo, c.requerido, () => compFutbol(c, inicio, id));
    if (comp) comps.push(comp);
  }
  return comps;
}

const COPA_NBA = /in-season tournament|nba cup/i;
const esCopaEliminatoria = (n) => COPA_NBA.test(n) && !/group play/i.test(n); // no cuentan en la regular

async function sixers(inicio, previo, id) {
  const y = inicio + 1; // ESPN numera la NBA por el año en que termina
  const ev = (tipo) => eventos("basketball/nba", id, y, tipo);
  const aJuego = (x, fase) => juego(x.fecha, x.rival, x.local, x.nuestro, x.suyo, fase, x.gano);
  const todo = await ev(2);
  const comps = [];

  const reg = todo.filter((x) => !esCopaEliminatoria(x.nota)).map((x) => aJuego(x, "")).filter(Boolean);
  const tablaVieja = previo?.competiciones?.find((c) => c.id === "regular")?.tabla ?? null;
  const tabla = await json(`${ESPN}/v2/sports/basketball/nba/standings?season=${y}`).then((j) => tablaEspn(j, id, { nba: true }))
    .catch(() => tablaVieja);
  const conf = tabla && /east/i.test(tabla.grupo) ? "Este" : "Oeste";
  if (tabla) tabla.grupo = conf;
  comps.push(competicion("regular", "Temporada regular", "liga", reg, tabla ? `${posicionTexto(tabla)} en el ${conf}` : "", tabla));

  const copa = todo.filter((x) => COPA_NBA.test(x.nota)).map((x) => aJuego(x, faseCopaNba(x.nota))).filter(Boolean);
  if (copa.length) {
    comps.push(competicion("copa", "NBA Cup", "copa", copa, resumenNbaCup(copa)));
  }

  // Play-In y playoffs solo existen de abril a junio: fuera de esos meses se conserva lo guardado.
  const post = completa() || !previo || (mes >= 4 && mes <= 6);
  const guardada = (cid) => previo?.competiciones?.find((c) => c.id === cid) ?? null;
  const playIn = !post ? guardada("playin") : await protegido("playin", previo, false, async () => {
    const asc = (await ev(5)).map((x) => aJuego(x, "Play-In")).filter(Boolean);
    return asc.length ? competicion("playin", "Play-In", "copa", asc, ganado(asc.at(-1)) ? "Clasificó a playoffs" : "Eliminado en el Play-In") : null;
  });
  if (playIn) comps.push(playIn);

  const playoffs = !post ? guardada("playoffs") : await protegido("playoffs", previo, false, async () => {
    const asc = (await ev(3)).map((x) => aJuego(x, rondaNba(x.nota) || traducirRonda(x.ronda))).filter(Boolean);
    return asc.length ? competicion("playoffs", "Playoffs", "copa", asc, resumenPlayoffs(asc)) : null;
  });
  if (playoffs) comps.push(playoffs);
  return comps;
}

// ---- MLB Stats (LIDOM y Serie del Caribe) ----

const finalizados = (d) => (d.dates ?? []).flatMap((x) => x.games).filter((g) => g.status?.abstractGameState === "Final");
const partidoMlb = (g) => ({
  a: { id: g.teams.away.team.id, pts: g.teams.away.score }, h: { id: g.teams.home.team.id, pts: g.teams.home.score },
  desempate: /tiebreaker/i.test(g.description ?? ""),
});
const nombresMlb = (gs) => new Map(gs.flatMap((g) => [g.teams.away, g.teams.home]).filter((l) => l.team.name).map((l) => [l.team.id, l.team.name]));

async function serieDelCaribe(anio) {
  const gs = finalizados(await json(`${MLB}/schedule?sportId=17&leagueId=162&startDate=${anio}-01-20&endDate=${anio}-02-28`));
  const fase = (g) => {
    const d = g.description ?? "";
    if (/semifinal/i.test(d)) return "Semifinales";
    if (/^final$|championship/i.test(d)) return "Final";
    // sin etiqueta (años viejos) o de ronda/grupo = fase de grupos; tercer puesto, desempate… no cuentan en la tabla
    return d && !/round|group|grupo|regular/i.test(d) ? traducirRonda(d) : "Fase de grupos";
  };
  const mios = gs.filter((g) => [g.teams.away.team.id, g.teams.home.team.id].includes(RD_SERIE_DEL_CARIBE));
  if (!mios.length) return null;
  const nombres = nombresMlb(gs);
  const asc = mios.map((g) => {
    const local = g.teams.home.team.id === RD_SERIE_DEL_CARIBE;
    const [yo, otro] = local ? [g.teams.home, g.teams.away] : [g.teams.away, g.teams.home];
    return juego(g.officialDate, nombres.get(otro.team.id) ?? `Equipo ${otro.team.id}`, local, yo.score, otro.score, fase(g));
  }).filter(Boolean).sort(porFecha);
  const filas = tablaDesdeJuegos(gs.filter((g) => fase(g) === "Fase de grupos").map(partidoMlb), RD_SERIE_DEL_CARIBE, nombres);
  const tabla = { grupo: "Fase de grupos", filas };
  const base = `${posicionTexto(tabla)} en grupos`;
  const fin = resumenCopa(asc);
  return competicion("caribe", `Serie del Caribe ${anio}`, "copa", asc, fin === "Fase de grupos" ? base : `${base} · ${fin}`, tabla);
}

const record = (t, tipo) => {
  const r = t.records?.splitRecords?.find((x) => x.type === tipo);
  return r ? `${r.wins}-${r.losses}` : "";
};

// ---- próximos juegos ----

async function proximosEscogido(_inicio, id) {
  const dia = (ms) => new Date(Date.now() + ms).toISOString().slice(0, 10);
  const d = await json(`${MLB}/schedule?sportId=17&teamId=${id}&startDate=${dia(-864e5)}&endDate=${dia(90 * 864e5)}&hydrate=venue`);
  return siguientes((d.dates ?? []).flatMap((x) => x.games)
    .filter((g) => g.status?.abstractGameState !== "Final" && !/postponed|cancel/i.test(g.status?.detailedState ?? ""))
    .map((g) => {
      const local = g.teams.home.team.id === id;
      const comp = { W: "Serie final", L: "Round Robin" }[g.gameType] ?? "LIDOM";
      return proximo(g.gameDate, (local ? g.teams.away : g.teams.home).team.name, local, comp, g.venue?.name, g.status.startTimeTBD);
    }));
}

async function proximosEspn(url, id, competicion) {
  const d = await json(url);
  return (d.events ?? []).map((e) => {
    const c = e.competitions?.[0];
    if (c?.status?.type?.state === "post") return null;
    const yo = c?.competitors?.find((x) => x.team?.id === String(id));
    const otro = c?.competitors?.find((x) => x !== yo);
    if (!yo || !otro) return null;
    return proximo(e.date.replace(/T(\d\d:\d\d)Z$/, "T$1:00Z"), otro.team.displayName, yo.homeAway === "home", competicion,
      c.venue?.fullName, e.timeValid === false);
  });
}

async function proximosBarca(_inicio, id, actual) {
  const listas = await Promise.all(aConsultar(COMPETICIONES_BARCA, actual, completa()).map((c) =>
    proximosEspn(`${ESPN}/site/v2/sports/soccer/${c.liga}/teams/${id}/schedule?fixture=true`, id, c.nombre)));
  return siguientes(listas.flat());
}

async function proximosSixers(inicio, id) {
  const fases = completa() || (mes >= 4 && mes <= 6) ? [[2, "NBA"], [5, "Play-In"], [3, "Playoffs"]] : [[2, "NBA"]];
  const listas = await Promise.all(fases.map(([tipo, nombre]) =>
    proximosEspn(`${ESPN}/site/v2/sports/basketball/nba/teams/${id}/schedule?season=${inicio + 1}&seasontype=${tipo}`, id, nombre)));
  const ayer = new Date(Date.now() - 864e5).toISOString();
  return siguientes(listas.flat().filter((p) => p && p.fecha > ayer));
}

async function escogido(inicio, previo, id) {
  const d = await json(`${MLB}/schedule?sportId=17&teamId=${id}&season=${inicio}&gameType=R,D,F,L,W`);
  const fin = finalizados(d);
  const por = (tipo, fase) => fin.filter((g) => g.gameType === tipo).map((g) => {
    const local = g.teams.home.team.id === id;
    const [yo, otro] = local ? [g.teams.home, g.teams.away] : [g.teams.away, g.teams.home];
    return juego(g.officialDate, otro.team.name, local, yo.score, otro.score, fase);
  }).filter(Boolean).sort(porFecha);

  const comps = [];
  const regular = por("R", "");
  const tablaVieja = previo?.competiciones?.find((c) => c.id === "lidom")?.tabla ?? null;
  const st = await json(`${MLB}/standings?leagueId=131&season=${inicio}&hydrate=team`).catch(() => null);
  const filas = st === null ? (tablaVieja?.filas ?? []) : numerar((st.records ?? []).flatMap((r) => r.teamRecords).map((t) => ({
    pos: num(t.leagueRank) ?? 0, equipo: limpiar(t.team.name), pj: t.wins + t.losses, g: t.wins, p: t.losses,
    d: detalles({ PCT: t.winningPercentage, JD: t.gamesBack, Racha: t.streak?.streakCode,
      Local: record(t, "home"), Visita: record(t, "away"), "Últ. 10": record(t, "lastTen"), CF: t.runsScored, CC: t.runsAllowed }),
    ...(t.team.id === id ? { yo: true } : {}),
  })));
  const tabla = filas.length ? { grupo: "", filas } : null;
  comps.push(competicion("lidom", "LIDOM, temporada regular", "liga", regular, tabla ? posicionTexto(tabla) : "", tabla));

  const rr = por("L", "Round Robin");
  if (rr.length) {
    comps.push(await protegido("roundrobin", previo, false, async () => {
      const liga = finalizados(await json(`${MLB}/schedule?sportId=17&leagueId=131&season=${inicio}&gameType=L`));
      const t = tablaDesdeJuegos(liga.map(partidoMlb), id, nombresMlb(liga));
      return competicion("roundrobin", "LIDOM, Round Robin", "liga", rr, posicionTexto({ filas: t }), { grupo: "", filas: t });
    }) ?? competicion("roundrobin", "LIDOM, Round Robin", "liga", rr, ""));
  }

  const serie = por("W", "Serie final");
  if (serie.length) {
    const resumen = resumenSerie(serie, fin.find((g) => g.gameType === "W").gamesInSeries ?? 7, "Campeón", "Subcampeón");
    comps.push(competicion("final", "LIDOM, Serie final", "copa", serie, resumen));
    // Solo el campeón de la LIDOM va a la Serie del Caribe, que se juega en febrero del año siguiente.
    if (resumen === "Campeón") {
      const c = await protegido("caribe", previo, false, () => serieDelCaribe(inicio + 1));
      if (c) comps.push(c);
    }
  }
  return comps;
}

// ---------------------------------------------------------------------------

const hoy = new Date();
const anio = hoy.getUTCFullYear();
const mes = hoy.getUTCMonth() + 1;

// Los tres de siempre conservan su nombre de archivo y su color; el resto sale de cada liga.
const FIJOS = { "lidom-671": ["escogido", "#c8102e"], "laliga-83": ["barcelona", "#a50044"], "nba-20": ["sixers", "#006bb6"] };

// El color va de fondo con texto blanco: si falta, no es un hexadecimal o es muy claro, se usa gris.
function colorLegible(hex) {
  if (!/^[0-9a-f]{6}$/i.test(hex ?? "")) return "#555555";
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16));
  return 0.299 * r + 0.587 * g + 0.114 * b > 150 ? "#555555" : `#${hex.toLowerCase()}`;
}

export function catalogo(lidom, laliga, nba) {
  return [["lidom", "LIDOM", lidom], ["laliga", "LaLiga", laliga], ["nba", "NBA", nba]].flatMap(([clave, liga, equipos]) =>
    equipos.map((e) => {
      const fijo = FIJOS[`${clave}-${e.id}`];
      return { id: fijo?.[0] ?? `${clave}-${Number(e.id)}`, ref: Number(e.id), nombre: limpiar(e.nombre), corto: limpiar(e.corto),
        liga, color: fijo?.[1] ?? colorLegible(e.color) };
    }));
}

async function equiposEspn(ruta) {
  const d = await json(`${ESPN}/site/v2/sports/${ruta}/teams`);
  return d.sports[0].leagues[0].teams.map(({ team: t }) => ({ id: t.id, nombre: t.displayName, corto: t.shortDisplayName, color: t.color }));
}

async function descargarCatalogo() {
  const temporada = mes >= 9 ? anio : anio - 1;
  const mlb = await json(`${MLB}/teams?sportId=17&leagueIds=131&season=${temporada}`);
  const lidom = mlb.teams.map((t) => ({ id: t.id, nombre: t.name, corto: t.id === 671 ? "Escogido" : t.shortName }));
  const [laliga, nba] = await Promise.all([equiposEspn("soccer/esp.1"), equiposEspn("basketball/nba")]);
  if (!lidom.length || !laliga.length || !nba.length) throw new Error("una liga llegó sin equipos");
  return catalogo(lidom, laliga, nba);
}

const LIGAS = {
  LIDOM: { mesInicio: 9, construir: escogido, proximos: proximosEscogido },
  LaLiga: { mesInicio: 7, construir: barca, proximos: proximosBarca },
  NBA: { mesInicio: 9, construir: sixers, proximos: proximosSixers },
};

// Cada hora solo la temporada en curso; la anterior (correcciones tardías) una vez al día, en la corrida de las 10 UTC.
// Los equipos que no son de siempre arrancan con dos temporadas, no con todo el historial (--todo lo baja).
export function desdeCual(inicio, { hayPrevio, fijo, todo, hora }) {
  if (todo || (!hayPrevio && fijo)) return inicio - ANIOS;
  return !hayPrevio || hora === 10 ? inicio - 1 : inicio;
}

async function actualizar(eq, todo) {
  const liga = LIGAS[eq.liga];
  const inicio = mes >= liga.mesInicio ? anio : anio - 1;
  const archivo = `datos/${eq.id}.json`;
  let previo = null;
  try { previo = JSON.parse(await readFile(archivo, "utf8")); } catch { /* primera vez */ }
  const temporadas = { ...(previo?.temporadas ?? {}) };
  const formatoViejo = Object.values(temporadas).some((t) => Array.isArray(t));
  const fijo = Object.values(FIJOS).some(([id]) => id === eq.id);
  const desde = desdeCual(inicio, { hayPrevio: !!previo && !formatoViejo, fijo, todo: todo || formatoViejo, hora: hoy.getUTCHours() });
  if (formatoViejo) for (const t of Object.keys(temporadas)) delete temporadas[t];
  for (let i = desde; i <= inicio; i++) {
    try {
      const competiciones = await liga.construir(i, temporadas[etiqueta(i)], eq.ref);
      if (competiciones.some((c) => c.juegos.length)) temporadas[etiqueta(i)] = { competiciones };
    } catch (e) {
      // un fallo no tumba al resto ni pisa datos buenos: se conserva lo que había y el proceso termina con error
      console.error(`${eq.id} ${etiqueta(i)}: ${e.message}`);
      process.exitCode = 1;
    }
  }
  for (const t of Object.keys(temporadas)) if (Number(t.slice(0, 4)) < inicio - ANIOS) delete temporadas[t];
  let proximos = previo?.proximos ?? [];
  try { proximos = await liga.proximos(inicio, eq.ref, temporadas[etiqueta(inicio)]); } catch (e) { console.error(`${eq.id} próximos: ${e.message}`); process.exitCode = 1; }
  const salida = { equipo: eq.nombre, liga: eq.liga, actualizado: hoy.toISOString().slice(0, 10), proximos, temporadas };
  await writeFile(`${archivo}.tmp`, JSON.stringify(salida));
  await rename(`${archivo}.tmp`, archivo);
  console.log(eq.id, Object.keys(temporadas).length, "temporadas");
}

async function main() {
  const todo = process.argv.includes("--todo");
  await mkdir("datos", { recursive: true });
  let equipos;
  try {
    equipos = await descargarCatalogo();
    await writeFile("datos/equipos.json", JSON.stringify(equipos));
  } catch (e) {
    console.error(`equipos: ${e.message} (se usa la lista anterior)`);
    process.exitCode = 1;
    equipos = JSON.parse(await readFile("datos/equipos.json", "utf8"));
  }
  // De 3 en 3: con más, ESPN empieza a rechazar.
  for (let i = 0; i < equipos.length; i += 3) await Promise.all(equipos.slice(i, i + 3).map((eq) => actualizar(eq, todo)));
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) await main();
