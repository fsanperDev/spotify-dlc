// Saca de un texto los enlaces de Spotify: canciones, álbumes y listas.
const ENLACE = /(?:open\.spotify\.com\/(?:intl-[\w-]+\/)?(?:embed\/)?(?:user\/[^/\s]+\/)?|spotify:)(track|album|playlist)[/:]([A-Za-z0-9]{22})/g;

export const pareceEnlace = (texto) => /spotify[.:]|https?:\/\//i.test(texto);

export function enlacesDe(texto) {
  const enlaces = new Map([...texto.matchAll(ENLACE)].map(([, tipo, id]) => [tipo + id, { tipo, id }]));
  if (enlaces.size) return { enlaces: [...enlaces.values()] };
  if (/spotify\.(link|app\.link)/i.test(texto)) {
    return { error: "Ese enlace es corto y no se puede seguir. Ábrelo y copia la dirección que empieza por open.spotify.com." };
  }
  return { error: "Ese enlace no es de una canción, un álbum o una lista de Spotify." };
}
