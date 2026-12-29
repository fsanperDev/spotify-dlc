// Crea archivos .dlc igual que JDownloader (su clase DLCFactory), en el navegador.
//
// Los enlaces se cifran con una clave que tiene que firmar el servidor de
// JDownloader. La pareja clave y firma se pide al publicar la web y está en
// firma.json. No protege nada: cualquiera que tenga un .dlc puede abrirlo.

const bytes = (t) => new TextEncoder().encode(t);

function base64(datos) {
  const b = typeof datos === "string" ? bytes(datos) : datos;
  let binario = "";
  for (let i = 0; i < b.length; i += 8192) binario += String.fromCharCode(...b.subarray(i, i + 8192));
  return btoa(binario);
}

async function leerFirma() {
  const datos = await fetch("firma.json", { cache: "no-cache" }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
  if (!/^[0-9a-f]{16}$/.test(datos?.clave) || datos.firma?.length !== 88) {
    throw new Error("A la web le falta la firma de JDownloader. En GitHub, entra en Actions y vuelve a lanzar “Publicar la web”. Mientras tanto, usa Copiar enlaces.");
  }
  return datos;
}

function crearXml(paquetes) {
  // Todo va en base64, así que no hay nada que escapar.
  const lista = paquetes.map(({ nombre, archivos }) =>
    `<package name="${base64(nombre)}" comment="" category="${base64("various")}">` + archivos.map((a) =>
      `<file><url>${base64(a.enlace)}</url><filename>${base64(a.nombre)}</filename><size>${base64("0")}</size></file>`).join("") +
    "</package>").join("");
  return `<dlc><header><generator><app>${base64("De Spotify a JDownloader")}</app><version>${base64("1.0")}</version>` +
    `<url>${base64(location.origin)}</url></generator><tribute/><dlcxmlversion>${base64("20_02_2008")}</dlcxmlversion></header>` +
    `<content>${lista}</content></dlc>`;
}

/** `paquetes` es una lista de { nombre, archivos: [{ enlace, nombre }] }. */
export async function crearDlc(paquetes) {
  const { clave, firma } = await leerFirma();
  let texto = base64(crearXml(paquetes));
  texto = texto.padEnd(Math.ceil(texto.length / 16) * 16, " ");
  const k = await crypto.subtle.importKey("raw", bytes(clave), "AES-CBC", false, ["encrypt"]);
  const cifrado = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-CBC", iv: bytes(clave) }, k, bytes(texto)));
  // El navegador añade siempre un bloque de relleno que JDownloader no usa.
  return base64(cifrado.subarray(0, texto.length)) + firma;
}
