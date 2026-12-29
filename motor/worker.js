// Motor de la web: un Cloudflare Worker gratuito, sin claves ni cuentas de Google.
//
// Hace las dos cosas que el navegador tiene prohibidas:
//   GET /spotify?tipo=playlist&id=…     lee una canción, un álbum o una lista pública
//   GET /buscar?q=…&tipo=canciones      busca en YouTube Music (o tipo=videos)
//
// Usa las páginas y la búsqueda públicas de Spotify y YouTube Music, que no son API
// oficiales. Si alguna cambia y deja de funcionar, el arreglo va en este archivo.

// Webs que pueden usar el motor. Para dejar solo la tuya, cambia la primera línea por
// "https://tu-usuario.github.io".
const PERMITIDAS = [
  /^https:\/\/[a-z0-9-]+\.github\.io$/i,
  /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/,
];

const LIMITE_LISTA = 100; // Spotify no enseña más en su página de insertar
const FILTROS = { canciones: "EgWKAQIIAWoMEA4QChADEAQQCRAF", videos: "EgWKAQIQAWoMEA4QChADEAQQCRAF" };

class Fallo extends Error {
  constructor(texto, estado = 502) {
    super(texto);
    this.estado = estado;
  }
}

export default {
  async fetch(peticion) {
    const origen = peticion.headers.get("Origin");
    const permitida = !origen || PERMITIDAS.some((p) => (typeof p === "string" ? p === origen : p.test(origen)));
    const responder = (datos, status = 200) => Response.json(datos, {
      status,
      headers: { Vary: "Origin", ...(origen && permitida && { "Access-Control-Allow-Origin": origen }) },
    });
    if (!permitida) return responder({ error: "Esta web no puede usar el motor." }, 403);
    if (peticion.method !== "GET") return responder({ error: "Solo GET." }, 405);

    const url = new URL(peticion.url);
    const dato = (nombre) => url.searchParams.get(nombre)?.trim() || "";
    try {
      if (url.pathname === "/") return responder({ motor: "spotify-a-dlc" });
      if (url.pathname === "/buscar") return responder({ videos: await buscar(dato("q"), dato("tipo")) });
      if (url.pathname === "/spotify") return responder(await leerSpotify(dato("tipo"), dato("id")));
      return responder({ error: "No existe." }, 404);
    } catch (e) {
      if (e instanceof Fallo) return responder({ error: e.message }, e.estado);
      console.error(e);
      return responder({ error: "El motor ha fallado. Reintenta en un momento." }, 500);
    }
  },
};

async function pedir(servicio, url, opciones) {
  let r;
  try {
    r = await fetch(url, { ...opciones, signal: AbortSignal.timeout(12000) });
  } catch {
    throw new Fallo(`${servicio} no responde. Reintenta en un momento.`);
  }
  if (r.status === 429) throw new Fallo(`${servicio} pide ir más despacio. Espera un poco y reintenta.`, 429);
  return r;
}

// ---------------------------------------------------------------- Spotify

async function leerSpotify(tipo, id) {
  if (!["track", "album", "playlist"].includes(tipo) || !/^[A-Za-z0-9]{22}$/.test(id)) {
    throw new Fallo("El enlace no es válido.", 400);
  }
  const cabeceras = { headers: { "User-Agent": "Mozilla/5.0", "Accept-Language": "es" } };
  const r = await pedir("Spotify", `https://open.spotify.com/embed/${tipo}/${id}`, cabeceras);
  const noEsta = new Fallo("Spotify no enseña ese enlace. Puede ser privado o no existir.", 404);
  if (r.status === 404) throw noEsta;
  if (!r.ok) throw new Fallo(`Spotify ha respondido con un error (${r.status}).`);
  let pagina;
  try {
    pagina = JSON.parse(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/.exec(await r.text())[1]).props.pageProps;
  } catch {
    throw new Fallo("Spotify ha cambiado su página y el motor no puede leerla.");
  }
  const e = pagina?.state?.data?.entity;
  if (!e) throw noEsta;

  const caratula = [...(e.visualIdentity?.image || []), ...(e.coverArt?.sources || [])]
    .map((i) => i.url).find((u) => u?.startsWith("https://")) || null;
  const titulo = e.name || e.title || "";
  if (tipo === "track") return { titulo, caratula, canciones: [cancion(e, id)], total: 1 };

  const filas = e.trackList || [];
  const canciones = filas.filter((c) => c.uri?.startsWith("spotify:track:")).map((c) => cancion(c, c.uri.split(":")[2]));
  if (!canciones.length) throw new Fallo("No hay canciones en ese enlace.", 404);
  // La página normal dice cuántas hay en realidad.
  let total = canciones.length;
  if (filas.length >= LIMITE_LISTA) {
    const texto = await pedir("Spotify", `https://open.spotify.com/${tipo}/${id}`, cabeceras).then((p) => p.text()).catch(() => "");
    total = Math.max(total, Number(/<meta name="music:song_count" content="(\d+)"/.exec(texto)?.[1]) || 0);
  }
  return { titulo, caratula, canciones, total, recortada: filas.length >= LIMITE_LISTA };
}

function cancion(c, id) {
  // En las listas, los artistas vienen juntos: "Uno,\u00a0Otro".
  const artistas = c.artists?.length ? c.artists.map((a) => a.name) : (c.subtitle || "").split(/,\s*/);
  return {
    id,
    titulo: c.title || c.name || "",
    artista: artistas.filter(Boolean).join(", "),
    segundos: Math.round((c.duration || 0) / 1000),
  };
}

// ---------------------------------------------------------------- YouTube Music

async function buscar(texto, tipo) {
  const filtro = FILTROS[tipo || "canciones"];
  if (!texto || texto.length > 200 || !filtro) throw new Fallo("La búsqueda no es válida.", 400);
  const version = `1.${new Date().toISOString().slice(0, 10).replaceAll("-", "")}.01.00`;
  const r = await pedir("YouTube", "https://music.youtube.com/youtubei/v1/search?prettyPrint=false", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36",
    },
    body: JSON.stringify({
      context: { client: { clientName: "WEB_REMIX", clientVersion: version, hl: "es", gl: "ES" } },
      query: texto,
      params: filtro,
    }),
  });
  if (!r.ok) throw new Fallo(`YouTube ha respondido con un error (${r.status}).`);
  const datos = await r.json().catch(() => null);
  if (!datos?.contents) throw new Fallo("YouTube ha dado una respuesta vacía. Reintenta en un momento.");
  const videos = new Map();
  for (const fila of filasDe(datos.contents)) {
    const v = leerFila(fila);
    if (v && !videos.has(v.id)) videos.set(v.id, v);
  }
  return [...videos.values()].slice(0, 12);
}

/** YouTube cambia las estanterías de sitio: las filas se buscan por su nombre. */
function* filasDe(nodo) {
  if (!nodo || typeof nodo !== "object") return;
  for (const [clave, valor] of Object.entries(nodo)) {
    if (clave === "musicResponsiveListItemRenderer") yield valor;
    else yield* filasDe(valor);
  }
}

function leerFila(fila) {
  const columnas = (fila.flexColumns || []).map((c) => c.musicResponsiveListItemFlexColumnRenderer?.text?.runs || []);
  const texto = (trozos) => trozos.map((t) => t.text).join("").trim();
  const titulo = texto(columnas[0] || []);
  const id = fila.playlistItemData?.videoId || columnas[0]?.[0]?.navigationEndpoint?.watchEndpoint?.videoId;
  if (!titulo || !id) return null;
  // "Artista, Otro • Álbum • 3:35" o "Canal • 1,2 M visualizaciones • 3:35"
  const partes = [[]];
  for (const t of columnas[1] || []) {
    if (t.text.trim() === "•") partes.push([]);
    else partes.at(-1).push(t);
  }
  const duracion = partes.map(texto).find((t) => /^(\d+:)?\d{1,2}:\d{2}$/.test(t));
  const miniaturas = fila.thumbnail?.musicThumbnailRenderer?.thumbnail?.thumbnails || [];
  return {
    id,
    titulo,
    canal: texto(partes[0]),
    segundos: duracion ? duracion.split(":").reduce((s, n) => s * 60 + Number(n), 0) : 0,
    miniatura: miniaturas.at(-1)?.url || `https://i.ytimg.com/vi/${id}/mqdefault.jpg`,
  };
}
