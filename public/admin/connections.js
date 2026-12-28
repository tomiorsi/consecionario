/* La pantalla /admin/connections. Ver src/conexiones.js para el porqué.
   Todo texto que viene de afuera entra con textContent, nunca como HTML. */
(() => {
  const $ = (s) => document.querySelector(s);
  const el = (etiqueta, props = {}, hijos = []) => {
    const e = Object.assign(document.createElement(etiqueta), props);
    for (const h of [].concat(hijos)) if (h != null) e.append(h);
    return e;
  };
  const hora = (t) => {
    if (!t) return '';
    const d = new Date(/[zZ]|[+-]\d\d:?\d\d$/.test(t) ? t : String(t).replace(' ', 'T') + 'Z');
    return d.toLocaleString('en-GB', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });
  };
  const estado = (donde, texto, bien) => {
    const e = $(donde);
    e.textContent = texto || '';
    e.className = 'estado' + (texto ? (bien ? ' bien' : ' mal') : '');
  };

  /* EL REGISTRO: qué se le pidió a Meta y qué contestó. */
  const anotar = (llamada, bien, respuesta) => {
    const fila = el('div', {}, [
      el('b', { className: bien ? '' : 'mal', textContent: bien ? '200 OK  ' : 'ERROR  ' }),
      llamada,
      el('br'),
      el('i', { textContent: new Date().toLocaleTimeString('en-GB') + ' · ' + String(respuesta ?? '').slice(0, 220) }),
    ]);
    $('#registro').prepend(fila);
  };

  const pedir = async (camino, llamada, cuerpo) => {
    const r = await fetch('/api/admin/conexiones/' + camino, cuerpo
      ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(cuerpo) }
      : {});
    const d = await r.json().catch(() => ({}));
    const bien = r.ok && d.ok !== false;
    if (llamada) anotar(llamada, bien, bien ? JSON.stringify(d.meta ?? d) : (d.error || 'HTTP ' + r.status));
    if (!bien) throw new Error(d.error || 'The request failed (HTTP ' + r.status + ')');
    return d;
  };

  /* ── pestañas ── */
  let cargoPublicaciones = false;
  for (const b of document.querySelectorAll('nav button')) {
    b.addEventListener('click', () => {
      for (const o of document.querySelectorAll('nav button')) o.setAttribute('aria-pressed', String(o === b));
      for (const v of document.querySelectorAll('[data-vista]')) v.classList.toggle('oculto-del-todo', v.dataset.vista !== b.dataset.ver);
      if (b.dataset.ver === 'comentarios' && !cargoPublicaciones) { cargoPublicaciones = true; traerPublicaciones(); }
    });
  }

  /* ── 1 · lo conectado ── */
  let pagina = null;
  const pintarSuscripcion = (lista, fallo) => {
    const caja = $('#suscripcion');
    caja.replaceChildren();
    if (fallo) { caja.append(el('p', { className: 'ayuda', textContent: fallo })); return; }
    if (!lista.length) { caja.append(el('p', { className: 'ayuda', textContent: 'The Page is not subscribed to any app.' })); return; }
    for (const a of lista) {
      caja.append(el('div', { className: 'fila' }, [
        el('span', { className: 'punto' }),
        el('div', { className: 'cuerpo' }, [
          el('strong', { textContent: a.name || 'App ' + a.id }),
          el('small', { textContent: 'Subscribed fields: ' + (a.subscribed_fields || []).join(', ') }),
        ]),
      ]));
    }
  };

  const traerEstado = async () => {
    const d = await pedir('estado');
    pagina = d.pagina_elegida;

    anotar('GET /me?fields=user_id,username,name,account_type', !d.instagram_error, d.instagram_error || JSON.stringify(d.instagram));
    const ig = $('#cuentaIg');
    ig.replaceChildren();
    if (d.instagram) {
      ig.append(el('div', { className: 'fila' }, [
        el('span', { className: 'punto' }),
        el('div', { className: 'cuerpo' }, [
          el('strong', { textContent: '@' + d.instagram.username + (d.instagram.name ? ' · ' + d.instagram.name : '') }),
          el('small', { textContent: 'Account ID ' + d.instagram.user_id + ' · ' + (d.instagram.account_type || '') +
            ' · ' + (d.instagram.media_count ?? '?') + ' posts' }),
        ]),
        el('span', { className: 'etiqueta', textContent: 'Connected' }),
      ]));
    } else ig.append(el('p', { className: 'ayuda', textContent: d.instagram_error || 'Not connected' }));

    anotar('GET /me/accounts?fields=id,name,category,tasks', !d.paginas_error, d.paginas_error || JSON.stringify(d.paginas));
    const pg = $('#paginas');
    pg.replaceChildren();
    for (const p of d.paginas || []) {
      const elegida = p.id === pagina;
      pg.append(el('label', { className: 'fila' }, [
        el('input', { type: 'radio', name: 'pagina', checked: elegida, disabled: !elegida }),
        el('div', { className: 'cuerpo' }, [
          el('strong', { textContent: p.name }),
          el('small', { textContent: 'Page ID ' + p.id + (p.category ? ' · ' + p.category : '') }),
        ]),
        elegida ? el('span', { className: 'etiqueta', textContent: 'Selected Page' }) : null,
      ]));
    }
    if (!(d.paginas || []).length) pg.append(el('p', { className: 'ayuda', textContent: d.paginas_error || 'No Pages returned.' }));

    anotar('GET /' + pagina + '/subscribed_apps', !d.suscripcion_error, d.suscripcion_error || JSON.stringify(d.suscripcion));
    pintarSuscripcion(d.suscripcion || [], d.suscripcion_error);
  };

  $('#suscribir').addEventListener('click', async () => {
    $('#suscribir').disabled = true;
    estado('#estadoSuscripcion', '');
    try {
      const d = await pedir('suscribir', 'POST /' + pagina + '/subscribed_apps?subscribed_fields=messages,message_echoes,…', { pagina });
      pintarSuscripcion(d.meta.subscribed || []);
      estado('#estadoSuscripcion', 'Subscribed. Meta answered success: ' + d.meta.success, true);
    } catch (e) { estado('#estadoSuscripcion', e.message, false); }
    $('#suscribir').disabled = false;
  });

  /* ── 2 · privados ── */
  let chat = null;
  const canal = () => document.querySelector('input[name=canal]:checked').value;

  const traerHilo = async () => {
    const d = await pedir('hilo?id=' + chat.id);
    $('#chat').classList.remove('oculto-del-todo');
    $('#chatNombre').textContent = (d.chat.canal === 'instagram' ? '@' : '') + (d.chat.nombre || 'Customer') +
      ' · ' + (d.chat.canal === 'instagram' ? 'Instagram Direct' : 'Messenger');
    $('#ventanaPunto').classList.toggle('no', !d.abierta);
    $('#ventana').textContent = d.abierta
      ? '24-hour window open: the customer wrote in the last 24 hours.'
      : '24-hour window closed: we cannot write until the customer writes again.';
    $('#enviar').disabled = !d.abierta;
    const hilo = $('#hilo');
    hilo.replaceChildren();
    for (const m of d.mensajes) {
      const nuestra = m.direccion === 'saliente';
      hilo.append(el('div', { className: 'burbuja' + (nuestra ? ' nuestra' : '') }, [
        m.texto || '(attachment)',
        el('small', { textContent: (nuestra ? (m.autor === 'ia' ? 'Automated assistant' : 'Team member') : 'Customer') +
          ' · ' + hora(m.creado) + (nuestra && m.externo_id ? ' · delivered, Meta id ' + m.externo_id.slice(0, 28) + '…' : '') }),
      ]));
    }
    hilo.scrollTop = hilo.scrollHeight;
    return d;
  };

  $('#abrir').addEventListener('click', async () => {
    estado('#estadoAbrir', '');
    $('#chat').classList.add('oculto-del-todo');
    try {
      const d = await pedir('buscar', null, { canal: canal(), usuario: $('#usuario').value });
      if (!d.chats.length) return estado('#estadoAbrir', 'No conversation with that exact name in the last 30 days.', false);
      chat = d.chats[0];
      await traerHilo();
    } catch (e) { estado('#estadoAbrir', e.message, false); }
  });
  $('#usuario').addEventListener('keydown', (e) => { if (e.key === 'Enter') $('#abrir').click(); });
  $('#refrescar').addEventListener('click', () => traerHilo().catch((e) => estado('#estadoEnviar', e.message, false)));

  $('#enviar').addEventListener('click', async () => {
    const texto = $('#respuesta').value.trim();
    if (!texto || !chat) return;
    $('#enviar').disabled = true;
    estado('#estadoEnviar', 'Sending…', true);
    const llamada = chat.canal === 'instagram' ? 'POST /me/messages (Instagram Direct)' : 'POST /' + pagina + '/messages (Messenger Send API)';
    try {
      const r = await fetch('/api/admin/chats/' + chat.id + '/responder', {
        method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ texto }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error || 'Meta did not accept the message');
      $('#respuesta').value = '';
      const hilo = await traerHilo();
      const ultimo = [...hilo.mensajes].reverse().find((m) => m.direccion === 'saliente');
      anotar(llamada, true, JSON.stringify({ message_id: ultimo?.externo_id ?? null }));
      estado('#estadoEnviar', 'Sent. Meta accepted the message and returned its message id.', true);
    } catch (e) {
      anotar(llamada, false, e.message);
      estado('#estadoEnviar', e.message, false);
      $('#enviar').disabled = false;
    }
  });

  /* ── 3 · comentarios ── */
  let media = null;
  const traerPublicaciones = async () => {
    const caja = $('#publicaciones');
    try {
      const d = await pedir('publicaciones', 'GET /me/media?fields=id,caption,media_type,permalink,comments_count');
      caja.replaceChildren();
      for (const p of d.meta) {
        const b = el('button', { type: 'button', className: 'publicacion', title: p.caption || '' }, [
          el('img', { src: p.thumbnail_url || p.media_url || '', alt: '', loading: 'lazy', referrerPolicy: 'no-referrer' }),
          el('span', { textContent: (p.comments_count ?? 0) + ' comments · ' + hora(p.timestamp) }),
        ]);
        b.setAttribute('aria-pressed', 'false');
        b.addEventListener('click', () => {
          for (const o of caja.children) o.setAttribute('aria-pressed', String(o === b));
          media = p;
          $('#moderar').classList.remove('oculto-del-todo');
          traerComentarios();
        });
        caja.append(b);
      }
    } catch (e) { caja.replaceChildren(el('p', { className: 'ayuda', textContent: e.message })); }
  };

  const accion = async (camino, llamada, cuerpo, exito) => {
    estado('#estadoComentarios', 'Calling Meta…', true);
    try {
      const d = await pedir(camino, llamada, cuerpo);
      await traerComentarios(true);
      estado('#estadoComentarios', exito(d.meta), true);
    } catch (e) { estado('#estadoComentarios', e.message, false); }
  };

  const filaComentario = (c, esRespuesta) => {
    const caja = el('div', { className: 'comentario' + (esRespuesta ? ' respuesta' : '') });
    caja.append(el('div', {}, [
      el('span', { className: 'quien', textContent: '@' + (c.username || c.from?.username || 'user') }),
      el('span', { className: 'etiqueta', textContent: hora(c.timestamp) }),
      c.hidden ? el('span', { className: 'etiqueta oculto', textContent: 'Hidden' }) : null,
    ]));
    caja.append(el('div', { textContent: c.text || '' }));
    const acciones = el('div', { className: 'acciones' });
    if (!esRespuesta) {
      const responder = el('button', { type: 'button', className: 'btn', textContent: 'Reply' });
      responder.addEventListener('click', () => {
        const campo = el('input', { type: 'text', placeholder: 'Write a public reply', maxLength: 300 });
        const mandar = el('button', { type: 'button', className: 'btn verde', textContent: 'Send reply' });
        mandar.addEventListener('click', () => {
          if (!campo.value.trim()) return;
          accion('comentar', 'POST /' + c.id + '/replies', { comentario: c.id, texto: campo.value },
            (m) => 'Reply published. Meta returned comment id ' + m.id + '.');
        });
        responder.replaceWith(el('div', { className: 'linea', style: 'flex:1 1 100%' }, [campo, mandar]));
        campo.focus();
      });
      acciones.append(responder);
    }
    const ocultar = el('button', { type: 'button', className: 'btn', textContent: c.hidden ? 'Unhide' : 'Hide' });
    ocultar.addEventListener('click', () => accion('ocultar', 'POST /' + c.id + '?hide=' + (!c.hidden), { comentario: c.id, ocultar: !c.hidden },
      (m) => 'Comment updated. Meta now reports hidden = ' + m.hidden + '.'));
    const borrar = el('button', { type: 'button', className: 'btn rojo', textContent: 'Delete' });
    borrar.addEventListener('click', () => {
      if (!confirm('Delete this comment from Instagram? This cannot be undone.')) return;
      accion('borrar', 'DELETE /' + c.id, { comentario: c.id }, () => 'Comment deleted from Instagram.');
    });
    acciones.append(ocultar, borrar);
    caja.append(acciones);
    return caja;
  };

  const traerComentarios = async (callado) => {
    if (!media) return;
    const caja = $('#comentarios');
    if (!callado) estado('#estadoComentarios', '');
    try {
      const d = await pedir('comentarios?media=' + media.id, 'GET /' + media.id + '/comments?fields=id,text,username,hidden,replies');
      caja.replaceChildren();
      if (!d.meta.length) caja.append(el('p', { className: 'ayuda', textContent: 'This post has no comments yet.' }));
      for (const c of d.meta) {
        caja.append(filaComentario(c, false));
        for (const r of c.replies?.data ?? []) caja.append(filaComentario(r, true));
      }
    } catch (e) { estado('#estadoComentarios', e.message, false); }
  };

  $('#comentar').addEventListener('click', () => {
    const texto = $('#nuevoComentario').value.trim();
    if (!texto || !media) return;
    $('#nuevoComentario').value = '';
    accion('comentar', 'POST /' + media.id + '/comments', { media: media.id, texto },
      (m) => 'Comment published. Meta returned comment id ' + m.id + '.');
  });
  $('#recargar').addEventListener('click', () => traerComentarios());

  /* ── arranque ── */
  fetch('/api/sesion').then((r) => r.json()).then((s) => {
    if (!s.activa) return $('#sinSesion').classList.remove('oculto-del-todo');
    $('#todo').classList.remove('oculto-del-todo');
    traerEstado().catch((e) => anotar('GET connection status', false, e.message));
  });
})();
