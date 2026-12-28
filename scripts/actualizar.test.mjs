// node --test scripts/   (sin red: solo las funciones puras)
import assert from "node:assert/strict";
import test from "node:test";
import {
  catalogo, desdeCual, aConsultar,
  etiqueta, etiquetaGrupo, faseCopaNba, ganado, juego, numerar, posicionTexto, resumenCopa, resumenFinal,
  resumenNbaCup, resumenPlayoffs, resumenSerie, rondaNba, tablaDesdeJuegos, tablaEspn, traducirRonda,
  detalles, proximo, siguientes,
} from "./actualizar.mjs";

const j = (fase, nuestro, suyo, extra = {}) => ({ fecha: "2026-01-01", rival: "X", local: true, nuestro, suyo, fase, ...extra });

test("etiqueta de temporada", () => {
  assert.equal(etiqueta(2025), "2025-26");
  assert.equal(etiqueta(1999), "1999-00");
});

test("traducir rondas", () => {
  assert.equal(traducirRonda("Round of 16"), "Octavos de final");
  assert.equal(traducirRonda("Round of 32"), "Dieciseisavos de final");
  assert.equal(traducirRonda("Quarterfinals"), "Cuartos de final");
  assert.equal(traducirRonda("Semi-finals"), "Semifinales");
  assert.equal(traducirRonda("Group Stage"), "Fase de grupos");
  assert.equal(traducirRonda("Knockout Round Playoffs"), "Play-off");
  assert.equal(traducirRonda("Final"), "Final");
  assert.equal(traducirRonda("Algo raro"), "Algo raro");
});

test("la validación descarta valores no numéricos", () => {
  assert.equal(juego("2026-01-01", "X", true, "abc", 1, ""), null);
  assert.equal(juego("2026-01-01", "X", true, null, 1, ""), null);
  assert.equal(juego("ayer", "X", true, 1, 1, ""), null);
  assert.equal(juego("2026-01-01T10:00Z", "<img>".repeat(30), true, "2", 1, "").rival.length, 60);
  assert.equal(juego("2026-01-01", "X", true, 1, 1, "Final", true).gano, true);
  assert.equal("gano" in juego("2026-01-01", "X", true, 2, 1, "Final", true), false);
});

test("campeón por penaltis y subcampeón", () => {
  assert.equal(resumenCopa([j("Semifinales", 2, 0), j("Final", 1, 1, { gano: true })]), "Campeón");
  assert.equal(resumenCopa([j("Final", 1, 1, { gano: false })]), "Subcampeón");
  assert.equal(resumenCopa([j("Cuartos de final", 0, 1)]), "Cuartos de final");
  assert.equal(ganado(j("", 1, 1)), false);
});

test("supercopa: final única, ida y vuelta y semifinal", () => {
  assert.equal(resumenFinal([j("", 2, 1, { rival: "A" }), j("", 0, 2, { rival: "A" })]), "Subcampeón"); // global 2-3
  assert.equal(resumenFinal([j("", 3, 0, { rival: "A" }), j("", 0, 1, { rival: "A" })]), "Campeón"); // global 3-1
  assert.equal(resumenFinal([j("Semifinales", 2, 3)]), "Semifinales");
  assert.equal(resumenFinal([j("Semifinales", 2, 1, { rival: "A" }), j("Final", 2, 1, { rival: "B" })]), "Campeón");
  assert.equal(resumenFinal([j("", 2, 3)], { cuatroEquipos: true }), "Semifinales");
  assert.equal(resumenFinal([j("", 2, 3)]), "Subcampeón"); // antes de 2019 un solo juego era la final
  assert.equal(traducirRonda("2nd Leg - Barcelona win 5-4 on aggregate", true), "");
});

test("tabla desde juegos, con desempate", () => {
  const p = (a, pa, h, ph, desempate = false) => ({ a: { id: a, pts: pa }, h: { id: h, pts: ph }, desempate });
  const t = tablaDesdeJuegos(
    [p(1, 3, 2, 1), p(2, 5, 3, 0), p(3, 4, 1, 2), p(1, 9, 2, 0, true)], // 1 y 2 empatan 1-1... el desempate lo gana 1
    2, new Map([[1, "Uno"], [2, "Dos"], [3, "Tres"]]),
  );
  assert.deepEqual(t.map((f) => f.equipo), ["Uno", "Dos", "Tres"]);
  assert.deepEqual(t.map((f) => f.pj), [2, 2, 2]);
  assert.equal(t.find((f) => f.yo).pos, 2);
  assert.equal(posicionTexto({ filas: t }), "2.º de 3");
});

test("numerar: respeta la posición de la fuente o la calcula", () => {
  assert.deepEqual(numerar([{ pos: 2, g: 1, p: 0 }, { pos: 1, g: 0, p: 1 }]).map((f) => f.pos), [1, 2]);
  const sin = numerar([{ pos: 0, g: 1, p: 5, id: "a" }, { pos: 0, g: 9, p: 1, id: "b" }]);
  assert.deepEqual(sin.map((f) => [f.id, f.pos]), [["b", 1], ["a", 2]]);
});

test("standings de ESPN: grupo del equipo y posiciones", () => {
  const entrada = (id, nombre, rank, w, l, t, pts) => ({
    team: { id, displayName: nombre },
    stats: [["rank", rank], ["wins", w], ["losses", l], ["ties", t], ["points", pts], ["gamesPlayed", w + l + t]].map(([name, value]) => ({ name, value })),
  });
  const standings = { children: [
    { name: "GROUP A", standings: { entries: [entrada("9", "Otro", 1, 6, 0, 0, 18)] } },
    { name: "UEFA CHAMPIONS LEAGUE - GROUP H", standings: { entries: [entrada("83", "Barcelona", 2, 3, 2, 1, 10), entrada("7", "Rival", 1, 4, 1, 1, 13)] } },
  ] };
  const t = tablaEspn(standings, 83);
  assert.equal(etiquetaGrupo(t.grupo), "Grupo H");
  assert.deepEqual(t.filas.map((f) => f.equipo), ["Rival", "Barcelona"]);
  assert.equal(t.filas[1].yo, true);
  assert.equal(t.filas[1].pts, 10);
  assert.equal(tablaEspn(standings, 1234), null);
  assert.equal(etiquetaGrupo("League Phase"), "Fase liga");
});

test("NBA: rondas, copa y playoffs", () => {
  assert.equal(rondaNba("East 1st Round - Game 1"), "Primera ronda");
  assert.equal(rondaNba("East Semifinals - Game 3"), "Semifinales de conferencia");
  assert.equal(rondaNba("West Finals - Game 7"), "Final de conferencia");
  assert.equal(rondaNba("NBA Finals - Game 2"), "Finales de la NBA");
  assert.equal(faseCopaNba("NBA In-Season Tournament Championship"), "Final");
  assert.equal(faseCopaNba("NBA In-Season Tournament - Group Play"), "Fase de grupos");
  assert.equal(faseCopaNba("NBA Cup - Quarterfinals"), "Cuartos de final");
  const serie = (fase, g, p) => [...Array(g).fill(0).map(() => j(fase, 100, 90)), ...Array(p).fill(0).map(() => j(fase, 90, 100))];
  assert.equal(resumenPlayoffs([...serie("Primera ronda", 4, 1), ...serie("Semifinales de conferencia", 2, 4)]), "Eliminado en semifinales de conferencia");
  assert.equal(resumenPlayoffs([...serie("Final de conferencia", 4, 0), ...serie("Finales de la NBA", 4, 2)]), "Campeón");
  assert.equal(resumenPlayoffs([...serie("Finales de la NBA", 1, 4)]), "Finalista");
  // con la serie en curso nadie ha ganado ni perdido todavía
  assert.equal(resumenPlayoffs(serie("Primera ronda", 1, 0)), "Primera ronda: va 1-0");
  assert.equal(resumenPlayoffs(serie("Primera ronda", 0, 3)), "Primera ronda: va 0-3");
  assert.equal(resumenPlayoffs(serie("Finales de la NBA", 3, 2)), "Finales de la NBA: va 3-2");
});

test("serie: se decide al llegar a la mayoría de sus juegos", () => {
  const serie = (g, p) => [...Array(g).fill(0).map(() => j("", 5, 1)), ...Array(p).fill(0).map(() => j("", 1, 5))];
  assert.equal(resumenSerie(serie(1, 0), 7, "Campeón", "Subcampeón"), "va 1-0");
  assert.equal(resumenSerie(serie(4, 3), 7, "Campeón", "Subcampeón"), "Campeón");
  assert.equal(resumenSerie(serie(4, 3), 9, "Campeón", "Subcampeón"), "va 4-3"); // la final de LIDOM fue a 9 varios años
  assert.equal(resumenSerie(serie(4, 5), 9, "Campeón", "Subcampeón"), "Subcampeón");
});

test("NBA Cup: campeón, subcampeón, avanzó y eliminado", () => {
  const grupo = [j("Fase de grupos", 100, 90), j("Fase de grupos", 100, 90), j("Fase de grupos", 90, 100)];
  assert.equal(resumenNbaCup([...grupo, j("Cuartos de final", 100, 90), j("Semifinales", 100, 90), j("Final", 100, 90)]), "Campeón (grupo 2-1)");
  assert.equal(resumenNbaCup([...grupo, j("Cuartos de final", 100, 90), j("Semifinales", 100, 90), j("Final", 90, 100)]), "Subcampeón (grupo 2-1)");
  assert.equal(resumenNbaCup([...grupo, j("Cuartos de final", 100, 90)]), "Cuartos de final: avanzó (grupo 2-1)");
  assert.equal(resumenNbaCup([...grupo, j("Semifinales", 90, 100)]), "Semifinales (grupo 2-1)");
  assert.equal(resumenNbaCup(grupo), "Fase de grupos: 2-1");
});

test("detalles sin vacíos y próximos juegos ordenados y validados", () => {
  assert.deepEqual(detalles({ GF: 3, GC: 0, X: "", Y: undefined }), { GF: "3", GC: "0" });
  const p = (f) => proximo(f, "Rival", true, "Liga", "Estadio", false);
  assert.equal(p("mañana"), null);
  assert.equal(p("2026-12-20T20:00:00Z").fecha, "2026-12-20T20:00:00.000Z");
  assert.deepEqual(siguientes([p("2027-01-02T00:00:00Z"), null, p("2026-12-20T00:00:00Z")]).map((x) => x.fecha.slice(0, 10)), ["2026-12-20", "2027-01-02"]);
});

test("catálogo de equipos: conserva los tres archivos de siempre y descarta colores ilegibles", () => {
  const lista = catalogo(
    [{ id: "671", nombre: "Leones del Escogido", corto: "Escogido" }, { id: "672", nombre: "Tigres del Licey", corto: "Licey" }],
    [{ id: "83", nombre: "Barcelona", corto: "Barça", color: "990000" }, { id: "86", nombre: "Real Madrid", corto: "Real Madrid", color: "ffffff" }],
    [{ id: "20", nombre: "Philadelphia 76ers", corto: "76ers", color: "x;}" }]);
  assert.deepEqual(lista.map((e) => e.id), ["escogido", "lidom-672", "barcelona", "laliga-86", "sixers"]);
  assert.deepEqual(lista.map((e) => e.color), ["#c8102e", "#555555", "#a50044", "#555555", "#006bb6"]);
});

test("qué temporadas rehacer: cada hora solo la actual, una vez al día también la anterior", () => {
  assert.equal(desdeCual(2026, { hayPrevio: true, hora: 15 }), 2026);
  assert.equal(desdeCual(2026, { hayPrevio: true, hora: 10 }), 2025);
  assert.equal(desdeCual(2026, { hayPrevio: false, fijo: true, hora: 15 }), 2011);
  assert.equal(desdeCual(2026, { hayPrevio: false, fijo: false, hora: 15 }), 2025);
  assert.equal(desdeCual(2026, { hayPrevio: true, todo: true, hora: 15 }), 2011);
});

test("cada hora solo se consultan las competiciones donde el equipo ya juega", () => {
  const todas = [{ id: "laliga", requerido: true }, { id: "champions" }, { id: "copa" }];
  const previo = { competiciones: [{ id: "laliga" }, { id: "copa" }] };
  const ids = (p, completa) => aConsultar(todas, p, completa).map((c) => c.id);
  assert.deepEqual(ids(previo, false), ["laliga", "copa"]);
  assert.deepEqual(ids(previo, true), ["laliga", "champions", "copa"]); // la corrida diaria descubre las nuevas
  assert.deepEqual(ids(undefined, false), ["laliga", "champions", "copa"]);
});
