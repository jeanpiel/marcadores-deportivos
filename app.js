"use strict";

const EQUIPOS = [
  { id: "escogido", corto: "Escogido", color: "#c8102e" },
  { id: "barcelona", corto: "Barça", color: "#a50044" },
  { id: "sixers", corto: "76ers", color: "#006bb6" },
];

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

async function datos(id) {
  if (!cache[id]) {
    const r = await fetch(`datos/${id}.json`);
    if (!r.ok) throw new Error(`No se pudieron cargar los datos (${r.status})`);
    cache[id] = await r.json();
  }
  return cache[id];
}

const COLUMNAS = { pos: "#", equipo: "Equipo", pj: "PJ", g: "G", e: "E", p: "P", pts: "Pts" };

function tabla(t) {
  const cols = ["pos", "equipo", "pj", "g", ...(t.filas.some((f) => "e" in f) ? ["e"] : []), "p", ...(t.filas.some((f) => "pts" in f) ? ["pts"] : [])];
  const tb = el("table");
  const cabecera = el("tr");
  for (const c of cols) {
    const th = el("th", COLUMNAS[c]);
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
    tb.tBodies[0].append(tr);
  }
  return tb;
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

document.addEventListener("DOMContentLoaded", () => {
  $("pestanas").append(...EQUIPOS.map((eq) => {
    const b = el("button", eq.corto);
    b.type = "button";
    b.dataset.id = eq.id;
    b.onclick = () => elegir(eq);
    return b;
  }));
  elegir(EQUIPOS[0]);
});
