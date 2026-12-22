"use strict";

const DE_SIEMPRE = ["escogido", "barcelona", "sixers"]; // lo que ve quien todavía no ha elegido
const GUARDADO = "equipos";

// La elección se queda en este navegador. Sin almacenamiento (modo privado) se usa la de siempre.
function leerElegidos() {
  try {
    const x = JSON.parse(localStorage.getItem(GUARDADO));
    if (Array.isArray(x)) return x;
  } catch { /* sin permiso o dato roto */ }
  return DE_SIEMPRE;
}
let elegidos = [];

const cache = {};
let actual = ""; // equipo elegido: una respuesta tardía de otro equipo no debe pintarse
const fecha = new Intl.DateTimeFormat("es-DO", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const $ = (id) => document.getElementById(id);

function el(etiqueta, texto, clase) {
  const nodo = document.createElement(etiqueta);
  if (texto !== undefined) nodo.textContent = texto; // nunca innerHTML: el texto no se interpreta como HTML
  if (clase) nodo.className = clase;
  return nodo;
}

// En un empate decidido por penaltis o prórroga, `gano` dice quién pasó.
const letra = (j) => (j.nuestro > j.suyo || j.gano === true ? "G" : j.nuestro < j.suyo || j.gano === false ? "P" : "E");

function datos(id) {
  cache[id] ??= fetch(`datos/${id}.json`).then((r) => {
    if (!r.ok) throw new Error(`No se pudieron cargar los datos (${r.status})`);
    return r.json();
  }).catch((e) => { delete cache[id]; throw e; });
  return cache[id];
}

const COLUMNAS = { pos: "#", equipo: "Equipo", pj: "PJ", g: "G", e: "E", p: "P", pts: "Pts" };

function tabla(t) {
  const cols = ["pos", "equipo", "pj", "g", ...(t.filas.some((f) => "e" in f) ? ["e"] : []), "p", ...(t.filas.some((f) => "pts" in f) ? ["pts"] : [])];
  const extra = [...new Set(t.filas.flatMap((f) => Object.keys(f.d ?? {})))];
  const tb = el("table");
  const cabecera = el("tr");
  for (const c of [...cols, ...extra]) {
    const th = el("th", COLUMNAS[c] ?? c, extra.includes(c) ? "det" : "");
    th.scope = "col";
    cabecera.append(th);
  }
  tb.append(el("thead"), el("tbody"));
  tb.tHead.append(cabecera);
  for (const f of t.filas) {
    const tr = el("tr", undefined, f.yo ? "yo" : "");
    for (const c of cols) {
      const celda = el(c === "equipo" ? "th" : "td", f[c] ?? "");
      if (c === "equipo") celda.scope = "row";
      tr.append(celda);
    }
    for (const c of extra) tr.append(el("td", f.d?.[c] ?? "–", "det"));
    tb.tBodies[0].append(tr);
  }
  const caja = el("div", undefined, "marco"); // con detalles la tabla puede ser más ancha que la pantalla
  caja.append(tb);
  if (!extra.length) return caja;
  const casilla = el("input");
  casilla.type = "checkbox";
  casilla.onchange = () => tb.classList.toggle("con-detalles", casilla.checked);
  const rotulo = el("label", undefined, "ver");
  rotulo.append(casilla, " Ver detalles");
  const todo = el("div");
  todo.append(rotulo, caja);
  return todo;
}

function listaJuegos(juegos) {
  const ol = el("ol");
  for (const j of juegos) {
    const r = letra(j);
    const rival = el("span", `${j.local ? "vs" : "en"} ${j.rival}`, "rival");
    if (j.fase) rival.append(el("small", j.fase));
    const fila = el("li", undefined, `juego ${r}`);
    fila.append(el("time", fecha.format(new Date(j.fecha))), rival, el("span", `${j.nuestro}-${j.suyo}`, "marcador"), el("span", r, "letra"));
    ol.append(fila);
  }
  return ol;
}

function seccion(c, abierta) {
  const det = el("details", undefined, "comp");
  det.open = abierta;
  const resumen = el("summary");
  resumen.append(el("span", c.nombre, "nombre"));
  if (c.resumen) resumen.append(el("span", c.resumen, "posicion"));
  det.append(resumen);
  if (c.tabla) {
    const t = el("details", undefined, "tabla");
    t.append(el("summary", c.tabla.grupo ? `Tabla: ${c.tabla.grupo}` : "Tabla"), tabla(c.tabla));
    det.append(t);
  }
  det.append(listaJuegos(c.juegos));
  return det;
}

function pintar(d, temporada) {
  const comps = d.temporadas[temporada]?.competiciones ?? [];
  $("competiciones").replaceChildren(...comps.map((c, i) => seccion(c, i === 0)));
}

const hora = new Intl.DateTimeFormat("es-DO", { weekday: "long", day: "numeric", month: "long", hour: "numeric", minute: "2-digit", timeZone: "America/Santo_Domingo" });
const soloDia = new Intl.DateTimeFormat("es-DO", { weekday: "long", day: "numeric", month: "long", timeZone: "America/Santo_Domingo" });

async function tarjeta(eq) {
  const art = el("article", undefined, "sigue");
  art.style.setProperty("--color", eq.color);
  art.append(el("h2", eq.corto));
  try {
    // un juego que empezó hace menos de 4 horas todavía es "el de ahora"
    const p = (await datos(eq.id)).proximos?.find((x) => Date.parse(x.fecha) > Date.now() - 4 * 36e5);
    if (!p) art.append(el("p", "Sin juego programado"));
    else art.append(
      el("p", `${p.local ? "vs" : "en"} ${p.rival}`, "contra"),
      el("p", p.sinHora ? `${soloDia.format(new Date(p.fecha))} · hora por confirmar` : hora.format(new Date(p.fecha)), "cuando"),
      el("p", [p.competicion, p.sede].filter(Boolean).join(" · "), "donde"),
    );
  } catch (e) {
    art.append(el("p", e.message));
  }
  return art;
}

async function elegir(eq) {
  actual = eq.id;
  for (const b of $("pestanas").children) b.setAttribute("aria-pressed", String(b.dataset.id === eq.id));
  document.documentElement.style.setProperty("--color", eq.color);
  try {
    const d = await datos(eq.id);
    if (actual !== eq.id) return;
    const temporadas = Object.keys(d.temporadas).sort().reverse();
    if (!temporadas.length) throw new Error("Todavía no hay datos de este equipo.");
    $("temporada").replaceChildren(...temporadas.map((t) => el("option", t)));
    $("temporada").onchange = () => pintar(d, $("temporada").value);
    $("actualizado").textContent = `Actualizado el ${d.actualizado}`;
    pintar(d, temporadas[0]);
  } catch (e) {
    if (actual !== eq.id) return;
    $("temporada").replaceChildren();
    $("temporada").onchange = null;
    $("actualizado").textContent = "";
    $("competiciones").replaceChildren(el("p", e.message));
  }
}

function vaciar(mensaje) {
  actual = "";
  $("temporada").replaceChildren();
  $("temporada").onchange = null;
  $("actualizado").textContent = "";
  $("competiciones").replaceChildren(el("p", mensaje));
}

let turno = 0; // una tanda de tarjetas vieja no pisa a la nueva

function mostrar(equipos) {
  const vistos = equipos.filter((e) => elegidos.includes(e.id));
  $("pestanas").replaceChildren(...vistos.map((eq) => {
    const b = el("button", eq.corto);
    b.type = "button";
    b.dataset.id = eq.id;
    b.onclick = () => elegir(eq);
    return b;
  }));
  const mio = ++turno;
  Promise.all(vistos.map(tarjeta)).then((t) => { if (mio === turno) $("siguientes").replaceChildren(...t); });
  const sigue = vistos.find((e) => e.id === actual) ?? vistos[0];
  if (sigue) elegir(sigue);
  else vaciar("Elige al menos un equipo.");
}

function selector(equipos) {
  for (const liga of new Set(equipos.map((e) => e.liga))) {
    const grupo = el("fieldset");
    grupo.append(el("legend", liga));
    for (const eq of equipos.filter((e) => e.liga === liga).sort((a, b) => a.corto.localeCompare(b.corto, "es"))) {
      const casilla = el("input");
      casilla.type = "checkbox";
      casilla.checked = elegidos.includes(eq.id);
      casilla.onchange = () => {
        elegidos = casilla.checked ? [...elegidos, eq.id] : elegidos.filter((id) => id !== eq.id);
        try { localStorage.setItem(GUARDADO, JSON.stringify(elegidos)); } catch { /* se pierde al cerrar */ }
        mostrar(equipos);
      };
      const rotulo = el("label");
      rotulo.append(casilla, ` ${eq.corto}`);
      grupo.append(rotulo);
    }
    $("lista").append(grupo);
  }
}

document.addEventListener("DOMContentLoaded", () => {
  datos("equipos").then((equipos) => {
    elegidos = leerElegidos();
    selector(equipos);
    mostrar(equipos);
  }).catch((e) => vaciar(e.message));
});
