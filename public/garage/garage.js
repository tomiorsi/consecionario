/* EL CATÁLOGO.
   ══════════════════════════════════════════════════════════════════

   La página llega vacía y se llena con lo que devuelve /api/autos. Eso
   tiene una ventaja concreta —publicar un auto desde el panel lo hace
   aparecer acá sin desplegar nada— y un costo que conviene dejar dicho:
   un buscador que no ejecute el script ve la página sin autos. Para un
   catálogo que recién arranca alcanza; si el SEO empieza a importar, lo
   que corresponde es armar el HTML en el Worker.

   El grupo elegido viaja en la dirección (?grupo=deportivos), no en una
   variable: así el botón "Ver esta línea" del carrusel de la home puede
   entrar directo al filtro, y el enlace se puede compartir. */

const GRUPOS = {
  'alta-gama':  'Alta Gama',
  evolution:    'Línea Evolution',
  deportivos:   'Deportivos',
  urbanos:      'Urbanos',
};

/* VENDIDOS NO ES UN GRUPO, ES UN ESTADO, y sin embargo viaja por el
   mismo `?grupo=` de la direccion. Es a proposito: para quien lee la
   barra son todos "que estoy mirando del garage", y un segundo
   parametro solo para este caso obligaria a que cada lugar que arma un
   enlace sepa cual de los dos usar. Lo unico que cambia es de donde
   sale la lista. */
const VENDIDOS = 'vendidos';

const $ = (s) => document.querySelector(s);
let autos = [];

/* ── CADA AUTO TIENE SU DIRECCIÓN ────────────────────────────────

   /auto/mercedes-benz-gla-200-2018-12

   La ficha se sigue abriendo encima del listado —no se recarga nada—
   pero la barra del navegador pasa a mostrar la dirección de ESE auto.
   Antes decía siempre /garage/: copiarla y mandarla por WhatsApp llevaba
   al listado entero y del otro lado había que buscar de cuál se hablaba.

   LA DIRECCIÓN LA MANDA LA API, en `auto.enlace`. Acá no se arma nada:
   la regla de cómo se escribe vive en el Worker, que es el que después
   tiene que resolver el pedido. */
const enlaceDe = (a) => a.enlace || null;

/* La vuelta: el número final de una dirección de auto. */
function idEnLaDireccion() {
  const m = location.pathname.match(/^\/auto\/.*?(\d+)$/);
  return m ? Number(m[1]) : null;
}

/* A DÓNDE SE VUELVE AL CERRAR LA FICHA, con el filtro que estaba puesto:
   cerrar no puede perder la línea que la persona venía mirando. */
const direccionDelGarage = () =>
  '/garage/' + (filtro !== 'todos' ? '?grupo=' + filtro : '');

/* Si la ficha abierta la puso este navegador, cerrarla es volver atrás y
   la dirección anterior se recupera sola. Si se entró DIRECTO al link del
   auto, atrás es el sitio de donde vino —o nada— así que en ese caso la
   dirección se reemplaza por la del garage. */
let empujado = false;
let filtro = new URLSearchParams(location.search).get('grupo') || 'todos';
if (filtro !== 'todos' && filtro !== VENDIDOS && !GRUPOS[filtro]) filtro = 'todos';

/* Lo que se puede comprar y lo que ya no. La API manda las dos cosas en
   una sola respuesta —el garage las separa aca— porque son dos vistas
   de la misma lista y no valen dos viajes. */
const disponibles = () => autos.filter((a) => a.estado !== 'vendido');
const vendidos    = () => autos.filter((a) => a.estado === 'vendido');

const escapar = (s) => String(s ?? '').replace(/[&<>"']/g,
  (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const conPuntos = (n) => (n === null || n === undefined ? '' : n.toLocaleString('es-AR'));

const precioDe = (a) =>
  a.precio === null || a.precio === undefined ? 'Consultar' : a.moneda + ' ' + conPuntos(a.precio);

/* ── EL BOTON DE CONSULTAR ───────────────────────────────────────

   ABRE WHATSAPP CON LA UNIDAD YA ESCRITA, no el formulario de la home.

   Apuntaba a /#concierge: mandaba a otra pagina, obligaba a scrollear
   hasta el formulario y ahi habia que volver a escribir de que auto se
   trataba —el que consulta ya lo tenia en pantalla y el que atiende no
   tenia como saberlo—. Ahora el chat abre con marca, modelo y los datos
   que identifican la unidad, asi del otro lado se sabe exactamente cual
   es sin preguntar.

   VAN LOS TRES DATOS QUE LA VUELVEN UNICA: el ano, el kilometraje y el
   precio. Puede haber dos del mismo modelo en el garage; dos del mismo
   modelo, ano, km y precio no.

   El numero va sin +, sin espacios y sin guiones, que es lo unico que
   acepta wa.me.

   `encodeURIComponent` alcanza para meterlo en el href: escapa tambien
   las comillas simples y dobles, asi que no hace falta pasarlo por
   `escapar` —y pasarlo lo romperia, porque un `&amp;` dentro de una
   direccion ya codificada llegaria literal al chat. */
const WHATSAPP = '5491176774237';

function consultar(a) {
  const senas = [
    a.anio,
    a.km !== null && a.km !== undefined ? conPuntos(a.km) + ' km' : null,
    a.precio !== null && a.precio !== undefined ? precioDe(a) : null,
  ].filter(Boolean).join(' · ');

  const nombre = [a.marca, a.modelo].filter(Boolean).join(' ')
    + (senas ? ' (' + senas + ')' : '');

  /* PREGUNTAR SI UNA UNIDAD VENDIDA SIGUE DISPONIBLE NO TIENE SENTIDO,
     y dejar el boton igual haria que del otro lado llegue una consulta
     que solo se puede contestar que no. Pero el que la abrio mostro
     interes en ESE auto, que es lo mas parecido a un pedido que hay:
     el mensaje pasa a pedir algo similar, y el boton lo dice. */
  const vendido = a.estado === 'vendido';
  const reservado = !vendido && a.reservado;

  const texto = vendido
    ? 'Hola, vi el ' + nombre + ' en la web y ya está vendido. '
      + '¿Tienen alguna unidad parecida?'
    : reservado
      ? 'Hola, vi el ' + nombre + ' reservado en la web. Si se libera, me avisan?'
      : 'Hola, me interesa el ' + nombre + ' que vi en la web. ¿Sigue disponible?';

  return '<a class="consultar" target="_blank" rel="noopener" href="https://wa.me/'
    + WHATSAPP + '?text=' + encodeURIComponent(texto)
    + '">' + (vendido ? 'Consultar por una similar' : reservado ? 'Avisame si se libera' : 'Consultar por esta unidad') + '</a>';
}

/* ── filtros ─────────────────────────────────────────────────────
   Sólo se muestran los grupos que TIENEN autos. Un filtro que devuelve
   una lista vacía es una promesa incumplida.

   Y por eso VENDIDOS tampoco aparece si no hay ninguno: una casa que
   recien arranca no tiene por que mostrar una solapa vacia que dice
   que no vendio nada.

   Los grupos se cuentan sobre lo DISPONIBLE. Si un grupo se queda sin
   autos porque se vendieron todos, su solapa se va con ellos: quedaria
   prometiendo una linea que ya no se puede comprar. Los vendidos siguen
   estando, pero en la suya. */
function pintarFiltros() {
  const conAutos = Object.keys(GRUPOS).filter((g) => disponibles().some((a) => a.grupo === g));
  const items = [['todos', 'Todos']].concat(conAutos.map((g) => [g, GRUPOS[g]]));
  if (vendidos().length) items.push([VENDIDOS, 'Vendidos']);

  $('#filtros').innerHTML = items.map(([v, t]) =>
    '<button class="chip" type="button" data-grupo="' + v + '" aria-pressed="' +
    (filtro === v) + '">' + t + '</button>').join('');

  $('#filtros').querySelectorAll('.chip').forEach((c) =>
    c.addEventListener('click', () => {
      filtro = c.dataset.grupo;
      const u = new URL(location);
      if (filtro === 'todos') u.searchParams.delete('grupo');
      else u.searchParams.set('grupo', filtro);
      history.replaceState(null, '', u);
      pintarFiltros();
      pintarGrilla();
    }));
}

function pintarGrilla() {
  /* LOS VENDIDOS NO SE MEZCLAN. Ni en "Todos" ni adentro de su linea:
     quien esta mirando el garage esta mirando lo que puede comprar, y
     una unidad vendida en el medio de esa lista es una promesa que no
     se puede cumplir. Viven en su propia solapa. */
  const lista = filtro === VENDIDOS ? vendidos()
              : filtro === 'todos'  ? disponibles()
              : disponibles().filter((a) => a.grupo === filtro);

  if (!lista.length) {
    $('#grilla').innerHTML = '<p class="vacio">' + (filtro === VENDIDOS
      ? 'Todavía no hay unidades vendidas para mostrar.'
      : 'Todavía no hay unidades publicadas en esta línea.') + '</p>';
    return;
  }

  $('#grilla').innerHTML = lista.map((a) => {
    const foto = a.fotos[0]
      ? '<img src="/fotos/' + a.fotos[0].clave + '-640.webp" alt="' +
        escapar(a.marca + ' ' + a.modelo) + '" loading="lazy" decoding="async">'
      : '<span class="sinfoto">Sin fotos</span>';
    /* EL SELLO VA SOBRE LA FOTO Y NO EN LA FICHA. Es lo primero que
       hay que saber de esa tarjeta, antes que el modelo y antes que el
       precio: si se lee despues, ya se ilusionó. */
    const sello = a.estado === 'vendido'
      ? '<span class="sello-vendido" aria-hidden="true">Vendido</span>'
      : a.reservado ? '<span class="sello-vendido sello-reservado" aria-hidden="true">Reservado</span>' : '';
    const ficha = [a.anio, a.km !== null ? conPuntos(a.km) + ' km' : null, a.motor]
      .filter(Boolean).join(' · ');

    return '<article class="auto' + (a.estado === 'vendido' ? ' es-vendido' : '') +
      '" data-id="' + a.id + '" role="button" tabindex="0"' +
      (a.estado === 'vendido' ? ' aria-label="' + escapar(a.marca + ' ' + a.modelo) + ' — vendido"'
        : a.reservado ? ' aria-label="' + escapar(a.marca + ' ' + a.modelo) + ' — reservado"' : '') + '>' +
      '<div class="lente">' + foto + sello + '</div>' +
      '<div class="cuerpo">' +
        '<h2>' + escapar(a.marca) + ' ' + escapar(a.modelo) + '</h2>' +
        (ficha ? '<span class="ficha">' + escapar(ficha) + '</span>' : '') +
        '<span class="precio">' + precioDe(a) + '</span>' +
      '</div></article>';
  }).join('');

  $('#grilla').querySelectorAll('.auto').forEach((el) => {
    const abrirlo = () => abrir(autos.find((a) => a.id === Number(el.dataset.id)));
    el.addEventListener('click', abrirlo);
    el.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); abrirlo(); }
    });
  });
}

/* ── el detalle ──────────────────────────────────────────────────
   Se abre encima y no en otra página: son pocos datos y así no se pierde
   el lugar en la grilla al volver. */
function abrir(a, navegar = true) {
  if (!a) return;
  const d = $('#detalle');

  /* La dirección se cambia ACÁ ARRIBA y no al final: si algo del armado
     de la galería falla, la ficha igual quedó abierta y lo que se ve y lo
     que dice la barra tienen que seguir coincidiendo.

     `navegar` es false cuando la dirección ya es la de este auto: al
     entrar directo por el link, y al volver atrás con el botón del
     navegador. Empujar ahí dejaría la misma dirección dos veces en el
     historial y "atrás" no haría nada visible. */
  if (navegar && enlaceDe(a) && location.pathname !== enlaceDe(a)) {
    history.pushState({ auto: a.id }, '', enlaceDe(a));
    empujado = true;
  }

  const datos = [
    ['Año', a.anio], ['Kilómetros', a.km !== null ? conPuntos(a.km) + ' km' : null],
    ['Motor', a.motor], ['Transmisión', a.transmision],
    ['Combustible', a.combustible], ['Color', a.color],
    ['Línea', GRUPOS[a.grupo]], ['Precio', precioDe(a)],
  ].filter(([, v]) => v !== null && v !== undefined && v !== '');

  /* VOLVER: UNA FLECHA PARA ATRÁS, ARRIBA A LA IZQUIERDA DE LA FOTO.

     Empezó suelto arriba del todo, ocupando una banda entera de pantalla
     para algo del tamaño de una moneda. Después fue una cruz sobre la
     foto, que ahorra el lugar pero dice otra cosa: una cruz es "cerrar",
     y de una ficha abierta adentro del listado uno vuelve, no cierra.

     La flecha lleva cola —`M19 12H5` es el palito— para no confundirse
     con las de pasar fotos, que son cabezas de flecha solas. */
  const volver = '<button class="cerrar" type="button" id="cerrar" aria-label="Volver al listado">' +
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" ' +
    'stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
    '<path d="M19 12H5"/><path d="m11 18-6-6 6-6"/></svg></button>';

  const flechas = a.fotos.length > 1
    ? '<button class="paso paso--antes" type="button" data-paso="-1" aria-label="Foto anterior">' +
        '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" ' +
        'stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m15 5-7 7 7 7"/></svg></button>' +
      '<button class="paso paso--luego" type="button" data-paso="1" aria-label="Foto siguiente">' +
        '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" ' +
        'stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 5 7 7-7 7"/></svg></button>'
    : '';

  const galeria = a.fotos.length
    ? '<div class="lado-foto">' +
        '<div class="grande">' +
          '<img id="fotoGrande" src="/fotos/' + a.fotos[0].clave +
            '-1600.webp" alt="' + escapar(a.marca + ' ' + a.modelo) + '">' +
          (a.estado === 'vendido'
            ? '<span class="sello-vendido" aria-hidden="true">Vendido</span>'
            : a.reservado ? '<span class="sello-vendido sello-reservado" aria-hidden="true">Reservado</span>' : '') +
          flechas + volver +
        '</div>' +
        (a.fotos.length > 1
          ? '<div class="tiras">' + a.fotos.map((f, i) =>
              '<img src="/fotos/' + f.clave + '-640.webp" alt="" data-i="' + i +
              '" aria-current="' + (i === 0) + '">').join('') + '</div>'
          : '') +
      '</div>'
    : '<div class="lado-foto"><div class="grande">' + volver + '</div></div>';

  d.innerHTML = '<div class="caja">' +
    galeria +
    '<div class="lado-datos">' +
      '<h2>' + escapar(a.marca) + ' ' + escapar(a.modelo) + '</h2>' +
      '<div class="datos">' + datos.map(([r, v]) =>
        '<div><span class="rotulo">' + r + '</span><span class="valor">' + escapar(v) + '</span></div>'
      ).join('') + '</div>' +
      /* La descripción lleva su rótulo: sin él es un párrafo suelto
         debajo de una grilla de datos y no se sabe qué es. */
      (a.descripcion
        ? '<div class="bloque-desc"><span class="rotulo">Descripción</span>' +
          '<p class="desc">' + escapar(a.descripcion) + '</p></div>'
        : '') +
      consultar(a) +
    '</div>' +
    '</div>';

  d.hidden = false;
  document.body.style.overflow = 'hidden';

  $('#cerrar').addEventListener('click', cerrar);

  /* TODAS LAS FOTOS SE PIDEN AL ABRIR, no al tocarlas.

     Antes cada foto se pedía recién cuando alguien la elegía: se cambiaba
     el `src` y hasta que el archivo llegaba seguía viéndose la anterior.
     Con una foto grande eso son varios segundos en los que parece que el
     clic no hizo nada, y el reflejo es volver a tocar.

     Pedirlas todas de una las deja en la cache del navegador, y el cambio
     pasa a ser instantáneo. Son unas pocas por auto y ya se está viendo
     la ficha: el momento de gastar esa red es justo este.

     `decoding="async"` para que la decodificación no trabe el hilo
     mientras alguien está mirando la primera. */
  a.fotos.forEach((f) => {
    const previa = new Image();
    previa.decoding = 'async';
    previa.src = '/fotos/' + f.clave + '-1600.webp';
  });

  /* ── VERTICAL O APAISADA ──────────────────────────────────────
     Lo decide la foto, no el CSS: la proporción recién se sabe cuando la
     imagen llegó. Con la clase puesta, una vertical se muestra entera en
     vez de recortada a la franja del medio (ver `.grande img.vertical`).

     Se pregunta en cada carga y también si la imagen YA estaba lista:
     con las fotos precargadas más arriba, una que sale de la cache puede
     estar completa antes de que este código llegue a escuchar nada, y
     entonces el `load` no vuelve a dispararse. */
  const grande = $('#fotoGrande');
  if (grande) {
    const orientar = () => grande.classList.toggle(
      'vertical', grande.naturalHeight > grande.naturalWidth);
    grande.addEventListener('load', orientar);
    if (grande.complete && grande.naturalWidth) orientar();
  }

  let cual = 0;
  const tiras = [].slice.call(d.querySelectorAll('.tiras img'));

  function mostrar(i) {
    if (!a.fotos.length) return;
    /* Da la vuelta en los dos sentidos: con tres fotos, seguir para la
       derecha desde la última tiene que traer la primera y no morir. */
    cual = (i + a.fotos.length) % a.fotos.length;
    $('#fotoGrande').src = '/fotos/' + a.fotos[cual].clave + '-1600.webp';
    tiras.forEach((o, k) => o.setAttribute('aria-current', String(k === cual)));
  }

  /* Se abre EL CONJUNTO, parado en la que se tocó. */
  $('#fotoGrande')?.addEventListener('click', () => abrirZoom(a.fotos, cual));

  tiras.forEach((t) => t.addEventListener('click', () => mostrar(Number(t.dataset.i))));
  d.querySelectorAll('.paso').forEach((b) => b.addEventListener('click', () =>
    mostrar(cual + Number(b.dataset.paso))));

  pasoTeclado = (e) => {
    /* Con las fotos abiertas en grande manda el otro: si no, una flecha
       pasaría las dos galerías a la vez y al cerrar aparecería una foto
       distinta de la que se estaba mirando. */
    if (zoomFuera) return;
    if (e.key === 'ArrowRight') mostrar(cual + 1);
    else if (e.key === 'ArrowLeft') mostrar(cual - 1);
  };
  addEventListener('keydown', pasoTeclado);
}

/* Se guarda para poder sacarlo al cerrar: si no, cada apertura deja otro
   oyente colgado sobre un detalle que ya no existe. */
let pasoTeclado = null;

/* ══════════════════════════════════════════════════════════════════
   LAS FOTOS EN GRANDE: UNA GALERÍA, NO UNA FOTO
   ══════════════════════════════════════════════════════════════════

   En la ficha cada foto entra recortada a la forma de su hueco. Para
   mirar un detalle —una llanta, el tapizado, una marca en la chapa—
   hace falta verla entera y poder acercarse.

   SE ABRE EL CONJUNTO Y NO LA FOTO TOCADA. Abrir sólo la que se tocó
   obliga a cerrar, elegir otra miniatura y volver a abrir para ver la
   siguiente. Acá se abre en la que se tocó y se pasa de largo con el
   dedo, que es lo que uno intenta hacer sin pensarlo.

   POR QUÉ NO ALCANZA EL ZOOM DEL NAVEGADOR. En el teléfono, abrir dos
   dedos sobre la página agranda TODA la página: la barra, el texto y la
   foto por igual, y después hay que volver a acomodar todo. Acá los dos
   dedos mueven solamente la foto.

   `touch-action:none` en la capa es lo que hace que el sistema no se
   quede con el gesto: sin eso el navegador interpreta los dos dedos como
   zoom de página antes de que llegue un solo evento a este código.

   UN DEDO HACE DOS COSAS DISTINTAS SEGÚN LA ESCALA, y no hay ambigüedad
   posible: de lejos arrastra la tira y cambia de foto; de cerca mueve la
   foto por adentro. Es la misma regla que usa cualquier visor de fotos
   de teléfono, y es la única que no obliga a elegir entre pasar y mirar.

   EL ACERCAMIENTO SE ANCLA EN EL PUNTO DEL MEDIO DE LOS DOS DEDOS. Es la
   diferencia entre que la imagen crezca hacia donde uno está mirando o
   que se escape hacia el centro. La cuenta: con el origen en el centro,
   un punto `p` de la pantalla corresponde al punto `(p - centro - d)/s`
   de la foto; para que ese punto no se mueva al pasar de `s` a `s2`, el
   desplazamiento nuevo tiene que ser `p - centro - c*s2`. */

let zoomFuera = null;

function abrirZoom(fotos, desde) {
  if (!fotos.length) return;
  const capa = $('#zoom');
  const tira = capa.querySelector('.zoom-tira');

  /* Todas las fotos en una fila, cada una del ancho de la pantalla. La
     tira se corre con `translateX`; no hay nada que cargar al pasar
     porque la ficha ya las pidió todas al abrirse. */
  tira.innerHTML = fotos.map((f) =>
    '<div class="zoom-hoja"><img src="/fotos/' + f.clave + '-1600.webp" alt=""></div>'
  ).join('');

  const hojas = [].slice.call(tira.children);
  capa.querySelector('.zoom-cuenta').hidden = fotos.length < 2;
  capa.querySelectorAll('.zoom-paso').forEach((b) => { b.hidden = fotos.length < 2; });
  capa.hidden = false;

  let indice = Math.max(0, Math.min(fotos.length - 1, desde || 0));
  let esc = 1, dx = 0, dy = 0, base = null;

  const dedos = new Map();
  let pellizco = null;
  let arrastre = null;
  let candidato = null;
  let ultimoToque = 0;

  const foto = () => hojas[indice].querySelector('img');

  const correrTira = (extra, animar) => {
    tira.style.transition = animar ? 'transform .28s var(--ease)' : 'none';
    tira.style.transform =
      'translateX(calc(' + (-indice * 100) + '% + ' + (extra || 0) + 'px))';
  };

  const aplicar = () => {
    foto().style.transform =
      'translate(' + dx + 'px,' + dy + 'px) scale(' + esc + ')';
    capa.classList.toggle('cerca', esc > 1.02);
  };

  /* La foto no puede alejarse más allá de sus propios bordes: si a esta
     escala no sobra nada para correr, se queda centrada. */
  const encajar = () => {
    if (!base) return;
    const c = capa.getBoundingClientRect();
    const sobraX = Math.max(0, (base.width * esc - c.width) / 2);
    const sobraY = Math.max(0, (base.height * esc - c.height) / 2);
    dx = Math.min(sobraX, Math.max(-sobraX, dx));
    dy = Math.min(sobraY, Math.max(-sobraY, dy));
  };

  /* El tamaño sin transformar, que es contra lo que se calculan los
     límites. Se mide sacando la transformación un instante. */
  const medir = () => {
    const img = foto();
    const previo = img.style.transform;
    img.style.transform = 'none';
    base = img.getBoundingClientRect();
    img.style.transform = previo;
  };

  const escalarEn = (px, py, s2) => {
    const c = capa.getBoundingClientRect();
    const cx = c.left + c.width / 2, cy = c.top + c.height / 2;
    const fx = (px - cx - dx) / esc, fy = (py - cy - dy) / esc;
    esc = Math.min(4, Math.max(1, s2));
    dx = px - cx - fx * esc;
    dy = py - cy - fy * esc;
    encajar();
    aplicar();
  };

  /* Cambiar de foto DEVUELVE LA ANTERIOR A SU ESCALA. Dejarla acercada
     es encontrarla al volver metida en un detalle que uno ya no está
     mirando, sin acordarse de por qué. */
  function ir(n) {
    foto().style.transform = '';
    indice = (n + fotos.length) % fotos.length;
    esc = 1; dx = 0; dy = 0;
    capa.classList.remove('cerca');
    capa.querySelector('.zoom-cuenta').textContent =
      (indice + 1) + ' / ' + fotos.length;
    correrTira(0, true);
    const img = foto();
    img.complete ? medir() : img.addEventListener('load', medir, { once: true });
  }

  const abajo = (e) => {
    /* LOS BOTONES NO SON LA FOTO.

       Los gestos se escuchan en la capa entera para poder arrastrar
       desde cualquier lado, pero eso incluye los botones que estan
       encima. Y no alcanza con ignorarlos: `setPointerCapture` sobre la
       capa redirige a la capa TODOS los eventos que siguen, asi que el
       `pointerup` ya no cae sobre el boton y el navegador nunca llega a
       fabricar el `click`. El resultado es una cruz y unas flechas que
       se ven, se pueden apretar, y no hacen nada.

       Se sale antes de capturar: sobre un boton no hay nada que
       arrastrar. */
    if (e.target.closest('.zoom-salir, .zoom-paso')) return;

    dedos.set(e.pointerId, { x: e.clientX, y: e.clientY });
    capa.setPointerCapture(e.pointerId);

    if (dedos.size === 2) {
      candidato = null; arrastre = null;
      const [a, b] = [...dedos.values()];
      pellizco = {
        dist: Math.hypot(a.x - b.x, a.y - b.y),
        esc,
        px: (a.x + b.x) / 2, py: (a.y + b.y) / 2,
      };
      return;
    }

    candidato = { x: e.clientX, y: e.clientY, t: e.timeStamp };
    if (esc <= 1.02) arrastre = { x: e.clientX, y: e.clientY, corrido: 0, decidido: null };
  };

  const mover = (e) => {
    const antes = dedos.get(e.pointerId);
    if (!antes) return;
    dedos.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (dedos.size >= 2 && pellizco) {
      const [a, b] = [...dedos.values()];
      const dist = Math.hypot(a.x - b.x, a.y - b.y);
      escalarEn(pellizco.px, pellizco.py, pellizco.esc * (dist / pellizco.dist));
      return;
    }

    if (candidato &&
        Math.hypot(e.clientX - candidato.x, e.clientY - candidato.y) > 10) {
      candidato = null;
    }

    /* De cerca, el dedo mueve la foto por adentro. */
    if (esc > 1.02) {
      dx += e.clientX - antes.x;
      dy += e.clientY - antes.y;
      encajar();
      aplicar();
      return;
    }

    /* De lejos, arrastra la tira. SE DECIDE UNA SOLA VEZ SI EL GESTO ES
       HORIZONTAL O VERTICAL: sin eso, un movimiento en diagonal corre la
       tira de a poquito mientras alguien en realidad estaba haciendo
       otra cosa, y la foto queda temblando entre dos. */
    if (!arrastre) return;
    const corridoX = e.clientX - arrastre.x;
    const corridoY = e.clientY - arrastre.y;
    if (!arrastre.decidido) {
      if (Math.abs(corridoX) < 8 && Math.abs(corridoY) < 8) return;
      arrastre.decidido = Math.abs(corridoX) > Math.abs(corridoY) ? 'lado' : 'alto';
    }
    if (arrastre.decidido !== 'lado') return;

    /* En la primera y en la última, el arrastre pesa un tercio: no hay a
       dónde ir, y frenar en seco se siente como que la pantalla se
       trabó. */
    const alBorde = (indice === 0 && corridoX > 0) ||
                    (indice === fotos.length - 1 && corridoX < 0);
    arrastre.corrido = alBorde ? corridoX / 3 : corridoX;
    correrTira(arrastre.corrido, false);
  };

  const arriba = (e) => {
    dedos.delete(e.pointerId);
    if (dedos.size < 2) pellizco = null;

    if (arrastre && arrastre.decidido === 'lado') {
      const c = capa.getBoundingClientRect();
      /* Un cuarto de pantalla alcanza para pasar. Menos que eso vuelve a
         su lugar. */
      if (arrastre.corrido < -c.width / 4) ir(indice + 1);
      else if (arrastre.corrido > c.width / 4) ir(indice - 1);
      else correrTira(0, true);
      arrastre = null;
      candidato = null;
      return;
    }
    arrastre = null;

    if (!candidato) return;
    /* Dos toques seguidos: acercar o volver, en el punto tocado. */
    if (e.timeStamp - ultimoToque < 300) {
      escalarEn(candidato.x, candidato.y, esc > 1.02 ? 1 : 2.5);
      ultimoToque = 0;
    } else {
      ultimoToque = e.timeStamp;
    }
    candidato = null;
  };

  capa.addEventListener('pointerdown', abajo);
  capa.addEventListener('pointermove', mover);
  capa.addEventListener('pointerup', arriba);
  capa.addEventListener('pointercancel', arriba);

  const salir = () => cerrarZoom();
  const pasar = (e) => ir(indice + Number(e.currentTarget.dataset.paso));
  capa.querySelector('.zoom-salir').addEventListener('click', salir);
  capa.querySelectorAll('.zoom-paso').forEach((b) => b.addEventListener('click', pasar));

  /* Arranca sin animación, ya puesta en la foto que se tocó. */
  correrTira(0, false);
  ir(indice);

  zoomFuera = () => {
    capa.removeEventListener('pointerdown', abajo);
    capa.removeEventListener('pointermove', mover);
    capa.removeEventListener('pointerup', arriba);
    capa.removeEventListener('pointercancel', arriba);
    capa.querySelector('.zoom-salir').removeEventListener('click', salir);
    capa.querySelectorAll('.zoom-paso').forEach((b) => b.removeEventListener('click', pasar));
    tira.style.transition = 'none';
    tira.innerHTML = '';
    capa.classList.remove('cerca');
    capa.hidden = true;
  };

  /* Las flechas del teclado pasan de foto, igual que en la ficha. */
  zoomTeclado = (e) => {
    if (e.key === 'ArrowRight') ir(indice + 1);
    else if (e.key === 'ArrowLeft') ir(indice - 1);
  };
  addEventListener('keydown', zoomTeclado);
}

let zoomTeclado = null;


function cerrarZoom() {
  if (zoomTeclado) { removeEventListener('keydown', zoomTeclado); zoomTeclado = null; }
  if (zoomFuera) { zoomFuera(); zoomFuera = null; }
}

function cerrar(navegar = true) {
  /* Si estaba mirando una foto de cerca, el primer volver la cierra a
     ella y no toda la ficha: cerrar dos cosas de un toque siempre se
     siente como que se perdió un paso. */
  if (zoomFuera) { cerrarZoom(); return; }
  if ($('#detalle').hidden) return;
  $('#detalle').hidden = true;
  document.body.style.overflow = '';
  if (pasoTeclado) { removeEventListener('keydown', pasoTeclado); pasoTeclado = null; }

  if (!navegar || !location.pathname.startsWith('/auto/')) return;
  if (empujado) {
    /* Volver atrás dispara `popstate`, que encuentra la ficha ya cerrada
       y no hace nada. Es a propósito: así el botón de atrás del teléfono
       y la flecha de la ficha terminan en el mismo lugar. */
    empujado = false;
    history.back();
  } else {
    history.replaceState(null, '', direccionDelGarage());
  }
}

addEventListener('keydown', (e) => { if (e.key === 'Escape') cerrar(); });
$('#detalle').addEventListener('click', (e) => { if (e.target === $('#detalle')) cerrar(); });

/* EL BOTÓN DE ATRÁS DEL NAVEGADOR HACE LO MISMO QUE LA FLECHA de la
   ficha, y el de adelante la vuelve a abrir. En el teléfono el gesto de
   volver es lo primero que uno intenta para salir de una foto abierta; si
   eso saca del sitio en vez de cerrar la ficha, la visita se terminó.

   La dirección se lee del `state` cuando está —es lo que se guardó al
   abrir— y de la barra cuando no, que es el caso de una recarga. */
addEventListener('popstate', (e) => {
  const id = e.state?.auto ?? idEnLaDireccion();
  const a = id ? autos.find((x) => x.id === Number(id)) : null;
  if (a) { empujado = false; abrir(a, false); }
  else cerrar(false);
});

/* La barra —su alto y el vidrio al bajar— vive en /barra.js, que
   comparte con /por-que-elegirnos. */

/* ── arranque ────────────────────────────────────────────────────── */

(async () => {
  try {
    const r = await fetch('/api/autos');
    autos = (await r.json()).autos || [];
  } catch {
    $('#grilla').innerHTML = '<p class="vacio">No pudimos cargar el catálogo. Probá de nuevo en un momento.</p>';
    return;
  }

  /* SI LA LINEA QUE PIDIERON ESTA VACIA, SE MUESTRAN TODOS.

     El botón "Ver esta línea" de la home existe siempre, para las cuatro
     líneas, pero el catálogo puede no tener autos cargados en alguna. Sin
     esto se llegaba a una página que dice "todavía no hay unidades" — un
     camino sin salida, y encima el visitante no ve que sí hay autos en
     las otras líneas.

     Se cae al listado completo y se limpia la dirección, así lo que se
     ve y lo que dice la barra coinciden.

     VENDIDOS SE PREGUNTA APARTE, y esa es la correccion: no es un
     grupo, asi que ningun auto tiene `grupo === 'vendidos'` y esta
     guarda lo tiraba a "Todos" siempre. Un enlace a la solapa de
     vendidos abria el listado completo, que es justo lo que esta guarda
     existe para evitar en las otras. Lo que hay que preguntarle es si
     hay algun VENDIDO. */
  const vacia = filtro === VENDIDOS
    ? !vendidos().length
    : filtro !== 'todos' && !disponibles().some((a) => a.grupo === filtro);

  if (vacia) {
    filtro = 'todos';
    const u = new URL(location);
    u.searchParams.delete('grupo');
    history.replaceState(null, '', u);
  }

  pintarFiltros();
  pintarGrilla();

  /* ── SE ENTRÓ DIRECTO AL LINK DE UN AUTO ────────────────────────
     El Worker ya sirvió esta página con el <head> de ese auto y dejó el
     número en `window.__AUTO`. Acá sólo hay que abrir la ficha, sin
     tocar la dirección: ya es la correcta.

     `idEnLaDireccion()` es el respaldo para el caso de volver adelante
     con el botón del navegador hacia una ficha, donde el HTML es el que
     ya estaba cargado y `__AUTO` puede ser de otro auto.

     Si ese auto no está en la lista —se vendió y se borró mientras el
     link daba vueltas por un chat— queda el garage entero a la vista,
     que es a dónde manda el Worker en ese caso. */
  const inicial = idEnLaDireccion() ?? window.__AUTO ?? null;
  const auto = inicial ? autos.find((a) => a.id === Number(inicial)) : null;
  if (auto) {
    if (enlaceDe(auto)) history.replaceState({ auto: auto.id }, '', enlaceDe(auto));
    abrir(auto, false);
  } else if (inicial) {
    history.replaceState(null, '', direccionDelGarage());
  }
})();
