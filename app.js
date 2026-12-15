"use strict";

const EQUIPOS = [
  { id: "escogido", corto: "Escogido", color: "#c8102e" },
  { id: "barcelona", corto: "Barça", color: "#a50044" },
  { id: "sixers", corto: "76ers", color: "#006bb6" },
];

const cache = {};
const fecha = new Intl.DateTimeFormat("es-DO", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const $ = (id) => document.getElementById(id);

function el(etiqueta, texto, clase) {
  const nodo = document.createElement(etiqueta);
  if (texto !== undefined) nodo.textContent = texto;
  if (clase) nodo.className = clase;
  return nodo;
}

const letra = (j) => (j.nuestro > j.suyo ? "G" : j.nuestro < j.suyo ? "P" : "E");

async function datos(id) {
  if (!cache[id]) {
    const r = await fetch(`datos/${id}.json`);
    if (!r.ok) throw new Error(`No se pudieron cargar los datos (${r.status})`);
    cache[id] = await r.json();
  }
  return cache[id];
}

function pintar(d, temporada) {
  const juegos = d.temporadas[temporada] ?? [];
  const cuenta = { G: 0, P: 0, E: 0 };
  for (const j of juegos) cuenta[letra(j)]++;
  const resumen = `${d.equipo} · ${d.liga} ${temporada}: ${cuenta.G} ganados, ${cuenta.P} perdidos` +
    (cuenta.E ? `, ${cuenta.E} empatados` : "");
  $("resumen").replaceChildren(el("p", resumen));
  $("juegos").replaceChildren(...juegos.map((j) => {
    const r = letra(j);
    const fila = el("li", undefined, `juego ${r}`);
    fila.append(
      el("time", fecha.format(new Date(j.fecha))),
      el("span", `${j.local ? "vs" : "en"} ${j.rival}`, "rival"),
      el("span", `${j.nuestro}-${j.suyo}`, "marcador"),
      el("span", j.fase === "Regular" ? r : `${r}·${j.fase.slice(0, 4)}`, "letra"),
    );
    return fila;
  }));
}

async function elegir(eq) {
  for (const b of $("pestanas").children) b.setAttribute("aria-pressed", String(b.dataset.id === eq.id));
  document.documentElement.style.setProperty("--color", eq.color);
  try {
    const d = await datos(eq.id);
    const temporadas = Object.keys(d.temporadas).sort().reverse();
    $("temporada").replaceChildren(...temporadas.map((t) => el("option", t)));
    $("temporada").onchange = () => pintar(d, $("temporada").value);
    $("actualizado").textContent = `Actualizado el ${d.actualizado}`;
    pintar(d, temporadas[0]);
  } catch (e) {
    $("resumen").replaceChildren(el("p", e.message));
    $("juegos").replaceChildren();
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
