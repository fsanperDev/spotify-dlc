// Habla con el motor (motor/worker.js), que vive en Cloudflare.
import { MOTOR } from "./config.js";

const GUARDADO = "motor";
export class FaltaMotor extends Error {}

export const direccion = () => localStorage.getItem(GUARDADO) || MOTOR;

export async function pedir(ruta, datos = {}, signal) {
  const base = direccion();
  if (!base) throw new FaltaMotor("Falta la dirección de tu motor de búsqueda.");
  const plazo = AbortSignal.timeout(25000);
  let r;
  try {
    r = await fetch(`${base.replace(/\/+$/, "")}${ruta}?${new URLSearchParams(datos)}`, { signal: signal ? AbortSignal.any([signal, plazo]) : plazo });
  } catch (e) {
    if (signal?.aborted) throw e;
    throw new Error("El motor de búsqueda no responde. Comprueba tu conexión y su dirección en Ajustes.");
  }
  const cuerpo = await r.json().catch(() => null);
  if (r.ok && cuerpo) return cuerpo;
  throw new Error(cuerpo?.error || (r.status === 429 ? "Has llegado al tope diario gratuito de Cloudflare. Se renueva cada noche." : `El motor de búsqueda ha fallado (${r.status}).`));
}

/** Comprueba una dirección y la guarda solo si es la del motor. */
export async function guardar(texto) {
  let url;
  try {
    url = new URL(/^https?:/i.test(texto) ? texto : `https://${texto}`).origin;
  } catch {
    throw new Error("Eso no es una dirección web.");
  }
  const r = await fetch(url, { signal: AbortSignal.timeout(15000) }).then((x) => x.json()).catch(() => null);
  if (r?.motor !== "spotify-a-dlc") throw new Error("Ahí no responde el motor. Copia la dirección que te da Cloudflare, terminada en workers.dev.");
  localStorage.setItem(GUARDADO, url);
}
