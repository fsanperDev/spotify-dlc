import { crearDlc } from "./dlc.js";
import { direccion, FaltaMotor, guardar, pedir } from "./motor.js";
import { enlacesDe, pareceEnlace } from "./spotify.js";
import { buscarVideos, sugerir } from "./youtube.js";

const $ = (id) => document.getElementById(id);
const A_LA_VEZ = 4;
const COMPACTA = 4; // con más canciones que estas, una fila cada una
const SUELTAS = "Canciones sueltas";
const fichas = [];
const cola = [];
let trabajando = 0;
let leyendo = 0;

const enlaceDe = (video) => `https://www.youtube.com/watch?v=${video.id}`;
const listas = () => fichas.filter((f) => f.video);
const nombreDe = (f) => [f.cancion.artista, f.cancion.titulo].filter(Boolean).join(" - ");
const tiempo = (s) => (s ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}` : "");

function crear(etiqueta, datos = {}, ...hijos) {
  const e = Object.assign(document.createElement(etiqueta), datos);
  e.append(...hijos);
  return e;
}

function avisar(texto) {
  $("aviso").textContent = texto || "";
  $("aviso").hidden = !texto;
}

// ---------------------------------------------------------------- motor

let alConectar = null; // lo que se estaba haciendo cuando faltó el motor

function abrirAjustes() {
  if ($("ajustes").open) return;
  $("motor").value = direccion();
  $("motor-error").hidden = true;
  $("ajustes").showModal();
}

$("abrir-ajustes").addEventListener("click", abrirAjustes);
$("cerrar-ajustes").addEventListener("click", () => $("ajustes").close());
$("ajustes").addEventListener("close", () => { alConectar = null; });
$("form-motor").addEventListener("submit", async (e) => {
  e.preventDefault();
  $("guardar-motor").disabled = true;
  $("motor-error").hidden = true;
  try {
    await guardar($("motor").value.trim());
    const seguir = alConectar;
    $("ajustes").close();
    avisar();
    seguir?.();
  } catch (error) {
    $("motor-error").textContent = error.message;
    $("motor-error").hidden = false;
  } finally {
    $("guardar-motor").disabled = false;
  }
});

function contarFallo(error, repetir) {
  avisar(error.message);
  if (error instanceof FaltaMotor) {
    abrirAjustes();
    alConectar = repetir;
  }
}

// ---------------------------------------------------------------- enlaces

async function anadirEnlaces(texto) {
  avisar();
  cerrarSugerencias();
  const { enlaces, error } = enlacesDe(texto);
  if (error) return avisar(error);
  leyendo++;
  resumir();
  const avisos = [];
  let nuevas = 0;
  try {
    for (const { tipo, id } of enlaces) {
      const datos = await pedir("/spotify", { tipo, id });
      const paquete = tipo === "track" ? SUELTAS : datos.titulo || SUELTAS;
      for (const c of datos.canciones) {
        if (fichas.some((f) => f.cancion.id === c.id)) continue;
        cola.push(crearFicha({ ...c, caratula: datos.caratula }, paquete));
        nuevas++;
      }
      if (datos.caratula) iluminar(datos.caratula);
      if (datos.recortada) {
        avisos.push(`Spotify solo enseña las ${datos.canciones.length} primeras canciones de «${datos.titulo}»` +
          `${datos.total > datos.canciones.length ? `, que tiene ${datos.total}` : ""}. Para el resto, selecciónalas en Spotify para ordenador, pulsa Ctrl+C y pégalas aquí.`);
      }
      trabajar();
    }
    $("entrada").value = "";
    if (!nuevas) avisos.push("Eso ya está en la lista.");
    avisar(avisos.join(" "));
  } catch (e) {
    contarFallo(e, () => anadirEnlaces(texto));
  } finally {
    leyendo--;
    resumir();
  }
}

function iluminar(caratula) {
  $("luz").src = caratula;
  $("luz").classList.add("encendida");
}

/** Busca las canciones pendientes, unas pocas a la vez. */
async function trabajar() {
  resumir();
  while (cola.length && trabajando < A_LA_VEZ) {
    const ficha = cola.shift();
    if (!fichas.includes(ficha)) continue;
    trabajando++;
    buscar(ficha).finally(() => { trabajando--; trabajar(); });
  }
}

async function buscar(ficha) {
  const turno = ++ficha.turno;
  elegir(ficha, null);
  ponerEstado(ficha, "ocupada", "Buscando en YouTube…");
  for (let intento = 1; ; intento++) {
    try {
      const videos = await buscarVideos(ficha.cancion);
      if (turno !== ficha.turno) return;
      ficha.videos = videos;
      if (videos.length) elegir(ficha, videos[0]);
      else ponerEstado(ficha, "mal", "No aparece en YouTube. Prueba a cambiar el artista.");
      return;
    } catch (e) {
      if (turno !== ficha.turno) return;
      if (intento === 2) return ponerEstado(ficha, "mal", e.message);
      await new Promise((r) => setTimeout(r, 2000));
    }
  }
}

// ---------------------------------------------------------------- buscador con sugerencias

const sugerencias = { videos: [], activa: -1, reloj: 0, control: null, texto: "" };

function cerrarSugerencias() {
  clearTimeout(sugerencias.reloj);
  sugerencias.control?.abort();
  sugerencias.videos = [];
  sugerencias.texto = "";
  $("sugerencias").hidden = true;
  $("entrada").setAttribute("aria-expanded", "false");
  $("entrada").removeAttribute("aria-activedescendant");
}

async function pedirSugerencias(texto) {
  clearTimeout(sugerencias.reloj);
  if (texto === sugerencias.texto) return;
  sugerencias.control?.abort();
  const control = (sugerencias.control = new AbortController());
  sugerencias.texto = texto;
  if (!sugerencias.videos.length) pintarSugerencias([], "Buscando…");
  try {
    const videos = await sugerir(texto, control.signal);
    if (!control.signal.aborted) pintarSugerencias(videos, videos.length ? "" : "No hay resultados. Prueba con otras palabras.");
  } catch (e) {
    if (control.signal.aborted) return;
    cerrarSugerencias();
    contarFallo(e, () => pedirSugerencias(texto));
  }
}

function pintarSugerencias(videos, nota) {
  sugerencias.videos = videos;
  $("sugerencias").replaceChildren(...videos.map((v, i) => {
    const li = crear("li", { id: `sugerencia-${i}`, role: "option" },
      crear("img", { src: v.miniatura, alt: "" }),
      crear("span", {}, v.titulo, crear("small", { textContent: v.canal })),
      crear("small", { textContent: tiempo(v.segundos) }));
    li.addEventListener("pointerdown", (e) => e.preventDefault()); // que el campo no pierda el foco
    li.addEventListener("click", () => anadirSugerencia(v));
    return li;
  }), ...(nota ? [crear("li", { className: "nota", role: "presentation", textContent: nota })] : []));
  $("sugerencias").hidden = false;
  $("entrada").setAttribute("aria-expanded", "true");
  activar(-1);
}

function activar(i) {
  sugerencias.activa = i;
  [...$("sugerencias").children].forEach((li, n) => li.setAttribute("aria-selected", n === i));
  if (i < 0) return $("entrada").removeAttribute("aria-activedescendant");
  $("entrada").setAttribute("aria-activedescendant", `sugerencia-${i}`);
  $(`sugerencia-${i}`).scrollIntoView({ block: "nearest" });
}

/** Viene de YouTube Music, así que ya está encontrada. */
function anadirSugerencia(video) {
  const otras = sugerencias.videos;
  cerrarSugerencias();
  avisar();
  $("entrada").value = "";
  if (fichas.some((f) => f.video?.id === video.id)) return avisar("Esa canción ya está en la lista.");
  const { titulo, canal, segundos, miniatura } = video;
  const ficha = crearFicha({ id: video.id, titulo, artista: canal, segundos, caratula: miniatura }, SUELTAS);
  ficha.videos = [video, ...otras.filter((v) => v !== video).slice(0, 5)];
  iluminar(miniatura);
  elegir(ficha, Object.assign(video, { seguro: true }), "Elegida por ti");
}

$("entrada").addEventListener("input", () => {
  clearTimeout(sugerencias.reloj);
  const texto = $("entrada").value.trim();
  if (texto.length < 2 || pareceEnlace(texto)) return cerrarSugerencias();
  sugerencias.reloj = setTimeout(() => pedirSugerencias(texto), 350);
});
$("entrada").addEventListener("keydown", (e) => {
  const n = sugerencias.videos.length;
  if (e.key === "Escape") return cerrarSugerencias();
  if (!n || !["ArrowDown", "ArrowUp"].includes(e.key)) return;
  e.preventDefault();
  const paso = e.key === "ArrowDown" ? 1 : -1;
  activar(sugerencias.activa < 0 && paso < 0 ? n - 1 : (sugerencias.activa + paso + n) % n);
});
$("entrada").addEventListener("blur", (e) => {
  if (!$("formulario").contains(e.relatedTarget)) cerrarSugerencias();
});
// Al pegar enlaces se añaden directamente. Se leen del portapapeles porque el campo
// junta las líneas cuando se pegan varias canciones.
$("entrada").addEventListener("paste", (e) => {
  const texto = e.clipboardData.getData("text");
  if (!pareceEnlace(texto)) return;
  e.preventDefault();
  $("entrada").value = texto;
  anadirEnlaces(texto);
});
$("formulario").addEventListener("submit", (e) => {
  e.preventDefault();
  const texto = $("entrada").value.trim();
  $("entrada").focus();
  if (!texto) return;
  if (pareceEnlace(texto)) return anadirEnlaces(texto);
  if (sugerencias.activa >= 0 && sugerencias.videos.length) return anadirSugerencia(sugerencias.videos[sugerencias.activa]);
  pedirSugerencias(texto);
});

// ---------------------------------------------------------------- fichas

function crearFicha(cancion, paquete) {
  const li = $("ficha").content.firstElementChild.cloneNode(true);
  const ficha = { cancion, paquete, li, videos: [], video: null, turno: 0 };
  li.querySelector("h2").textContent = li.querySelector("h2").title = cancion.titulo;
  li.querySelector(".artista").value = cancion.artista;
  if (cancion.caratula) li.querySelector(".caratula").src = cancion.caratula;
  li.querySelector(".quitar span").textContent = `Quitar ${cancion.titulo}`;
  li.querySelector(".quitar").addEventListener("click", () => {
    fichas.splice(fichas.indexOf(ficha), 1);
    ficha.turno++;
    li.remove();
    resumir();
  });
  li.querySelector(".artista").addEventListener("change", (e) => {
    cancion.artista = e.target.value.trim();
    buscar(ficha);
  });
  li.querySelector(".cambiar").addEventListener("click", () => (ficha.video ? alternarOpciones(ficha) : buscar(ficha)));
  fichas.push(ficha);
  $("canciones").append(li);
  ponerEstado(ficha, "ocupada", "En espera");
  return ficha;
}

function ponerEstado(ficha, estado, texto) {
  ficha.li.dataset.estado = estado;
  ficha.li.querySelector(".estado").textContent = texto;
  const boton = ficha.li.querySelector(".cambiar");
  boton.hidden = estado === "ocupada" || (ficha.video && ficha.videos.length < 2);
  boton.textContent = ficha.video ? "Cambiar" : "Reintentar";
  resumir();
}

function elegir(ficha, video, motivo = "Coincide") {
  const { li } = ficha;
  ficha.video = video;
  li.querySelector(".opciones").hidden = true;
  const img = li.querySelector(".miniatura img");
  if (video) img.src = video.miniatura;
  else img.removeAttribute("src");
  for (const a of li.querySelectorAll(".miniatura, .video")) {
    if (video) a.href = enlaceDe(video);
    else a.removeAttribute("href");
  }
  li.querySelector(".miniatura").setAttribute("aria-label", video ? `Ver ${video.titulo} en YouTube` : "");
  li.querySelector(".tiempo").textContent = tiempo(video?.segundos);
  li.querySelector(".video").textContent = video?.titulo || "";
  li.querySelector(".canal").textContent = video?.canal || "";
  if (video) ponerEstado(ficha, video.seguro ? "bien" : "duda", video.seguro ? motivo : "Compruébala");
}

function alternarOpciones(ficha) {
  const ul = ficha.li.querySelector(".opciones");
  ul.hidden = !ul.hidden;
  if (ul.hidden) return;
  ul.replaceChildren(...ficha.videos.map((v) => {
    const boton = crear("button", { type: "button" },
      crear("img", { src: v.miniatura, alt: "" }),
      crear("span", {}, v.titulo, crear("small", { textContent: v.canal })),
      crear("small", { textContent: tiempo(v.segundos) }));
    boton.setAttribute("aria-pressed", v === ficha.video);
    boton.addEventListener("click", () => {
      elegir(ficha, Object.assign(v, { seguro: true }), "Elegida por ti");
      ficha.li.querySelector(".cambiar").focus();
    });
    return crear("li", {}, boton);
  }));
}

function resumir() {
  const cuantas = (estado) => fichas.filter((f) => f.li.dataset.estado === estado).length;
  const n = listas().length;
  const ocupadas = cuantas("ocupada");
  const fallidas = cuantas("mal");
  document.body.classList.toggle("compacta", fichas.length > COMPACTA);
  $("barra").hidden = !fichas.length && !leyendo;
  $("pista").hidden = fichas.length > 0;
  $("resumen").textContent = leyendo && !ocupadas ? "Leyendo Spotify…"
    : ocupadas ? `Buscando: ${fichas.length - ocupadas} de ${fichas.length}`
      : `${n} ${n === 1 ? "canción lista" : "canciones listas"}`;
  $("reintentar").hidden = ocupadas > 0 || fallidas < 2;
  $("reintentar").textContent = `Reintentar ${fallidas}`;
  $("vaciar").hidden = fichas.length < 2;
  $("descargar").disabled = $("copiar").disabled = !n || ocupadas > 0 || leyendo > 0;
}

$("reintentar").addEventListener("click", () => {
  const fallidas = fichas.filter((f) => f.li.dataset.estado === "mal");
  fallidas.forEach((f) => ponerEstado(f, "ocupada", "En espera"));
  cola.push(...fallidas);
  trabajar();
});

$("vaciar").addEventListener("click", () => {
  for (const f of fichas.splice(0)) f.turno++;
  cola.length = 0;
  $("canciones").replaceChildren();
  avisar();
  resumir();
  $("entrada").focus();
});

// ---------------------------------------------------------------- llevárselas

function confirmar(boton, texto) {
  boton.dataset.texto ??= boton.textContent;
  boton.textContent = texto;
  clearTimeout(boton.reloj);
  boton.reloj = setTimeout(() => { boton.textContent = boton.dataset.texto; }, 2000);
}

$("descargar").addEventListener("click", async () => {
  avisar();
  const elegidas = listas();
  // Cada lista o álbum es un paquete aparte en JDownloader.
  const grupos = new Map();
  for (const f of elegidas) {
    if (!grupos.has(f.paquete)) grupos.set(f.paquete, []);
    grupos.get(f.paquete).push({ enlace: enlaceDe(f.video), nombre: nombreDe(f) });
  }
  const [unico] = grupos.keys();
  const archivo = elegidas.length === 1 ? nombreDe(elegidas[0])
    : grupos.size === 1 && unico !== SUELTAS ? unico : `Spotify, ${elegidas.length} canciones`;
  try {
    const texto = await crearDlc([...grupos].map(([nombre, archivos]) => ({ nombre, archivos })));
    const a = crear("a", {
      href: URL.createObjectURL(new Blob([texto], { type: "application/octet-stream" })),
      download: `${archivo.replace(/[<>:"/\\|?*\x00-\x1f]/g, "-").slice(0, 90).replace(/[ .]+$/, "") || "canciones"}.dlc`,
    });
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 10000);
    confirmar($("descargar"), "Descargado");
  } catch (e) {
    avisar(e.message);
    $("aviso").scrollIntoView({ block: "center" });
  }
});

$("copiar").addEventListener("click", async () => {
  try {
    await navigator.clipboard.writeText(listas().map((f) => enlaceDe(f.video)).join("\n"));
    confirmar($("copiar"), "Copiados");
  } catch {
    avisar("El navegador no ha dejado copiar los enlaces.");
  }
});

localStorage.removeItem("clave-youtube"); // de la versión anterior
$("entrada").focus();
