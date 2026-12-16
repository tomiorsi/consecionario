/* LO QUE SALE SOLO EN INSTAGRAM: historias y reels de prueba.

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

   SI NO SALE, SE AVISA EN EL PANEL. Reintenta en las vueltas siguientes
   y a las 3 horas la da por perdida: una historia de las 9 no sale de
   noche. */

export const TIPOS_IG = ['STORIES', 'TRIAL_REEL'];
const MIN = 60 * 1000;
const VENCE = 3 * 60 * MIN;
const ANTES = 40 * MIN;

/* Lo que se le pide a Instagram para cada tipo. El reel de prueba no
   pasa solo a los seguidores (MANUAL): eso lo decide Maxi. */
export function pedidoDe(p, sitio) {
  const video_url = `${sitio}/fotos/${p.clave}`;
  if (p.tipo === 'STORIES') return { media_type: 'STORIES', video_url };
  return {
    media_type: 'REELS', video_url, caption: p.texto || '',
    trial_params: { graduation_strategy: 'MANUAL' },
  };
}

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
  const cual = (p) => `${p.tipo === 'STORIES' ? 'la historia' : 'el reel de prueba'} ${p.nombre}`;

  const crear = async (p) => {
    const r = await h.ig('/me/media', { method: 'POST', body: JSON.stringify(pedidoDe(p, h.sitio)) });
    if (!r?.id) throw new Error('Instagram no devolvió el video');
    await anotar(p.id, { contenedor: r.id, error: null });
    return r.id;
  };
  const comoEsta = async (c) => h.ig(`/${c}?fields=status_code,status`);

  for (const p of vencidas) {
    await anotar(p.id, { estado: 'vencida' });
    await h.avisar(`No salió ${cual(p)} en Instagram${p.error ? `: ${p.error}` : ''}`);
  }

  if (publicar) {
    for (const p of salen) {
      try {
        let c = p.contenedor || await crear(p);
        let e = await comoEsta(c);
        /* El video preparado se venció o falló: se arma otro, una vez. */
        if (['ERROR', 'EXPIRED'].includes(e?.status_code)) { c = await crear(p); e = await comoEsta(c); }
        for (let i = 0; i < 24 && e?.status_code === 'IN_PROGRESS'; i++) {
          await h.dormir(5000);
          e = await comoEsta(c);
        }
        let media = null;
        if (e?.status_code === 'FINISHED') {
          media = (await h.ig('/me/media_publish', { method: 'POST', body: JSON.stringify({ creation_id: c }) }))?.id ?? null;
        } else if (e?.status_code !== 'PUBLISHED') {
          throw new Error(e?.status || `El video quedó en ${e?.status_code}`);
        }
        await anotar(p.id, { estado: 'publicada', media, error: null, salio: new Date(ahora).toISOString() });
        await h.borrar(p.clave).catch(() => {});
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
