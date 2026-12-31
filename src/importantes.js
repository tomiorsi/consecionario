/* LA LISTA DE IMPORTANTES, SIN DEPENDER DE CHROME (Maxi, 23/12).
   La lista vive en `estado`. Acá está lo que la mantiene al día sola: desde cuándo está
   cada chat, quién sale por no haber tenido respuesta y si las etiquetas de WhatsApp
   están cortadas. Va aparte de index.js para poder probarlo sin red ni base. */

const DIA = 24 * 60 * 60 * 1000;

/* CONSIGNACIÓN NO ES PERMUTA (Maxi, 31/12: "cuando te manden fotos para una consignación,
   va al grupo de consignaciones posibles. Y cuando te manden fotos por una permuta, esas
   siguen yendo a importante"). El anuncio de consignaciones se reconoce por su texto. */
export const CLAVES_CONSIGNACION = /consign|vend[eé] tu auto|vendemos tu auto|quer[eé]s vender tu|te lo vendemos/i;
export const HABLA_DE_PERMUTA = /permut|parte de pago|diferencia|\bcambio por\b|entrego mi|(toman|reciben) (mi|el|un|usad)/i;

export function vinoDelAnuncioDeConsignacion(anuncio) {
  try {
    const a = JSON.parse(anuncio ?? 'null');
    return Boolean(a) && CLAVES_CONSIGNACION.test(`${a.titulo ?? ''} ${a.texto ?? ''}`);
  } catch { return false; }
}
export const DIAS_SIN_RESPUESTA = 7;

/* La pestaña puente deja constancia cada 15 minutos; a los 45 sin nada, está cortada. */
export const CORTE_ETIQUETAS = 45 * 60 * 1000;

/* Las fechas de D1 vienen en UTC y sin zona ("2026-12-23 14:05:00"). */
export const aMs = (s) => {
  const t = String(s ?? '');
  return Date.parse(/Z$|[+-]\d\d:\d\d$/.test(t) ? t : `${t.replace(' ', 'T')}Z`);
};

/* GUARDAR LA LISTA, SIEMPRE POR ACÁ. Anota desde cuándo está cada uno y olvida al que
   salió. El que vuelve a entrar deja de figurar como sacado: si no, quedaba en la lista
   del panel pero la etiqueta de WhatsApp no se le volvía a poner. */
export async function guardarImportantes({ leer, guardar }, nueva, ahora = Date.now()) {
  const lista = [...new Set(nueva)];
  const antes = (await leer('importantes_desde')) ?? {};
  const hoy = new Date(ahora).toISOString();
  await guardar('importantes', lista);
  await guardar('importantes_desde', Object.fromEntries(lista.map((id) => [id, antes[id] ?? hoy])));

  const sacados = (await leer('importantes_sacados')) ?? [];
  const vuelven = new Set(sacados.filter((id) => lista.includes(id)));
  if (vuelven.size) {
    await guardar('importantes_sacados', sacados.filter((id) => !vuelven.has(id)));
    const puestas = (await leer('etiquetas_puestas')) ?? [];
    await guardar('etiquetas_puestas', puestas.filter((p) => {
      const [id, etiqueta] = String(p).split('|');
      return !(vuelven.has(Number(id)) && /^-?Importante$/.test(etiqueta));
    }));
  }
  return lista;
}

/* A LOS 7 DÍAS SIN RESPUESTA, SALE (Maxi, 26/11: "si en 7 días no se le respondió, se la
   sacás y vuelve a general"). Sale si nadie del equipo le escribió desde que entró Y la
   charla está quieta hace 7 días: al que mandó algo ayer no se lo saca. Si el equipo le
   respondió, queda. El que ya estaba sin fecha empieza a contar hoy.
   `datosDe(id, desde)` devuelve { ultimo, respondio }, o null si el chat se borró. */
export async function sacarSinRespuesta(manos, datosDe, ahora = Date.now()) {
  const lista = (await manos.leer('importantes')) ?? [];
  const desde = (await manos.leer('importantes_desde')) ?? {};
  const limite = ahora - DIAS_SIN_RESPUESTA * DIA;
  const vencidos = new Set();
  for (const id of lista) {
    if (!desde[id] || aMs(desde[id]) > limite) continue;
    const d = await datosDe(id, desde[id]);
    if (!d || (!d.respondio && aMs(d.ultimo) <= limite)) vencidos.add(id);
  }
  /* Se vuelve a leer: mientras se miraban las charlas pudo entrar una foto. */
  const actual = (await manos.leer('importantes')) ?? [];
  if (vencidos.size) {
    const sacados = (await manos.leer('importantes_sacados')) ?? [];
    await manos.guardar('importantes_sacados', [...new Set([...sacados, ...vencidos])].slice(-2000));
    const antes = (await manos.leer('importantes_vencidos')) ?? [];
    await manos.guardar('importantes_vencidos', [...new Set([...antes, ...vencidos])].slice(-90));
  }
  await guardarImportantes(manos, actual.filter((id) => !vencidos.has(id)), ahora);
  return [...vencidos];
}

export function estadoEtiquetas(latido, ahora = Date.now()) {
  const cuando = latido?.cuando ?? null;
  return { cuando, cortadas: !cuando || ahora - aMs(cuando) > CORTE_ETIQUETAS };
}
