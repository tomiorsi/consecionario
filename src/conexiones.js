/* CONEXIONES Y MODERACIÓN — /admin/connections

   Una pantalla del panel, EN INGLÉS A PROPÓSITO: es la que miran los
   revisores de Meta (piden la interfaz en inglés) y la que usa el equipo
   para ver qué cuenta y qué página están conectadas, contestar un privado
   y moderar los comentarios de una publicación.

   CADA BOTÓN HACE UNA LLAMADA DE VERDAD A META y muestra qué contestó. La
   revisión del 11/11/2026 se rechazó justamente por mostrar capturas fijas
   ("static examples were shown instead of a live interaction").

   Qué permiso ejercita cada bloque:
     · Instagram account ........ instagram_business_basic
     · Facebook Pages ........... pages_show_list
     · Webhook subscription ..... pages_manage_metadata
     · Direct messages .......... instagram_business_manage_messages / pages_messaging
     · Comment moderation ....... instagram_business_manage_comments

   DATOS DE PERSONAS: la pantalla no lista conversaciones. Se abre UNA, por
   usuario exacto, y el usuario viaja en el cuerpo del pedido, nunca en la
   dirección (CLAUDE.md, punto 9). Nada de esto se anota en el log. */

const soloDigitos = (v) => (/^\d{5,40}$/.test(String(v ?? '')) ? String(v) : null);
const corto = (v, max) => String(v ?? '').trim().slice(0, max);

export async function rutasConexiones(peticion, env, ruta, metodo, a) {
  const { json, error, igLlamar, fbLlamar, fbComoPagina, paginaId } = a;
  const cuerpo = metodo === 'POST' ? await peticion.json().catch(() => ({})) : {};
  const q = new URL(peticion.url).searchParams;
  /* Lo que contestó Meta vuelve tal cual al panel: es lo que hay que ver. */
  const deMeta = async (hacer) => {
    try { return json({ ok: true, meta: await hacer() }); }
    catch (e) { return json({ ok: false, error: String(e?.message ?? e).slice(0, 300) }, 502); }
  };

  /* QUÉ ESTÁ CONECTADO. Tres preguntas a Meta, cada una con su permiso. */
  if (ruta === '/api/admin/conexiones/estado' && metodo === 'GET') {
    const salida = { pagina_elegida: paginaId };
    await Promise.all([
      igLlamar(env, '/me?fields=user_id,username,name,account_type,followers_count,media_count')
        .then((d) => { salida.instagram = d; }, (e) => { salida.instagram_error = e?.message; }),
      fbLlamar(env, '/me/accounts?fields=id,name,category,tasks&limit=25')
        .then((d) => { salida.paginas = d?.data ?? []; }, (e) => { salida.paginas_error = e?.message; }),
      fbComoPagina(env, `/${paginaId}/subscribed_apps`)
        .then((d) => { salida.suscripcion = d?.data ?? []; }, (e) => { salida.suscripcion_error = e?.message; }),
    ]);
    return json(salida);
  }

  /* SUSCRIBIR LA PÁGINA A LOS AVISOS. `subscribed_fields` reemplaza la
     lista, no le suma: van siempre los cinco (ver /api/admin/facebook/suscribir). */
  if (ruta === '/api/admin/conexiones/suscribir' && metodo === 'POST') {
    const pagina = soloDigitos(cuerpo.pagina);
    if (!pagina || pagina !== paginaId) return error('Esa no es la página de este panel');
    const campos = ['messages', 'message_echoes', 'messaging_postbacks', 'messaging_referrals', 'feed'];
    return deMeta(async () => {
      const r = await fbComoPagina(env, `/${pagina}/subscribed_apps?subscribed_fields=${campos.join(',')}`, { method: 'POST' });
      return { ...r, subscribed: (await fbComoPagina(env, `/${pagina}/subscribed_apps`))?.data ?? [] };
    });
  }

  /* ABRIR UNA CONVERSACIÓN POR USUARIO EXACTO. Sólo entre las de los
     últimos 30 días, que es lo que el índice `conversaciones_recientes`
     deja leer sin recorrer la tabla entera. */
  if (ruta === '/api/admin/conexiones/buscar' && metodo === 'POST') {
    const canal = cuerpo.canal === 'messenger' ? 'messenger' : 'instagram';
    const usuario = corto(cuerpo.usuario, 60).replace(/^@/, '');
    if (!usuario) return error('Falta el usuario');
    const { results } = await env.DB.prepare(
      `SELECT id, canal, nombre, ultimo FROM conversaciones
        WHERE ultimo > datetime('now','-30 days') AND canal = ? AND nombre = ? COLLATE NOCASE
        ORDER BY ultimo DESC LIMIT 3`
    ).bind(canal, usuario).all();
    return json({ chats: results ?? [] });
  }

  /* EL HILO, CON EL ID QUE LE PUSO META A CADA MENSAJE: es la prueba de
     que lo que se mandó llegó a Meta y no quedó sólo en nuestra base. */
  if (ruta === '/api/admin/conexiones/hilo' && metodo === 'GET') {
    const id = Number(q.get('id'));
    if (!Number.isInteger(id) || id < 1) return error('Falta la conversación');
    const chat = await env.DB.prepare('SELECT id, canal, nombre FROM conversaciones WHERE id = ?').bind(id).first();
    if (!chat || !['instagram', 'messenger'].includes(chat.canal)) return error('No está', 404);
    const { results } = await env.DB.prepare(
      `SELECT id, direccion, autor, texto, creado, externo_id FROM mensajes
        WHERE conversacion_id = ? AND clase = 'mensaje' ORDER BY creado DESC, id DESC LIMIT 12`
    ).bind(id).all();
    const abierta = (results ?? []).some((m) => m.direccion === 'entrante'
      && Date.parse(m.creado.replace(' ', 'T') + 'Z') > Date.now() - 24 * 3600 * 1000);
    return json({ chat, abierta, mensajes: (results ?? []).reverse() });
  }

  /* ── COMENTARIOS DE INSTAGRAM ─────────────────────────────────────
     Lo que deja hacer la API: leer, comentar, responder, ocultar o
     mostrar, y borrar. EDITAR EL TEXTO DE UN COMENTARIO NO EXISTE en la
     API de Instagram; el cambio que sí se puede hacer sobre un
     comentario ya puesto es ocultarlo o volver a mostrarlo. */
  if (ruta === '/api/admin/conexiones/publicaciones' && metodo === 'GET') {
    return deMeta(async () => (await igLlamar(env,
      '/me/media?fields=id,caption,media_type,thumbnail_url,media_url,permalink,comments_count,timestamp&limit=8'))?.data ?? []);
  }

  if (ruta === '/api/admin/conexiones/comentarios' && metodo === 'GET') {
    const media = soloDigitos(q.get('media'));
    if (!media) return error('Falta la publicación');
    return deMeta(async () => {
      const d = (await igLlamar(env,
        `/${media}/comments?fields=id,text,username,timestamp,hidden,from,replies{id,text,username,from,timestamp,hidden}&limit=25`))?.data ?? [];
      /* Meta devuelve cada respuesta DOS veces: colgada de su comentario y
         suelta en la lista. Se deja sólo la colgada. */
      const colgadas = new Set(d.flatMap((c) => (c.replies?.data ?? []).map((r) => r.id)));
      return d.filter((c) => !colgadas.has(c.id));
    });
  }

  if (ruta === '/api/admin/conexiones/comentar' && metodo === 'POST') {
    const media = soloDigitos(cuerpo.media);
    const comentario = soloDigitos(cuerpo.comentario);
    const mensaje = corto(cuerpo.texto, 300);
    if ((!media && !comentario) || !mensaje) return error('Falta la publicación o el texto');
    /* Con `comentario` es una respuesta colgada de ese comentario; sin
       él, un comentario nuevo en la publicación. */
    const camino = comentario ? `/${comentario}/replies` : `/${media}/comments`;
    return deMeta(() => igLlamar(env, `${camino}?message=${encodeURIComponent(mensaje)}`, { method: 'POST' }));
  }

  if (ruta === '/api/admin/conexiones/ocultar' && metodo === 'POST') {
    const comentario = soloDigitos(cuerpo.comentario);
    if (!comentario) return error('Falta el comentario');
    return deMeta(async () => {
      const r = await igLlamar(env, `/${comentario}?hide=${cuerpo.ocultar === false ? 'false' : 'true'}`, { method: 'POST' });
      const ahora = await igLlamar(env, `/${comentario}?fields=id,hidden`).catch(() => null);
      return { ...r, hidden: ahora?.hidden ?? null };
    });
  }

  if (ruta === '/api/admin/conexiones/borrar' && metodo === 'POST') {
    const comentario = soloDigitos(cuerpo.comentario);
    if (!comentario) return error('Falta el comentario');
    return deMeta(() => igLlamar(env, `/${comentario}`, { method: 'DELETE' }));
  }

  return null;
}
