/* LO QUE SALE SOLO EN INSTAGRAM: historias, reels, reels de prueba,
   carruseles y fotos.

   16/12, Maxi: tres reels de prueba por día (7:00, 15:00 y 21:30), un
   modelo distinto cada día, las historias en automático, y "la idea es
   que no me cobre nada". El plan gratis de Metricool publica 20 por mes;
   la API de Instagram deja 50 por día con la llave que ya tenemos.

   CÓMO FUNCIONA. La lista vive en `estado.programadas` (una sola fila,
   se lee por su clave) y el video en R2. El reloj pasa cada media hora,
   así que las horas tienen que ser en punto o y media:
   - media hora antes le da el video a Instagram para que lo procese;
   - a la hora publica, en orden.

   NUNCA DOS VECES. Antes de publicar se le pregunta a Instagram cómo
   está ese video: si ya figura publicado (salió, pero se cortó antes de
   anotarlo) sólo se anota.

   EL CARRUSEL (16/12, Maxi: "sí, sumala a la web") lleva de 2 a 10
   fotos o videos en `claves`. Instagram pide primero cada uno por
   separado y, cuando están todos listos, el carrusel que los junta.

   SI NO SALE, SE AVISA EN EL PANEL. Reintenta en las vueltas siguientes
   y a las 3 horas la da por perdida: una historia de las 9 no sale de
   noche. */

export const TIPOS_IG = ['STORIES', 'TRIAL_REEL', 'REEL', 'FOTO', 'CARRUSEL'];
const NOMBRE_TIPO = {
  STORIES: 'la historia', TRIAL_REEL: 'el reel de prueba', REEL: 'el reel', FOTO: 'la foto', CARRUSEL: 'el carrusel',
};
export const archivosProgramados = (p) => p.claves ?? [p.clave];
const esVideo = (clave) => clave.endsWith('.mp4');
const MIN = 60 * 1000;
const VENCE = 3 * 60 * MIN;
const ANTES = 40 * MIN;

/* Lo que se le pide a Instagram para cada tipo. El reel de prueba no
   pasa solo a los seguidores (MANUAL): eso lo decide Maxi. */
export function pedidoDe(p, sitio) {
  const video_url = `${sitio}/fotos/${p.clave}`;
  if (p.tipo === 'STORIES') return { media_type: 'STORIES', video_url };
  if (p.tipo === 'FOTO') return { image_url: video_url, caption: p.texto || '' };
  /* La tapa del reel se toma un segundo y medio después del arranque:
     los videos empiezan en negro y quedaría un cuadro negro en el perfil. */
  if (p.tipo === 'REEL') {
    return { media_type: 'REELS', video_url, caption: p.texto || '', share_to_feed: true, thumb_offset: 1500 };
  }
  return {
    media_type: 'REELS', video_url, caption: p.texto || '',
    trial_params: { graduation_strategy: 'MANUAL' },
  };
}

/* Cada foto o video de adentro del carrusel. */
export const pedidoDeHijo = (clave, sitio) => (esVideo(clave)
  ? { media_type: 'VIDEO', video_url: `${sitio}/fotos/${clave}`, is_carousel_item: true }
  : { image_url: `${sitio}/fotos/${clave}`, is_carousel_item: true });

const porHora = (a, b) => Date.parse(a.cuando) - Date.parse(b.cuando) || (a.orden - b.orden);

/* Qué toca en esta vuelta. */
export function repartir(lista, ahora, antes = ANTES) {
  const vivas = lista.filter((p) => p.estado === 'espera').sort(porHora);
  const t = (p) => Date.parse(p.cuando);
  return {
    vencidas: vivas.filter((p) => t(p) < ahora - VENCE),
    salen: vivas.filter((p) => t(p) >= ahora - VENCE && t(p) <= ahora + MIN),
    preparar: vivas.filter((p) => t(p) > ahora + MIN && t(p) <= ahora + antes && !p.contenedor),
  };
}

/* `h`: ig(camino, opciones), leer(), guardar(lista), avisar(texto),
   borrar(clave), dormir(ms), sitio. */
export async function correrProgramadas(h, { ahora = Date.now(), antes = ANTES, publicar = true } = {}) {
  const lista = await h.leer();
  if (!lista.some((p) => p.estado === 'espera')) return { nada: true };
  const { vencidas, salen, preparar } = repartir(lista, ahora, antes);

  /* Se relee antes de escribir: mientras se espera a Instagram alguien
     pudo agregar o sacar otra. */
  const anotar = async (id, cambios) => {
    const hoy = await h.leer();
    await h.guardar(hoy.map((p) => (p.id === id ? { ...p, ...cambios } : p)));
  };
  const cual = (p) => `${NOMBRE_TIPO[p.tipo] ?? 'la publicación'} ${p.nombre}`;

  const comoEsta = async (c) => h.ig(`/${c}?fields=status_code,status`);
  const esperar = async (c) => {
    let e = await comoEsta(c);
    for (let i = 0; i < 24 && e?.status_code === 'IN_PROGRESS'; i++) {
      await h.dormir(5000);
      e = await comoEsta(c);
    }
    return e;
  };
  const pedir = async (cuerpo) => {
    const r = await h.ig('/me/media', { method: 'POST', body: JSON.stringify(cuerpo) });
    if (!r?.id) throw new Error('Instagram no devolvió la publicación');
    return r.id;
  };
  const crear = async (p) => {
    let pedido;
    if (p.tipo === 'CARRUSEL') {
      const children = [];
      for (const clave of p.claves) children.push(await pedir(pedidoDeHijo(clave, h.sitio)));
      for (const [i, c] of children.entries()) {
        const e = await esperar(c);
        if (e?.status_code !== 'FINISHED') throw new Error(`La ${i + 1} del carrusel: ${e?.status || e?.status_code}`);
      }
      pedido = { media_type: 'CAROUSEL', children, caption: p.texto || '' };
    } else pedido = pedidoDe(p, h.sitio);
    const id = await pedir(pedido);
    await anotar(p.id, { contenedor: id, error: null });
    return id;
  };

  for (const p of vencidas) {
    await anotar(p.id, { estado: 'vencida' });
    await h.avisar(`No salió ${cual(p)} en Instagram${p.error ? `: ${p.error}` : ''}`);
  }

  if (publicar) {
    for (const p of salen) {
      try {
        let c = p.contenedor || await crear(p);
        let e = await esperar(c);
        /* El video preparado se venció o falló: se arma otro, una vez. */
        if (['ERROR', 'EXPIRED'].includes(e?.status_code)) { c = await crear(p); e = await esperar(c); }
        let media = null;
        if (e?.status_code === 'FINISHED') {
          media = (await h.ig('/me/media_publish', { method: 'POST', body: JSON.stringify({ creation_id: c }) }))?.id ?? null;
        } else if (e?.status_code !== 'PUBLISHED') {
          throw new Error(e?.status || `El video quedó en ${e?.status_code}`);
        }
        await anotar(p.id, { estado: 'publicada', media, error: null, salio: new Date(ahora).toISOString() });
        await h.borrar(archivosProgramados(p)).catch(() => {});
      } catch (err) {
        await anotar(p.id, { error: String(err?.message ?? err).slice(0, 300) });
      }
    }
  }

  for (const p of preparar) {
    try { await crear(p); }
    catch (err) { await anotar(p.id, { error: String(err?.message ?? err).slice(0, 300) }); }
  }
  return { salieron: publicar ? salen.length : 0, preparadas: preparar.length, vencidas: vencidas.length };
}
