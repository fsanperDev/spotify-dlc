// Busca en YouTube Music a través del motor y ordena los resultados por parecido.
import { pedir } from "./motor.js";

const SEGURO = 75; // desde aquí se da por buena
const MINIMO = 30; // por debajo no se enseña
const OPCIONES = 6;

/** Los vídeos que más se parecen a una canción, el mejor primero. */
export async function buscarVideos(cancion) {
  const artistas = cancion.artista.split(/,\s*/).filter(Boolean);
  const q = [...artistas.slice(0, 2), cancion.titulo].join(" ").slice(0, 200);
  const consultar = async (tipo) => (await pedir("/buscar", { q, tipo })).videos.map((v) => {
    const puntos = puntuar(cancion.titulo, artistas, cancion.segundos, v);
    return { ...v, puntos, seguro: artistas.length > 0 && puntos >= SEGURO };
  });
  let videos = await consultar("canciones");
  if (!videos.some((v) => v.seguro)) videos = videos.concat(await consultar("videos"));
  const unicos = new Map(videos.map((v) => [v.id, v]));
  return [...unicos.values()].filter((v) => v.puntos >= MINIMO).sort((a, b) => b.puntos - a.puntos).slice(0, OPCIONES);
}

/** Sugerencias mientras se escribe un cantante o una canción. */
export async function sugerir(texto, signal) {
  return (await pedir("/buscar", { q: texto.slice(0, 200), tipo: "canciones" }, signal)).videos.slice(0, 8);
}

// ---------------------------------------------------------------- parecido

// Cambian de grabación: si solo están en un lado, no es la misma.
const VERSIONES = new Set(("live directo vivo concierto remix cover karaoke instrumental acoustic acustico acustica " +
  "nightcore slowed reverb sped 8d demo edit tribute mashup extended loop hour hora reaction reaccion").split(" "));
const ADORNOS = new RegExp(
  "[(\\[][^)\\]]*\\b(?:official|oficial|video|audio|lyrics?|letra|visualizer|hd|4k|remaster(?:ed|izado)?|feat|ft|with|con)\\b[^)\\]]*[)\\]]" +
  "|\\s-\\s[^-]*\\bremaster(?:ed|izado)?\\b.*$|\\s(?:feat|ft)\\.?\\s.*$|\\s\\|.*$", "gi");

const palabras = (t) => (t.toLowerCase().normalize("NFKD").replace(/\p{M}/gu, "").match(/[\p{L}\p{N}]+/gu) || []);
const normal = (t) => palabras(t).join(" ");
const limpio = (t) => normal(t.replace(ADORNOS, "")) || normal(t);
const versiones = (t) => new Set(palabras(t).filter((p) => VERSIONES.has(p)));

/** Parecido de 0 a 100: título (50), artista (30) y duración (20). */
export function puntuar(titulo, artistas, segundos, video) {
  const buscado = limpio(titulo);
  let hallado = limpio(video.titulo);
  const canal = normal(video.canal);
  const todo = ` ${canal} ${normal(video.titulo)} `;
  const nombres = artistas.map(normal).filter(Boolean);
  const pegado = (t) => t.replaceAll(" ", "");

  // "Artista - Canción" es normal en los vídeos: el artista no cuenta como título.
  for (const n of nombres) {
    const resto = ` ${hallado} `.replaceAll(` ${n} `, " ").trim();
    if (resto && !` ${buscado} `.includes(` ${n} `)) hallado = resto;
  }
  const tiene = new Set(hallado.split(" "));
  const lista = buscado.split(" ");
  const dentro = lista.filter((p) => tiene.has(p)).length / lista.length;
  const parecido = (dentro + similitud(buscado, hallado)) / 2;

  // Los canales oficiales pegan el nombre: "AdeleVEVO", "ArcticMonkeysVEVO".
  const esDe = (n) => todo.includes(` ${n} `) || pegado(canal).startsWith(pegado(n));
  const artista = !nombres.length ? 0.5 : esDe(nombres[0]) ? 1 : nombres.some(esDe) ? 0.8 : 0;

  const duracion = segundos && video.segundos
    ? Math.max(-0.5, Math.min(1, 1 - (Math.abs(segundos - video.segundos) - 3) / 27)) : 0.5;

  const [a, b] = [versiones(titulo), versiones(video.titulo)];
  const distintas = [...a].filter((p) => !b.has(p)).length + [...b].filter((p) => !a.has(p)).length;
  const puntos = 50 * parecido + 30 * artista + 20 * duracion - 25 * Math.min(distintas, 2);
  return Math.max(0, Math.min(100, Math.round(puntos)));
}

/** Coeficiente de Dice sobre pares de letras: 1 es idéntico. */
function similitud(a, b) {
  if (a === b) return 1;
  const pares = (t) => Array.from({ length: Math.max(0, t.length - 1) }, (_, i) => t.slice(i, i + 2));
  const [pa, pb] = [pares(a), pares(b)];
  if (!pa.length || !pb.length) return 0;
  const total = pa.length + pb.length;
  let comunes = 0;
  for (const p of pa) {
    const i = pb.indexOf(p);
    if (i >= 0) { comunes++; pb.splice(i, 1); }
  }
  return (2 * comunes) / total;
}
