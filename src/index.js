/* LA API DEL CATÁLOGO.
   ══════════════════════════════════════════════════════════════════

   El sitio sigue siendo estático: /, /garage y las fotos salen del
   disco, cacheadas en el borde. Acá adentro cae solamente lo que no
   puede ser un archivo — la API, el panel y las fotos subidas —, que es
   lo que declara `run_worker_first` en wrangler.jsonc.

   TRES PIEZAS Y CADA UNA EN SU LUGAR:

     D1 (DB)       la ficha de cada auto. Datos chicos y consultables.
     R2 (FOTOS)    los archivos de imagen. Sin cargo por tráfico de
                   salida, que es lo que hace caro hospedar fotos.
     assets        el HTML y todo lo que ya existía.

   LAS FOTOS SE ACHICAN EN EL NAVEGADOR, NO ACÁ. Un Worker no trae con
   qué redimensionar una imagen sin sumar un servicio pago o un WASM
   pesado; el navegador sí, con un canvas. Así que el panel manda la
   imagen ya reducida y en WebP, y este código solo la guarda. Sube menos
   bytes, no cuesta nada y el original queda en la compu de quien lo
   sube. Ver `achicar()` en el panel. */

import { limpiarIA } from './filtro-ia.js';
import { speechFijo, LISTAS_DEL_AUTO, autosDeLosLinks, nombraAuto, ponerTransferencia, holaSolo, nombreParaSaludar } from './speeches.js';
import Anthropic from '@anthropic-ai/sdk';
import { PLANTILLAS, comoLasPideMeta, textoDe, IDIOMA } from './plantillas.js';
import { elegirAcercamientos, enHorario as enHorarioDeCharla } from './acercamientos.js';
import { DurableObject } from 'cloudflare:workers';
import { PANEL } from './admin.js';
import { instruccionesDelBot } from './instrucciones.js';
import * as RT from './retargeting.js';
import { mismaPregunta } from './preguntas.js';
import { correrProgramadas, TIPOS_IG, archivosProgramados } from './programadas.js';
import { clienteIA, rutaGasto } from './gasto.js';
import { pasosDeConfirmacion, esTextoDeConfirmacion } from './confirmaciones.js';
import { guardarImportantes, sacarSinRespuesta, estadoEtiquetas,
  CLAVES_CONSIGNACION, HABLA_DE_PERMUTA, vinoDelAnuncioDeConsignacion } from './importantes.js';
import { rutasConexiones } from './conexiones.js';
import { partesDelAviso, conDiferencia, conNota, intentosDelAviso, PLANTILLA_CONSULTA, partesDeLaConsulta, sinPromesas, avisaAlMomento,
  esConfirmacion, revisarConfirmacion } from './aviso-visita.js';

const GRUPOS = ['alta-gama', 'evolution', 'deportivos', 'urbanos'];
const TAMANOS = ['1600', '640'];

/* LOS LUGARES FIJOS DE LA HOME.

   Es una lista BLANCA: sólo se puede escribir en un slot que esté acá.
   Sin esto, cualquiera con sesión podría inventar nombres y llenar R2 de
   archivos que ninguna página muestra.

   La proporción de cada uno NO es decorativa: es la que usa el CSS de esa
   sección, y el panel recorta la imagen a esa medida antes de subirla.
   Así lo que se sube entra siempre, sin importar cómo venga la foto. */
/* ── SECCIONES ────────────────────────────────────────────────────
   El panel las muestra agrupadas y en el orden de la página. Antes era
   una grilla sola de doce y no se entendía nada: no se veía qué foto
   iba con cuál ni que dos de ellas conviven con un video. */
const SECCIONES = [
  {
    clave: 'collage',
    titulo: 'El collage',
    nota: 'Un video y dos fotos que se mueven con el scroll. Las tres '
        + 'piezas se cambian desde acá; el video acepta .mp4 y también '
        + 'se lo puede reemplazar por una foto.',
  },
];

/* ── LOS LUGARES DE IMAGEN ────────────────────────────────────────

   Es una lista BLANCA: sólo se puede escribir en un lugar que esté acá.
   Sin esto, cualquiera con sesión podría inventar nombres y llenar R2 de
   archivos que ninguna página muestra.

   CADA LUGAR DECLARA SUS PANTALLAS, y ahí está lo importante. Estas son
   las medidas reales, tomadas sobre la página:

     collage — video       16:9 apaisado    │  4:5 VERTICAL
     collage — ciudad      3:2 apaisada     │  3:4 VERTICAL
     collage — interior    4:3 apaisada     │  1:1 cuadrada

   Las tres no son variaciones de una misma forma: son formas OPUESTAS
   —dos de ellas se dan vuelta de apaisada a vertical— así que llevan un
   archivo por pantalla.

   ACA HABIA CUATRO LUGARES MAS, los de la nota de la home. Se fueron: la
   nota muestra un auto del garage, distinto cada dia, y toma sus propias
   fotos. Cargarle una a mano ya no cambiaba nada.

   LA GUÍA VA EN PROPORCIÓN Y NO EN PALABRAS. Decía "casi cuadrada" o
   "un poco más ancha que alta", que es lo que uno diría mirando, pero
   con eso nadie puede preparar una foto ni pedírsela a otro. Un 1:1 o un
   16:9 se entiende y se transmite.

   Los números están redondeados a la proporción simple más cercana: la
   foto de la nota mide 1.14 en la compu y 1.10 en el celular, y para
   quien prepara la foto eso es un cuadrado. El `object-fit` se encarga
   de la diferencia.

   NO SE RECORTA AL SUBIR. Se guarda la foto entera, sólo achicada, y el
   recorte fino lo hace el `object-fit` del CSS. La guía es un consejo de
   qué entra mejor, no una regla que el panel imponga: entra cualquier
   forma. `lado` es el lado más largo que se guarda. */
const SLOTS = {
  'collage-fondo': {
    seccion: 'collage', donde: 'Collage — el video (arriba a la izquierda)',
    /* EL ÚNICO QUE ADMITE VIDEO. Los demás son fotos y punto: si un
       lugar acepta las dos cosas hay que decidirlo en la página cada
       vez, y no hay ninguna otra sección donde eso sirva. */
    admite: ['video', 'imagen'],
    pantallas: {
      compu:   { lado: 2000, guia: '16:9 — apaisada.' },
      celular: { lado: 1200, guia: '4:5 — vertical.' },
    },
    extra: 'Puede ser un video .mp4 o una foto. El video va sin sonido, de '
         + 'pocos segundos, y conviene que el final se parezca al principio '
         + 'porque se repite en bucle.',
  },
  'collage-ciudad': {
    seccion: 'collage', donde: 'Collage — la ciudad (abajo)',
    pantallas: {
      compu:   { lado: 2000, guia: '3:2 — apaisada.' },
      celular: { lado: 1200, guia: '3:4 — vertical.' },
    },
  },
  'collage-interior': {
    seccion: 'collage', donde: 'Collage — el interior (a la derecha)',
    pantallas: {
      compu:   { lado: 1600, guia: '4:3 — apaisada.' },
      celular: { lado: 1200, guia: '1:1 — cuadrada.' },
    },
  },
};

const PANTALLAS = ['compu', 'celular', 'todo'];

/* ── ACA VIVIAN LOS TEXTOS EDITABLES ──────────────────────────────

   Eran dos —el titular y la bajada de la nota— y los dos pasaron a
   salir del auto del dia: el titular es su marca y modelo, la bajada el
   primer parrafo de su descripcion. Editables no cambiaban nada, asi
   que se fue la lista blanca, sus dos rutas de API y su pestania del
   panel.

   La tabla `textos` queda en la base, vacia. Borrarla es un cambio de
   esquema por nada: no la lee nadie y no ocupa nada. Si algun dia hace
   falta volver a tener un texto editable, esto esta entero en el
   historial. */

/* ── QUÉ SE PUEDE SUBIR ───────────────────────────────────────────

   Lista blanca de tipos, no de extensiones: la extensión la elige quien
   sube el archivo y no dice nada de lo que hay adentro.

   EL VIDEO SE GUARDA TAL CUAL LLEGA. El panel no puede convertirlo —eso
   es ffmpeg y acá no hay— así que lo que se sube es lo que se sirve. Por
   eso sólo se admite MP4: es el único formato que reproducen todos los
   navegadores sin pedir nada más. Un .mov o un .webm andarían en algunas
   máquinas y en otras no, que es peor que rechazarlo de entrada.

   EL LÍMITE DEL VIDEO ES ALTO PERO NO INFINITO. Son 40 MB: alcanza de
   sobra para los pocos segundos que dura el fondo del collage, y frena
   que alguien suba sin querer una filmación de diez minutos que después
   tendría que bajarse cada visita. */
const TIPOS = {
  imagen: { mimes: ['image/webp', 'image/jpeg', 'image/png'], tope: 3 * 1024 * 1024 },
  video:  { mimes: ['video/mp4'],                             tope: 40 * 1024 * 1024 },
};

const claseDe = (mime) =>
  TIPOS.video.mimes.includes(mime) ? 'video'
  : TIPOS.imagen.mimes.includes(mime) ? 'imagen'
  : null;

const EXTENSION = {
  'image/webp': 'webp', 'image/jpeg': 'jpg', 'image/png': 'png', 'video/mp4': 'mp4',
};

/* ── LA DIRECCIÓN PROPIA DE CADA AUTO ─────────────────────────────

   /auto/mercedes-benz-gla-200-2018-12

   NO SE GUARDA EN LA BASE: se calcula con lo que ya está en la ficha.
   Un slug guardado es un dato más que puede quedar viejo —se corrige el
   modelo y la dirección sigue diciendo lo anterior— y otro que hay que
   completarles a mano a los autos que ya estaban cargados. Calculándolo,
   los veinte autos de hoy tienen su dirección desde el primer despliegue
   y el que se cargue mañana la tiene sola.

   EL ID VA AL FINAL Y ES LO ÚNICO QUE SE LEE. El texto de adelante es
   para el que mira la dirección y para Google; quien resuelve el pedido
   es el número. Así, cambiarle el modelo a un auto no rompe el link que
   alguien ya mandó por WhatsApp: la dirección vieja sigue encontrando el
   auto y se contesta un 301 hacia la nueva.

   Sin acentos ni eñes: `normalize('NFD')` los parte en letra + tilde y
   el rango ̀-ͯ se queda con las tildes solas. */
const SITIO = 'https://www.mannaselected.com.ar';

const enTexto = (s) => String(s ?? '')
  .normalize('NFD').replace(/[̀-ͯ]/g, '')
  .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');

const enlaceDe = (a) => '/auto/' +
  [enTexto([a.marca, a.modelo, a.anio].filter(Boolean).join(' ')), a.id]
    .filter(Boolean).join('-');

/* ── respuestas ──────────────────────────────────────────────────── */

const json = (dato, estado = 200, cabeceras = {}) =>
  new Response(JSON.stringify(dato), {
    status: estado,
    headers: { 'content-type': 'application/json; charset=utf-8', ...cabeceras },
  });

const error = (mensaje, estado = 400) => json({ error: mensaje }, estado);

/* ── LA SESIÓN ────────────────────────────────────────────────────

   Una cookie firmada, sin tabla de sesiones. El contenido es público
   —dice cuándo vence y nada más— pero viene con una firma HMAC que sólo
   se puede calcular con el secreto del Worker: cambiarle un byte a la
   fecha invalida la firma.

   SE COMPARA EN TIEMPO CONSTANTE. Un `===` sobre la firma corta apenas
   encuentra el primer byte distinto, y ese tiempo, medido muchas veces,
   filtra la firma byte por byte. `timingSafeEqual` tarda lo mismo
   siempre. */

const textoABytes = (s) => new TextEncoder().encode(s);

async function llave(env) {
  return crypto.subtle.importKey(
    'raw', textoABytes(env.FIRMA_SESION),
    { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']
  );
}

const aBase64 = (buf) =>
  btoa(String.fromCharCode(...new Uint8Array(buf)))
    .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

async function firmar(env, cuerpo) {
  const f = await crypto.subtle.sign('HMAC', await llave(env), textoABytes(cuerpo));
  return `${cuerpo}.${aBase64(f)}`;
}

async function sesionValida(peticion, env) {
  if (!env.FIRMA_SESION) return false;
  const cookie = peticion.headers.get('cookie') || '';
  const cruda = cookie.match(/(?:^|;\s*)sesion=([^;]+)/)?.[1];
  if (!cruda) return false;

  const [cuerpo, firma] = decodeURIComponent(cruda).split('.');
  if (!cuerpo || !firma) return false;

  const esperada = (await firmar(env, cuerpo)).split('.')[1];
  const a = textoABytes(firma), b = textoABytes(esperada);
  if (a.length !== b.length) return false;
  if (!crypto.subtle.timingSafeEqual(a, b)) return false;

  const vence = Number(cuerpo.split('|')[1]);
  return Number.isFinite(vence) && Date.now() < vence;
}

/* ── consultas ───────────────────────────────────────────────────── */

/* Los autos y sus fotos en DOS consultas, no en una por auto. Con una
   por auto, veinte autos son veintiún viajes a la base; así son dos,
   pase lo que pase. */
async function conFotos(env, filas) {
  if (!filas.length) return [];
  const ids = filas.map((f) => f.id);
  const huecos = ids.map(() => '?').join(',');
  const { results: fotos } = await env.DB
    .prepare(`SELECT id, auto_id, clave, orden FROM fotos
              WHERE auto_id IN (${huecos}) ORDER BY orden, id`)
    .bind(...ids).all();

  const porAuto = new Map(filas.map((f) => [f.id, []]));
  for (const f of fotos) porAuto.get(f.auto_id)?.push({ id: f.id, clave: f.clave });
  /* EL `enlace` VIAJA CON EL AUTO y no lo arma cada página por su cuenta.
     Lo usan el garage —para cambiar la dirección al abrir una ficha— y el
     panel —para el botón de copiar el link—; que los dos lo calcularan
     por su lado sería tener la regla escrita en tres lugares y que el día
     que cambie queden dos versiones conviviendo. Lo arma el mismo código
     que después resuelve el pedido. */
  return filas.map((a) => ({ ...a, enlace: enlaceDe(a), fotos: porAuto.get(a.id) || [] }));
}

/* ══════════════════════════════════════════════════════════════════
   LA PÁGINA DE UN AUTO
   ══════════════════════════════════════════════════════════════════

   NO ES UNA PÁGINA NUEVA: ES EL GARAGE CON OTRA CABECERA.

   La tentación era escribir acá el HTML de la ficha. Sería una segunda
   copia del mismo diseño —la galería, el zoom, los datos, el botón de
   consultar— y a la primera corrección en el garage las dos empiezan a
   separarse. En vez de eso se sirve el MISMO /garage/index.html, con dos
   cambios: el <head> pasa a hablar de este auto, y se le deja dicho cuál
   abrir. El resto —estilos, galería, zoom— es el que ya existe y sigue
   habiendo uno solo.

   EL <head> ES TODO EL PUNTO. Lo que ve una persona lo arma el script de
   todos modos; lo que NO puede armar el script es lo que leen WhatsApp,
   Google y las redes, porque miran el HTML antes de que corra nada. Sin
   esto, los seis links de los seis autos comparten título, bajada y foto
   de portada: pegados en un chat se ven todos iguales y no se sabe cuál
   es cuál.

   SE REESCRIBE CON HTMLRewriter Y NO CON REEMPLAZOS DE TEXTO. Streaming,
   y sobre todo: entiende de etiquetas. Un `.replace()` sobre el HTML
   depende de que las comillas y el orden de los atributos no cambien
   nunca — la clase de código que se rompe en silencio el día que alguien
   acomoda una línea del garage. */

/* El texto de la bajada. La descripción del auto si la tiene —cortada,
   porque WhatsApp y Google muestran unos 160 caracteres y el resto es
   peso al pedo—; si no, los datos que la vuelven reconocible. */
function bajadaDe(a) {
  if (a.descripcion) {
    const limpio = a.descripcion.replace(/\s+/g, ' ').trim();
    return limpio.length > 160 ? limpio.slice(0, 157).trimEnd() + '…' : limpio;
  }
  const senas = [
    a.anio,
    a.km !== null && a.km !== undefined ? a.km.toLocaleString('es-AR') + ' km' : null,
    a.motor, a.transmision, a.combustible,
  ].filter(Boolean).join(' · ');
  return [a.marca + ' ' + a.modelo, senas].filter(Boolean).join('. ') +
    '. Unidad seleccionada de Manna Motors.';
}

/* LO QUE ENTIENDE GOOGLE DE UN AUTO EN VENTA. Sin esto, la página es
   texto suelto; con esto, Google sabe que hay un vehículo, de qué año,
   con cuántos kilómetros y a qué precio, y puede mostrarlo como tal.

   El `<` se escapa: un `</script>` dentro de la descripción de un auto
   cerraría la etiqueta antes de tiempo y el resto del JSON quedaría
   escrito en la página. */
function fichaParaGoogle(a, direccion) {
  const dato = {
    '@context': 'https://schema.org',
    '@type': 'Car',
    name: [a.marca, a.modelo, a.anio].filter(Boolean).join(' '),
    brand: { '@type': 'Brand', name: a.marca },
    model: a.modelo,
    url: direccion,
    image: a.fotos.map((f) => `${SITIO}/fotos/${f.clave}-1600.webp`),
  };

  if (a.descripcion) dato.description = a.descripcion;
  if (a.anio) dato.vehicleModelDate = String(a.anio);
  if (a.color) dato.color = a.color;
  if (a.combustible) dato.fuelType = a.combustible;
  if (a.transmision) dato.vehicleTransmission = a.transmision;
  if (a.km !== null && a.km !== undefined) {
    dato.mileageFromOdometer = { '@type': 'QuantitativeValue', value: a.km, unitCode: 'KMT' };
  }
  if (a.precio !== null && a.precio !== undefined) {
    dato.offers = {
      '@type': 'Offer',
      price: a.precio,
      priceCurrency: a.moneda === 'USD' ? 'USD' : 'ARS',
      url: direccion,
      availability: a.estado === 'vendido'
        ? 'https://schema.org/SoldOut' : 'https://schema.org/InStock',
    };
  }

  return JSON.stringify(dato).replace(/</g, '\\u003c');
}

/* Cambia el contenido de una etiqueta suelta del <head>. */
class Contenido {
  constructor(valor) { this.valor = valor; }
  element(el) { el.setAttribute('content', this.valor); }
}

class Atributo {
  constructor(nombre, valor) { this.nombre = nombre; this.valor = valor; }
  element(el) { el.setAttribute(this.nombre, this.valor); }
}

class Afuera {
  element(el) { el.remove(); }
}

async function paginaDeAuto(peticion, env, url, a) {
  const direccion = SITIO + enlaceDe(a);
  const nombre = [a.marca, a.modelo, a.anio].filter(Boolean).join(' ');
  const titulo = a.estado === 'vendido'
    ? `${nombre} (vendido) — Manna Motors Selected`
    : `${nombre} — Manna Motors Selected`;
  const bajada = bajadaDe(a);

  /* LA FOTO DEL AUTO, O LA DE PORTADA SI TODAVÍA NO TIENE NINGUNA. Un
     og:image vacío no deja "sin foto": deja a WhatsApp mostrando un
     rectángulo gris con la dirección, que se ve peor que la portada. */
  /* PARA WHATSAPP, EL JPG CHICO SI ESTÁ. Con el WebP de 1600 px la
     vista previa salía sin foto (Maxi, 29/10). */
  const ogJpg = a.fotos[0] && await env.FOTOS.head(`${a.fotos[0].clave}-og.jpg`).catch(() => null);
  const foto = !a.fotos[0]
    ? `${SITIO}/assets/video/portada-desktop-poster.jpg`
    : ogJpg
    ? `${SITIO}/fotos/${a.fotos[0].clave}-og.jpg`
    : `${SITIO}/fotos/${a.fotos[0].clave}-1600.webp`;

  const pagina = await env.ARCHIVOS.fetch(
    new Request(new URL('/garage/', url), { method: 'GET', headers: peticion.headers })
  );
  if (!pagina.ok) return pagina;

  const armada = new HTMLRewriter()
    .on('title', { element(el) { el.setInnerContent(titulo); } })
    .on('meta[name="description"]', new Contenido(bajada))
    .on('link[rel="canonical"]', new Atributo('href', direccion))
    .on('meta[property="og:type"]', new Contenido('product'))
    .on('meta[property="og:url"]', new Contenido(direccion))
    .on('meta[property="og:title"]', new Contenido(titulo))
    .on('meta[property="og:description"]', new Contenido(bajada))
    .on('meta[property="og:image"]', new Contenido(foto))
    .on('meta[property="og:image:alt"]', new Contenido(nombre))
    /* LAS MEDIDAS DE LA PORTADA NO SON LAS DE ESTA FOTO. Las del garage
       están escritas a mano en el HTML y acá no se sabe cuánto mide la
       foto del auto: se guarda achicada en el navegador y el alto depende
       de cómo venía. Declarar una medida falsa es peor que no declarar
       ninguna —WhatsApp reserva ese hueco y después entra otra cosa—, así
       que se van. */
    .on('meta[property="og:image:width"]', new Afuera())
    .on('meta[property="og:image:height"]', new Afuera())
    .on('meta[name="twitter:title"]', new Contenido(titulo))
    .on('meta[name="twitter:description"]', new Contenido(bajada))
    .on('meta[name="twitter:image"]', new Contenido(foto))
    /* EL ID VA EN EL HTML Y NO SE DEDUCE DE LA DIRECCIÓN. El script
       podría leerlo del propio `location`, pero entonces la regla de qué
       forma tiene una dirección de auto viviría en dos lados. Acá el
       Worker ya la resolvió —y ya sabe que ese auto existe y está
       publicado—; lo que queda es pasarle el número. */
    .on('head', {
      element(el) {
        el.append(`<script>window.__AUTO=${a.id};</script>` +
          `<script type="application/ld+json">${fichaParaGoogle(a, direccion)}</script>`,
          { html: true });
      },
    })
    .transform(pagina);

  return new Response(armada.body, {
    status: 200,
    headers: {
      'content-type': 'text/html; charset=utf-8',
      /* El mismo criterio que /garage/ en _headers: la página reparte
         las direcciones de las fotos, así que se pregunta siempre. Esas
         reglas son para los archivos del disco y esto lo arma el Worker,
         por eso van escritas acá. */
      'cache-control': 'no-cache',
      'cdn-cache-control': 'no-store',
    },
  });
}

/* ══════════════════════════════════════════════════════════════════
   EL WEBHOOK DE META (WhatsApp e Instagram)
   ══════════════════════════════════════════════════════════════════

   Es la dirección a la que Meta avisa cada vez que llega un mensaje:
   /api/meta/webhook. Una sola para los dos canales —la app de Meta es
   una y el cuerpo de cada aviso dice de dónde viene (`object` vale
   'whatsapp_business_account' o 'instagram')—.

   POR AHORA SOLO ESCUCHA. Recibe, comprueba que el aviso sea de Meta y
   lo deja en el log de Cloudflare. Contestar con la IA es el paso
   siguiente; primero hay que ver llegar mensajes reales y saber qué
   forma tienen.

   DOS SECRETOS Y NO UNO, porque sirven para cosas distintas:

     META_VERIFY_TOKEN   lo inventamos nosotros y se pega en el panel de
                         Meta. Sólo sirve para el apretón de manos del
                         alta: Meta lo manda una vez para comprobar que
                         la dirección es nuestra.

     META_APP_SECRET     lo da Meta (Configuración de la app → Básica →
                         Clave secreta). Con él Meta firma CADA aviso,
                         y es lo que impide que cualquiera que conozca
                         la dirección nos mande mensajes inventados. */

/* EL ALTA. Meta pide GET con tres parámetros y espera que le devolvamos
   `hub.challenge` tal cual, en texto plano, sólo si el token coincide.
   Cualquier otra respuesta —un JSON, un 200 vacío— y el panel de Meta
   dice que no pudo verificar la dirección. */
function verificarWebhook(url, env) {
  if (!env.META_VERIFY_TOKEN) {
    return new Response('Falta cargar META_VERIFY_TOKEN', { status: 503 });
  }
  const modo = url.searchParams.get('hub.mode');
  const token = url.searchParams.get('hub.verify_token') || '';
  const desafio = url.searchParams.get('hub.challenge') || '';

  const a = textoABytes(token), b = textoABytes(env.META_VERIFY_TOKEN);
  const coincide = a.length === b.length && crypto.subtle.timingSafeEqual(a, b);

  if (modo !== 'subscribe' || !coincide) {
    return new Response('No autorizado', { status: 403 });
  }
  return new Response(desafio, {
    status: 200,
    headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' },
  });
}

/* LA FIRMA SE CALCULA SOBRE EL CUERPO CRUDO, byte por byte. Por eso se
   lee como texto antes de interpretarlo: un JSON parseado y vuelto a
   escribir puede cambiar espacios o el orden, y la firma ya no cierra.

   Meta la manda como `sha256=` + el HMAC en hexadecimal. */
async function firmaDeMetaValida(crudo, cabecera, secreto) {
  if (!cabecera?.startsWith('sha256=')) return false;
  const llaveMeta = await crypto.subtle.importKey(
    'raw', textoABytes(secreto), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']
  );
  const firma = await crypto.subtle.sign('HMAC', llaveMeta, textoABytes(crudo));
  const esperada = [...new Uint8Array(firma)]
    .map((b) => b.toString(16).padStart(2, '0')).join('');
  const a = textoABytes(cabecera.slice('sha256='.length).toLowerCase());
  const b = textoABytes(esperada);
  return a.length === b.length && crypto.subtle.timingSafeEqual(a, b);
}

/* QUÉ MANDA CADA CANAL, PUESTO EN UNA SOLA FORMA.

   Los tres avisos de Meta tienen cuerpos distintos y hay que leerlos
   distinto:

     WhatsApp   entry[].changes[].value.messages[]  — el teléfono viene
                en `from` y el nombre en `contacts[]`, aparte.
     Instagram  entry[].messaging[]                 — el IGSID en
     Messenger  entry[].messaging[]                   `sender.id`.

   `object` vale 'whatsapp_business_account', 'instagram' o —ojo— 'page'
   para Messenger, que no se llama 'messenger' en ningún lado.

   SE IGNORAN los avisos de estado de WhatsApp (entregado, leído) porque no son
   mensajes de nadie. Los `is_echo` de Instagram y Messenger SÍ se miran (Maxi,
   18/11): si no los mandó el bot, los mandó alguien del equipo y el chat es suyo. */
/* DE QUÉ ANUNCIO VINO, si vino de uno. Cada canal lo manda con otra
   forma; acá queda una sola: id, título y texto del anuncio. */
/* LA IMAGEN Y LA HORA TAMBIÉN (Maxi, 16/12, Miguel …3200: volvió por un anuncio
   nuevo y el bot le habló de la GLA, que era de la charla vieja). Muchos anuncios
   no nombran el auto en el texto: entonces no se adivina por la imagen (18/12),
   el bot pregunta. La hora dice desde
   qué mensaje de la charla manda este anuncio (ver `anuncioNuevo`). */
function anuncioDe(ref, canal, marca = null) {
  if (!ref) return null;
  const d = ref.ads_context_data ?? {};
  const a = canal === 'whatsapp'
    ? { id: ref.source_id ?? null, titulo: ref.headline ?? null, texto: ref.body ?? null,
        imagen: ref.image_url ?? ref.thumbnail_url ?? null, video: ref.video_url ?? null }
    : { id: ref.ad_id ?? null, titulo: d.ad_title ?? null, texto: null,
        imagen: d.photo_url ?? null, video: d.video_url ?? null };
  if (!(a.id || a.titulo || a.texto || a.imagen || a.video)) return null;
  const n = Number(marca);
  const ms = n > 0 ? (n < 1e12 ? n * 1000 : n) : Date.now();
  return JSON.stringify({ ...a, visto: new Date(ms).toISOString() });
}

function mensajesDelAviso(aviso, nuestroId = null) {
  const salida = [];
  if (!aviso?.entry) return salida;

  const canalDe = (obj) =>
    obj === 'whatsapp_business_account' ? 'whatsapp'
    : obj === 'instagram' ? 'instagram'
    : obj === 'page' ? 'messenger'
    : null;

  const canal = canalDe(aviso.object);
  if (!canal) return salida;

  for (const entrada of aviso.entry) {
    if (canal === 'whatsapp') {
      for (const cambio of entrada.changes ?? []) {
        const valor = cambio.value ?? {};

        /* SOLO EL NUMERO POR EL QUE CONTESTAMOS.

           Una app de Meta puede estar suscrita a mas de un numero —el
           de prueba quedo suscrito de cuando se usaba— y todos entran
           por el mismo webhook. Atenderlos todos termina en lo peor que
           puede pasar: alguien le escribe a un numero y le contesta
           otro, porque el bot manda siempre por WHATSAPP_PHONE_ID.

           Pasa aca y no al contestar porque un mensaje que no vamos a
           poder contestar bien tampoco queremos guardarlo: ensucia la
           bandeja con charlas que nadie puede seguir.

           Si el aviso no dice a que numero entro, se atiende igual: no
           saberlo no es razon para tirarlo. */
        const entroA = valor.metadata?.phone_number_id;
        if (nuestroId && entroA && String(entroA) !== String(nuestroId)) continue;
        /* El nombre llega en una lista aparte, emparejada por wa_id. */
        const nombres = {};
        for (const c of valor.contacts ?? []) {
          if (c?.wa_id) nombres[c.wa_id] = c?.profile?.name ?? null;
        }
        for (const m of valor.messages ?? []) {
          /* EL BOTÓN QUE TOCÓ (Maxi, 11/11, caso César: el saludo del anuncio
             decía "325i", él tocó el botón y el bot le preguntó qué auto
             buscaba). Un botón o una respuesta rápida llegan como "button"
             o "interactive", con el texto en otro lado: antes quedaban como
             "otro" y sin texto, y el bot no sabía de qué hablaba. */
          const delBoton = m.button?.text ?? m.button?.payload
            ?? m.interactive?.button_reply?.title ?? m.interactive?.list_reply?.title ?? null;
          /* Lo que todavía no sabemos leer queda en el log (sólo el tipo y
             qué campos trae, nada del cliente) para ver qué fue. */
          if (!delBoton && tipoConocido(m.type) === 'otro') {
            console.log(JSON.stringify({ whatsapp_otro: m.type, campos: Object.keys(m), con_anuncio: Boolean(m.referral) }));
          }
          salida.push({
            canal,
            externo_id: m.from,
            nombre: nombres[m.from] ?? null,
            mensaje_id: m.id,
            cita: m.context?.id ?? null,
            tipo: delBoton ? 'texto' : tipoConocido(m.type),
            /* Una foto con leyenda trae texto igual: "este es el mío,
               tiene 40 mil km" es justo lo que el bot tiene que leer. */
            texto: m.text?.body ?? m[m.type]?.caption ?? m[m.type]?.body ?? m[m.type]?.text ?? delBoton
              /* LA RESPUESTA A UN ANUNCIO EN ESTADOS (Maxi, 9/12: "Precio?" y
                 "quiero info del M240i" llegaron sin texto). Meta la manda con
                 un tipo que no sabemos leer y sin lo que escribió. Queda una
                 marca para que el bot sepa qué pasó y no conteste a ciegas. */
              ?? (!['sticker', 'reaction', 'contacts', 'system', 'order'].includes(m.type)
                  && tipoConocido(m.type) === 'otro' ? MARCA_ESTADOS : null),
            clase: 'mensaje',
            media_id: null,
            anuncio: anuncioDe(m.referral, canal, m.timestamp),
            /* Un audio: con qué pedirlo a Meta para pasarlo a texto. */
            audio: m.type === 'audio' && m.audio?.id ? { whatsappId: m.audio.id } : null,
            foto: m.type === 'image' && m.image?.id ? { whatsappId: m.image.id } : null,
          });
        }

        /* LO QUE CONTESTAN DESDE EL CELULAR, QUE TAMBIEN ES NUESTRO.

           Con la coexistencia el numero vive en dos lados a la vez: el
           panel y la app de WhatsApp del celular. Cuando alguien del
           equipo contesta desde el celular, Meta no lo manda como un
           mensaje mas: lo manda aparte, en 'smb_message_echoes'.

           SIN ESTO EL PANEL VE MEDIA CHARLA. Y es peor que incompleto:
           la IA no se entera de que ya le contestaron y vuelve a
           contestar lo mismo, encima de una persona.

           Guardarlos alcanza para las dos cosas. Van al contexto que lee
           la IA, y como `atenderSolo` solo contesta si el ultimo mensaje
           del chat es el que lo disparo, una respuesta desde el celular
           lo deja callado sin que haya que avisarle nada.

           `m.to` es el telefono del cliente: el eco va de nosotros hacia
           el, asi que la conversacion es la misma de siempre. */
        for (const m of valor.message_echoes ?? []) {
          salida.push({
            canal,
            externo_id: m.to,
            nombre: null,
            mensaje_id: m.id,
            tipo: tipoConocido(m.type),
            texto: m.text?.body ?? m[m.type]?.caption ?? null,
            clase: 'mensaje',
            media_id: null,
            direccion: 'saliente',
            autor: 'persona',
            desdeElCelular: true,
          });
        }
      }
    } else {
      for (const ev of entrada.messaging ?? []) {
        /* En Messenger e Instagram el anuncio puede llegar solo, al abrir
           la conversación, antes del primer mensaje. Se guarda igual. */
        if (!ev?.message && ev?.referral && ev.sender?.id) {
          salida.push({ canal, externo_id: ev.sender.id, nombre: null,
            soloAnuncio: true, anuncio: anuncioDe(ev.referral, canal, ev.timestamp) });
          continue;
        }
        /* LO QUE CONTESTA EL EQUIPO DESDE INSTAGRAM O MESSENGER (Maxi, 18/11: "¡Sigue el
           equipo!"). Vuelve como eco (is_echo). Antes se tiraban todos y el bot no se
           enteraba de que había entrado una persona: seguía contestando encima. Ahora el
           eco se guarda como del equipo; `guardarEntrantes` descarta los que son del bot. */
        if (ev?.message?.is_echo) {
          if (ev.recipient?.id) {
            salida.push({
              canal,
              externo_id: ev.recipient.id,
              nombre: null,
              mensaje_id: ev.message.mid,
              tipo: ev.message.text ? 'texto' : tipoConocido(ev.message.attachments?.[0]?.type),
              texto: ev.message.text ?? null,
              clase: 'mensaje',
              media_id: null,
              direccion: 'saliente',
              autor: 'persona',
              ecoMeta: true,
            });
          }
          continue;
        }
        if (!ev?.message) continue;
        salida.push({
          canal,
          externo_id: ev.sender?.id,
          nombre: null,
          mensaje_id: ev.message.mid,
          tipo: ev.message.text ? 'texto' : tipoConocido(ev.message.attachments?.[0]?.type),
          texto: ev.message.text ?? null,
          clase: 'mensaje',
          /* SI RESPONDE A UNA HISTORIA O COMPARTE UNA PUBLICACIÓN, de cuál
             (Maxi, 29/10: un "Info" a la historia del C300 es por el C300).
             La historia se borra a las 24 h: su imagen se guarda aparte
             para poder reconocer el auto (`historias`). */
          media_id: ev.message.reply_to?.story?.id
            ?? ev.message.attachments?.[0]?.payload?.reel_video_id
            ?? ev.message.attachments?.[0]?.payload?.ig_post_media_id
            ?? null,
          historiaUrl: ev.message.reply_to?.story?.url ?? null,
          anuncio: anuncioDe(ev.message.referral ?? ev.referral, canal, ev.timestamp),
          audio: ev.message.attachments?.[0]?.type === 'audio' && ev.message.attachments[0].payload?.url
            ? { url: ev.message.attachments[0].payload.url } : null,
          foto: ev.message.attachments?.[0]?.type === 'image' && ev.message.attachments[0].payload?.url
            ? { url: ev.message.attachments[0].payload.url } : null,
        });
      }

      /* LOS COMENTARIOS VIENEN POR OTRA PUERTA.
         Los privados llegan en `messaging`; los comentarios en
         `changes`, con otra forma. Van a la misma bandeja igual: para
         el negocio los dos son alguien preguntando.

         SE GUARDA DE QUÉ PUBLICACIÓN VINO. Es lo que después le permite
         a la IA saber que el "¿cuánto sale?" es por la Hilux y no por
         un auto cualquiera. */
      for (const cambio of entrada.changes ?? []) {
        /* DOS NOMBRES PARA LA MISMA PUERTA, y ninguno de los dos campos
           se llama igual adentro.

           Instagram manda el campo `comments` y nada más. Facebook
           manda `feed`, que es todo lo que pasa en la página: una
           publicación nueva, un me gusta, una reacción, algo que se
           borró, algo que se escondió. De ahí hay que quedarse SÓLO con
           un comentario recién puesto (`item` comentario, `verb`
           agregar); lo demás no es nadie preguntando nada.

           Y después el id es `id` o `comment_id`, el texto es `text` o
           `message`, la publicación es `media.id` o `post_id`, y el
           nombre viene como `username` o como `name`. Se emparejan acá,
           una sola vez, y de esta línea para abajo los dos canales son
           el mismo comentario. */
        const esIg = cambio?.field === 'comments';
        if (!esIg && cambio?.field !== 'feed') continue;
        const v = cambio.value ?? {};
        if (!esIg && (v.item !== 'comment' || v.verb !== 'add')) continue;
        if (!v.from?.id) continue;

        const comentarioId = esIg ? v.id : v.comment_id;
        if (!comentarioId) continue;

        /* Un comentario nuestro no es una consulta entrante: es una
           respuesta. Se reconoce porque viene de la misma cuenta que
           recibe el aviso. */
        const propio = v.from.id === entrada.id;

        salida.push({
          canal,
          externo_id: propio ? (v.parent_id ? null : v.from.id) : v.from.id,
          nombre: (esIg ? v.from.username : v.from.name) ?? null,
          mensaje_id: comentarioId,
          tipo: 'texto',
          texto: (esIg ? v.text : v.message) ?? null,
          clase: 'comentario',
          media_id: (esIg ? v.media?.id : v.post_id) ?? null,
          direccion: propio ? 'saliente' : 'entrante',
        });
      }
    }
  }
  return salida.filter((m) => m.externo_id);
}

const MARCA_ESTADOS = '[Respuesta a un anuncio en estados: WhatsApp no deja leer el mensaje]';
const TIPOS_MENSAJE = ['texto','imagen','audio','video','documento','ubicacion'];
const tipoConocido = (t) => {
  const mapa = { image: 'imagen', audio: 'audio', video: 'video',
                 document: 'documento', file: 'documento',
                 location: 'ubicacion', text: 'texto' };
  const v = mapa[t] ?? t;
  return TIPOS_MENSAJE.includes(v) ? v : 'otro';
};

/* GUARDAR, SIN DUPLICAR.

   Meta reintenta el mismo aviso si no le contestamos 200 a tiempo, y
   reintentar es lo normal. Por eso el id de mensaje de Meta es UNIQUE en
   la tabla y acá se inserta con OR IGNORE: el segundo intento no escribe
   nada y no rompe.

   `ultimo` se pisa en cada mensaje porque es el reloj de los 12 meses de
   conservación.

   DEVUELVE QUÉ MENSAJES PRIVADOS ENTRARON RECIÉN, con su conversación:
   es lo que el bot necesita para saber a quién contestar. Un reintento
   de Meta no escribe nada y por eso no aparece: no se contesta dos veces
   el mismo mensaje. */
/* ¿YA ESTÁ LA COLUMNA DEL ANUNCIO? (esquema/012-anuncio.sql)
   La web se publica sola al subir código, y la base se cambia a mano:
   puede pasar que el código llegue antes que la columna. Sin esto, cada
   mensaje que entrara en ese rato fallaría al guardarse. Se pregunta una
   vez por arranque del Worker. */
let conAnuncio = null;
async function hayColumnaAnuncio(env) {
  if (conAnuncio === null) {
    const { results } = await env.DB.prepare('PRAGMA table_info(conversaciones)').all();
    conAnuncio = (results ?? []).some((c) => c.name === 'anuncio');
  }
  return conAnuncio;
}

async function guardarEntrantes(env, lista) {
  const audios = [];
  const fotos = [];
  const anuncioOk = await hayColumnaAnuncio(env);
  /* LAS CONVERSACIONES QUE HAY QUE CONTESTAR, y sólo ésas: dónde entró
     un mensaje NUEVO de la otra persona, privado o comentario, con el id
     de ese mensaje. "Nuevo" es literal: un reintento de Meta no escribe
     nada en la base (INSERT OR IGNORE) y por eso no aparece. */
  const disparos = [];
  for (const m of lista) {
    const conv = anuncioOk
      ? await env.DB.prepare(
        `INSERT INTO conversaciones (canal, externo_id, nombre, anuncio)
              VALUES (?, ?, ?, ?)
         ON CONFLICT (canal, externo_id) DO UPDATE SET
              ultimo = datetime('now'),
              nombre = COALESCE(excluded.nombre, conversaciones.nombre),
              anuncio = COALESCE(excluded.anuncio, conversaciones.anuncio)
           RETURNING id`
      ).bind(m.canal, m.externo_id, m.nombre, m.anuncio ?? null).first()
      : await env.DB.prepare(
        `INSERT INTO conversaciones (canal, externo_id, nombre)
              VALUES (?, ?, ?)
         ON CONFLICT (canal, externo_id) DO UPDATE SET
              ultimo = datetime('now'),
              nombre = COALESCE(excluded.nombre, conversaciones.nombre)
           RETURNING id`
      ).bind(m.canal, m.externo_id, m.nombre).first();

    if (!conv?.id || m.soloAnuncio) continue;

    /* UN ECO DE INSTAGRAM O MESSENGER: si lo mandó el bot no es del equipo. Se espera
       un momento a que el bot termine de guardar lo suyo y se compara: mismo id, o un
       mensaje del bot de los últimos 3 minutos con el mismo texto (o, si es una foto o
       un adjunto, cualquier mensaje del bot de los últimos 3 minutos). */
    if (m.ecoMeta) {
      await new Promise((listo) => setTimeout(listo, 4000));
      const delBot = await env.DB.prepare(
        `SELECT 1 FROM mensajes WHERE conversacion_id = ? AND direccion = 'saliente'
            AND (externo_id = ? OR (autor = 'ia' AND creado > datetime('now','-3 minutes')
                 AND (? IS NULL OR texto = ? OR instr(?, texto) > 0 OR instr(texto, ?) > 0)))
          LIMIT 1`
      ).bind(conv.id, m.mensaje_id ?? '', m.texto ?? null, m.texto ?? '', m.texto ?? '', m.texto ?? '').first();
      if (delBot) continue;
      m.desdeElCelular = true;
    }

    /* EL NOMBRE DE INSTAGRAM (Maxi, 14/11: "acá arriba está clarito que
       dice Marcos. ¿Para qué le preguntás el nombre?"). El aviso de un
       privado de Instagram no trae el nombre: se le pide al perfil una
       sola vez, cuando el chat todavía no tiene. Si falla, sigue sin. */
    if (m.canal === 'instagram' && !m.nombre && m.direccion !== 'saliente' && m.clase !== 'comentario') {
      const ya = await env.DB.prepare('SELECT nombre FROM conversaciones WHERE id = ?').bind(conv.id).first();
      if (!ya?.nombre) {
        const perfil = await igLlamar(env, `/${encodeURIComponent(m.externo_id)}?fields=name,username`).catch(() => null);
        /* Sólo el nombre real: el usuario no es un nombre (24/11, "catainaki"). */
        const nombre = String(perfil?.name || '').trim().slice(0, 80);
        if (nombre) {
          await env.DB.prepare('UPDATE conversaciones SET nombre = ? WHERE id = ? AND nombre IS NULL')
            .bind(nombre, conv.id).run();
        }
      }
    }

    if (m.media_id && m.historiaUrl) {
      const h = (await leerEstado(env, 'historias'))?.valor ?? {};
      h[m.media_id] = m.historiaUrl;
      await guardarEstado(env, 'historias', Object.fromEntries(Object.entries(h).slice(-200)));
    }

    /* `direccion` puede venir en el aviso: un comentario nuestro es
       saliente aunque llegue por el mismo webhook que los entrantes.
       Lo que no la trae es entrante, que es el caso normal. */
    const r = await env.DB.prepare(
      `INSERT OR IGNORE INTO mensajes
         (conversacion_id, externo_id, direccion, autor, tipo, texto, clase, media_id)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    ).bind(
      conv.id, m.mensaje_id ?? null, m.direccion ?? 'entrante', m.autor ?? null,
      m.tipo, m.texto, m.clase ?? 'mensaje', m.media_id ?? null
    ).run();

    /* LA FOTO DE SU AUTO, A IMPORTANTE AL LLEGAR (Maxi, 22/11: "mandaron algunas
       fotos y no los pusiste en importante"). Gus mandó la foto de su 323i y
       Maxi tomó la charla al toque: el bot ya no pasó y no quedó. Ahora no
       depende de quién conteste. Desde el 22/12 (Maxi: "cuando mandan fotos, va
       importante. Punto.") toda foto o video del cliente entra a Importante, de lo que
       sea que hable y de cómo esté marcado el chat. */
    if (r.meta?.changes && (m.direccion ?? 'entrante') === 'entrante' && ['imagen', 'video'].includes(m.tipo)) {
      try {
        await sumarAImportantesSiHayFotos(env, conv.id, { siempre: true });
      } catch (e) {
        console.error('Importantes al llegar la foto:', e?.message ?? e);
      }
    }

    /* SI ALGUIEN DEL EQUIPO ESCRIBE DESDE EL CELULAR, EL CHAT ES SUYO.
       Antes el bot se callaba sólo frente a ese mensaje y al siguiente
       del cliente volvía a contestar, encima de la persona (Ram, 28/10:
       el equipo se despidió y el bot le contestó al "Ok"). Ahora el chat
       pasa a "lo atiende una persona" y el bot no vuelve hasta que lo
       devuelvan desde el panel.
       LOS AUTOMÁTICOS DE LA APP NO CUENTAN. El saludo y el mensaje de
       ausencia de WhatsApp Business también llegan como eco, pero salen
       al instante; una persona tarda más. Por eso un eco a menos de 15
       segundos del último mensaje del cliente no toma el chat. */
    if (r.meta?.changes && m.desdeElCelular) {
      const ult = await env.DB.prepare(
        `SELECT (julianday('now') - julianday(MAX(creado))) * 86400 AS seg
           FROM mensajes WHERE conversacion_id = ? AND direccion = 'entrante'`
      ).bind(conv.id).first();
      if (ult?.seg == null || ult.seg > 15) {
        await env.DB.prepare(
          `UPDATE conversaciones SET humano = 1,
                  nota = COALESCE(nota, 'Lo tomó alguien del equipo desde el celular')
            WHERE id = ? AND humano = 0`
        ).bind(conv.id).run();
      }
    }

    if (r.meta?.changes && m.audio) audios.push({ fila: r.meta.last_row_id, ...m.audio });
    if (r.meta?.changes && m.foto) fotos.push({ fila: r.meta.last_row_id, texto: m.texto ?? null, ...m.foto });

    if (r.meta?.changes && (m.direccion ?? 'entrante') === 'entrante') {
      /* Si la misma persona mandó varios en un aviso, cuenta el último. */
      const previo = disparos.find((d) => d.conversacion === conv.id);
      if (previo) Object.assign(previo, { mensaje: r.meta.last_row_id, cita: m.cita ?? null });
      else disparos.push({ conversacion: conv.id, canal: m.canal, mensaje: r.meta.last_row_id, cita: m.cita ?? null });
    }
  }
  /* Los audios nuevos viajan colgados de la lista, para pasarlos a texto
     antes de que conteste el bot (ver `transcribirAudios`). */
  disparos.audios = audios;
  disparos.fotos = fotos;
  return disparos;
}

/* ── LOS AUDIOS, A TEXTO ─────────────────────────────────────────

   Pedido de Maxi (28/10): que el bot entienda los audios. Los pasa a
   texto WHISPER, PERO EL DE CLOUDFLARE (Workers AI), no el de OpenAI: el
   audio no sale de Cloudflare, que ya está declarado ante Meta y en
   /privacidad/. Usar el de OpenAI sería sumar un proveedor, y eso pide
   antes cambiar la política (CLAUDE.md, regla 1).

   EL AUDIO NO SE GUARDA. Se baja de Meta, se pasa a texto y se descarta;
   en la base queda sólo el texto, en el mismo mensaje, como si lo
   hubiera escrito. Se borra con la conversación, como todo.

   SI FALLA, NO PASA NADA GRAVE: el mensaje queda como "[Mandó un audio]"
   y el bot hace lo de antes, pasarlo a una persona. */
const TOPE_AUDIO = 15 * 1024 * 1024;

/* Baja un archivo de Meta: un audio o una foto. Devuelve los bytes y de
   qué tipo son. */
async function bajarDeMeta(env, a) {
  if (a.whatsappId) {
    /* WhatsApp da primero la dirección, y después el archivo, los dos con
       el token: el link solo no alcanza. */
    if (!env.WHATSAPP_TOKEN) return null;
    const auth = { authorization: `Bearer ${env.WHATSAPP_TOKEN}` };
    const meta = await fetch(`${GRAPH}/${a.whatsappId}`, { headers: auth }).then((r) => r.json());
    if (!meta?.url) return null;
    const r = await fetch(meta.url, { headers: auth });
    return r.ok ? { bytes: await r.arrayBuffer(), tipo: meta.mime_type || r.headers.get('content-type') } : null;
  }
  if (a.url) {
    const r = await fetch(a.url);
    return r.ok ? { bytes: await r.arrayBuffer(), tipo: r.headers.get('content-type') } : null;
  }
  return null;
}

/* Base64 común, no el "url" de las sesiones: así lo piden la API de
   Anthropic y Workers AI. */
const aBase64Plano = (bytes) => {
  const crudo = new Uint8Array(bytes);
  let s = '';
  for (let i = 0; i < crudo.length; i += 0x8000) s += String.fromCharCode(...crudo.subarray(i, i + 0x8000));
  return btoa(s);
};

/* ── LAS FOTOS, MIRADAS ───────────────────────────────────────────

   Pedido de Maxi (28/10): un cliente mandó la foto del tablero con
   104.455 km y el bot le volvió a preguntar los kilómetros. Ahora cada
   foto que llega la mira Claude (Anthropic, ya declarado) y deja una
   línea con lo que muestra: el odómetro, qué auto es, de qué lado. El bot
   lee esa línea y no pregunta lo que ya se ve.

   LA FOTO NO SE GUARDA, sólo la línea. Y la línea nunca lleva patentes,
   documentos ni datos de personas: se le pide así, porque guardar lo
   mínimo es un compromiso (CLAUDE.md, regla 3).

   Van todas a la vez: un cliente manda cinco fotos juntas, y una por
   una no entrarían en el tiempo que da Cloudflare antes de contestar. */
const TOPE_FOTO = 4.5 * 1024 * 1024;
const TIPOS_FOTO = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
const MARCA_FOTO = '[Se ve: ';

async function describirFotos(env, fotos = []) {
  if (!env.ANTHROPIC_API_KEY || !fotos.length) return;
  const client = clienteIA(env, 'Fotos de clientes');
  await Promise.all(fotos.slice(0, 8).map(async (f) => {
    try {
      const bajado = await bajarDeMeta(env, f);
      const tipo = String(bajado?.tipo ?? '').split(';')[0].trim();
      const sirve = bajado && bajado.bytes.byteLength <= TOPE_FOTO && TIPOS_FOTO.includes(tipo);
      /* SI NO SE PUDO BAJAR O ES MUY PESADA (2/11: una foto de Instagram
         llegó y el bot dijo "no me llega bien"), y es un link público de
         Instagram o Messenger, se le pasa el link directo a Claude. */
      if (!sirve && !f.url) return;
      const imagen = sirve
        ? { type: 'image', source: { type: 'base64', media_type: tipo, data: aBase64Plano(bajado.bytes) } }
        : { type: 'image', source: { type: 'url', url: f.url } };
      const r = await client.messages.create({
        model: MODELO_CHARLA,
        max_tokens: 800,
        output_config: { effort: 'low' },
        messages: [{
          role: 'user',
          content: [
            imagen,
            { type: 'text', text: `Un cliente de una concesionaria de autos mandó esta foto por chat. Mirala al detalle y describila en castellano, en pocas líneas: qué es, marca, modelo y versión si se distinguen, color, estado por afuera y por adentro, detalles que se vean (golpes, rayones, llantas, tapizado, techo) y de qué lado se ve. Si se ve el tablero, escribí los kilómetros EXACTOS del odómetro, tal cual se leen. SI ES LA CÉDULA DEL AUTO (verde o azul) O EL TÍTULO, leela con cuidado y escribí: "Es la cédula del auto: marca ..., modelo ..., tipo/versión ..., año ..." con lo que figure impreso (Maxi, 17/11: "cuando te pasan una cédula, leela"). Nunca escribas patentes, dominio, número de chasis o de motor, números de documento, nombres ni datos de personas. No inventes lo que no se ve. Respondé sólo la descripción.` },
          ],
        }],
      });
      const linea = (r.content ?? []).filter((b) => b.type === 'text').map((b) => b.text).join(' ')
        .replace(/\s+/g, ' ').trim().slice(0, 900);
      if (!linea) return;
      const texto = (f.texto ? f.texto + '\n' : '') + MARCA_FOTO + linea + ']';
      await env.DB.prepare('UPDATE mensajes SET texto = ? WHERE id = ?').bind(texto, f.fila).run();
    } catch (e) {
      console.error('No se pudo mirar una foto:', e?.message ?? e);
    }
  }));
}

async function transcribirAudios(env, audios = []) {
  if (!env.AI || !audios.length) return;
  for (const a of audios) {
    try {
      const bajado = await bajarDeMeta(env, a);
      if (!bajado || bajado.bytes.byteLength > TOPE_AUDIO) continue;
      const r = await env.AI.run('@cf/openai/whisper-large-v3-turbo', {
        audio: aBase64Plano(bajado.bytes), language: 'es',
      });
      const texto = String(r?.text ?? '').trim().slice(0, 4000);
      if (texto) {
        await env.DB.prepare('UPDATE mensajes SET texto = ? WHERE id = ?').bind(texto, a.fila).run();
      }
    } catch (e) {
      console.error('No se pudo pasar un audio a texto:', e?.message ?? e);
    }
  }
}

/* ── INSTAGRAM: CONTESTAR ────────────────────────────────────────
   ══════════════════════════════════════════════════════════════════

   Hasta acá el Worker sólo escuchaba. Esto es lo que habla.

   OTRA DIRECCIÓN Y OTRA LLAVE QUE LAS DE FACEBOOK. Instagram conectado
   por "inicio de sesión de Instagram" vive en graph.instagram.com y usa
   su propio token (`META_IG_TOKEN`), no el de la página.

   LAS 24 HORAS MANDAN. Se puede escribir libre sólo dentro de las 24
   horas desde el último mensaje de esa persona. Pasado ese plazo la API
   contesta un error, y acá ese error se devuelve tal cual al panel en
   vez de tragárselo: el que está atendiendo tiene que entender por qué
   no salió, y "falló" no se lo explica. */

const IG_API = 'https://graph.instagram.com/v23.0';

/* ── EL TOKEN DE INSTAGRAM SE RENUEVA SOLO (28/12/2026) ──────────

   Dura 60 días y no existe uno eterno. El 20/12 se venció y el bot
   dejó de contestar Instagram sin que nadie se enterara. Meta deja
   canjearlo por otro de 60 días mientras siga vivo, así que se renueva
   cada 7 días desde el reloj (`cuidarLlaves`).

   DÓNDE VIVE EL RENOVADO. El Worker no puede reescribir sus propios
   secretos, así que va a `estado.ig_llave`, pero CIFRADO (AES-GCM) con
   una clave que sale de META_IG_APP_SECRET, que no está en la base. En
   D1 y en los backups queda algo que solo no sirve para nada.

   SI SE CARGA UN TOKEN NUEVO A MANO, GANA ESE: lo guardado lleva la
   huella del secreto del que salió, y si no coincide se ignora. */
const huellaDe = async (t) => [...new Uint8Array(
  await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t)))]
  .slice(0, 8).map((b) => b.toString(16).padStart(2, '0')).join('');

const claveDeLlaves = async (env) => crypto.subtle.importKey('raw',
  await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`ig_llave|${env.META_IG_APP_SECRET}`)),
  'AES-GCM', false, ['encrypt', 'decrypt']);

const aB64 = (b) => btoa(String.fromCharCode(...new Uint8Array(b)));
const deB64 = (t) => Uint8Array.from(atob(t), (c) => c.charCodeAt(0));

let igEnMemoria = null; // { huella, token, hasta }

async function llaveDeInstagram(env) {
  const huella = await huellaDe(env.META_IG_TOKEN);
  if (igEnMemoria?.huella === huella && igEnMemoria.hasta > Date.now()) return igEnMemoria.token;
  let token = env.META_IG_TOKEN;
  try {
    const g = (await leerEstado(env, 'ig_llave'))?.valor;
    if (g?.huella === huella && g.cifrado && env.META_IG_APP_SECRET) {
      token = new TextDecoder().decode(await crypto.subtle.decrypt(
        { name: 'AES-GCM', iv: deB64(g.iv) }, await claveDeLlaves(env), deB64(g.cifrado)));
    }
  } catch (e) { console.error('No se pudo leer el token renovado de Instagram:', e?.message ?? e); }
  igEnMemoria = { huella, token, hasta: Date.now() + 30 * 60 * 1000 };
  return token;
}

const DIA_MS = 24 * 60 * 60 * 1000;

/* CUIDA LAS DOS LLAVES QUE SE VENCEN. Corre con el reloj, pero hace algo
   como mucho una vez por día. Lo que no puede arreglar lo avisa. */
async function cuidarLlaves(env) {
  const c = (await leerEstado(env, 'llaves_cuidado'))?.valor ?? {};
  const huellaIg = env.META_IG_TOKEN ? await huellaDe(env.META_IG_TOKEN) : null;
  const huellaMs = env.META_MESSENGER_TOKEN ? await huellaDe(env.META_MESSENGER_TOKEN) : null;
  const cambio = c.ig !== huellaIg || c.ms !== huellaMs;
  if (!cambio && Date.now() - (c.cuando ?? 0) < DIA_MS) return;
  await guardarEstado(env, 'llaves_cuidado', {
    ig: huellaIg, ms: huellaMs, cuando: Date.now(),
    msDesde: c.ms === huellaMs ? c.msDesde ?? Date.now() : Date.now(),
  });

  if (huellaIg && env.META_IG_APP_SECRET) {
    const g = (await leerEstado(env, 'ig_llave'))?.valor;
    const propio = g?.huella === huellaIg;
    if (!propio || Date.now() - g.renovado > 7 * DIA_MS) {
      const u = new URL('https://graph.instagram.com/refresh_access_token');
      u.searchParams.set('grant_type', 'ig_refresh_token');
      u.searchParams.set('access_token', await llaveDeInstagram(env));
      const r = await fetch(u);
      const d = await r.json().catch(() => ({}));
      if (r.ok && d.access_token) {
        const iv = crypto.getRandomValues(new Uint8Array(12));
        const cifrado = await crypto.subtle.encrypt({ name: 'AES-GCM', iv },
          await claveDeLlaves(env), new TextEncoder().encode(d.access_token));
        await guardarEstado(env, 'ig_llave', { huella: huellaIg, iv: aB64(iv), cifrado: aB64(cifrado),
          renovado: Date.now(), vence: Date.now() + (d.expires_in ?? 0) * 1000 });
        igEnMemoria = null;
        console.log('Token de Instagram renovado');
      } else {
        /* Uno recién generado no se puede renovar hasta las 24 horas: ese
           rechazo es normal y se reintenta mañana. Se avisa si está muerto. */
        console.error('No se renovó el token de Instagram:', d?.error?.message ?? r.status);
        const vivo = await fetch('https://graph.instagram.com/v23.0/me?fields=user_id',
          { headers: { authorization: `Bearer ${await llaveDeInstagram(env)}` } });
        if (vivo.status === 400 || vivo.status === 401) {
          await anotarAviso(env, 'El token de Instagram no sirve más: el bot no puede contestar Instagram. Hay que generar uno nuevo en la app de Meta y cargarlo como META_IG_TOKEN.');
        }
      }
    }
  }

  if (huellaMs) {
    const r = await fbPedir(env.META_MESSENGER_TOKEN, 'META_MESSENGER_TOKEN', '/me?fields=id');
    if (!r.ok && LLAVE_VENCIDA.includes(r.dato?.error?.code)) {
      await anotarAviso(env, 'El token de Messenger (META_MESSENGER_TOKEN) no sirve más: hay que generar uno nuevo en la app de Meta.');
    } else if (c.ms === huellaMs && Date.now() - (c.msDesde ?? Date.now()) > 80 * DIA_MS) {
      await anotarAviso(env, 'El token de Messenger está por cumplir 90 días: conviene generar uno nuevo en la app de Meta (META_MESSENGER_TOKEN).');
    }
  }
}

async function igLlamar(env, camino, opciones = {}) {
  if (!env.META_IG_TOKEN) throw new Error('Falta cargar META_IG_TOKEN');

  /* `camino` puede ser un pedazo ("/me/conversations") o una dirección
     entera: las de paginado vienen completas desde Meta y se siguen tal
     cual en vez de rearmarlas a mano. */
  const url = new URL(camino.startsWith('http') ? camino : IG_API + camino);
  const r = await fetch(url, {
    ...opciones,
    headers: {
      authorization: `Bearer ${await llaveDeInstagram(env)}`,
      ...(opciones.body ? { 'content-type': 'application/json' } : {}),
      ...opciones.headers,
    },
  });

  const dato = await r.json().catch(() => ({}));
  if (!r.ok) {
    /* El mensaje de Meta es más útil que un código: dice si se venció la
       ventana, si falta un permiso o si el token murió. */
    throw new Error(dato?.error?.message || `Instagram contestó ${r.status}`);
  }
  return dato;
}

/* ── Y LO MISMO, PERO EN FACEBOOK ────────────────────────────────

   La gemela de `igLlamar` para la página. Otra dirección
   (graph.facebook.com) y otra llave (`META_PAGE_TOKEN`, el token de la
   página), y existe por lo mismo: que quien llama no tenga que
   acordarse de qué puerta le toca a cada canal.

   SON DOS MUNDOS SEPARADOS Y CONVIENE NO MEZCLARLOS. Un id de
   comentario de Facebook pedido por graph.instagram.com no da "no
   existe": da un error de permisos, que manda a buscar del lado
   equivocado. Por eso cada canal tiene su función y la elección se hace
   una sola vez, arriba, mirando `chat.canal`.

   EL ERROR DE META VUELVE TAL CUAL, igual que en Instagram: es lo que
   dice si se venció la ventana, si falta un permiso o si el token
   murió, y es lo que tiene que leer el que está atendiendo. */
async function fbPedir(token, nombre, camino, opciones = {}) {
  if (!token) throw new Error(`Falta cargar ${nombre}`);
  const r = await fetch(camino.startsWith('http') ? camino : GRAPH + camino, {
    ...opciones,
    headers: {
      authorization: `Bearer ${token}`,
      ...(opciones.body ? { 'content-type': 'application/json' } : {}),
      ...opciones.headers,
    },
  });
  return { ok: r.ok, estado: r.status, dato: await r.json().catch(() => ({})) };
}

async function fbLlamar(env, camino, opciones = {}) {
  const r = await fbPedir(env.META_PAGE_TOKEN, 'META_PAGE_TOKEN', camino, opciones);
  if (!r.ok) throw new Error(r.dato?.error?.message || `Facebook contestó ${r.estado}`);
  return r.dato;
}

/* ── Y UNA LLAVE MÁS, QUE NO ESTABA A LA VISTA ───────────────────

   HAY DOS TOKENS DE FACEBOOK, NO UNO, Y ESTO COSTÓ UN RATO.

   `META_PAGE_TOKEN` es de un usuario del sistema ("manna-hub"). Sirve
   para mirar: listar a qué páginas llega, leer publicaciones. Pero hay
   cosas que la página NO acepta de él —suscribirla a los webhooks,
   mandar un mensaje, comentar— y ahí contesta:

     (#210) A page access token is required to request this resource.

   Lo que falta no es un permiso: es OTRA LLAVE. El token de la página
   se pide con el del usuario del sistema (`/{pagina}?fields=access_token`)
   y es el que vale para actuar COMO la página.

   SE GUARDA EN MEMORIA Y NUNCA EN LA BASE. Es un secreto como
   cualquier otro: en `estado` quedaría escrito en D1 y en los backups.
   Vive lo que vive esta instancia del Worker y se vuelve a pedir
   cuando haga falta, que es barato.

   Y SI LA GUARDADA DEJÓ DE SERVIR, SE PIDE DE NUEVO Y SE REINTENTA UNA
   VEZ. Un token revocado no puede costar un mensaje a un cliente. */
let llaveDeLaPagina = null;

async function pedirLlaveDeLaPagina(env) {
  const r = await fbLlamar(env, `/${LA_PAGINA(env)}?fields=access_token`);
  if (!r?.access_token) throw new Error('Facebook no dio el token de la página');
  llaveDeLaPagina = r.access_token;
  return llaveDeLaPagina;
}

const LLAVE_VENCIDA = [102, 190, 200, 210];

async function fbComoPagina(env, camino, opciones = {}) {
  let r = await fbPedir(llaveDeLaPagina ?? await pedirLlaveDeLaPagina(env),
    'el token de la página', camino, opciones);
  if (!r.ok && LLAVE_VENCIDA.includes(r.dato?.error?.code)) {
    llaveDeLaPagina = null;
    r = await fbPedir(await pedirLlaveDeLaPagina(env), 'el token de la página', camino, opciones);
  }
  if (!r.ok) throw new Error(r.dato?.error?.message || `Facebook contestó ${r.estado}`);
  return r.dato;
}

/* UN PRIVADO DE MESSENGER A UNA PERSONA, CON EL TOKEN QUE META ACEPTA.

   Con el token de la página que sale del usuario del sistema, Meta sólo
   deja escribirle a quien tiene un rol en la app mientras `pages_messaging`
   no esté aprobado. Con el token de la página generado por una persona
   administradora (app de Meta → Messenger → Configuración de la API →
   Generar token) deja pasar: así andan Nyna y Manna Motors (26/12/2026).

   Ese token va en el secreto `META_MESSENGER_TOKEN`. Si no está cargado, o
   Meta lo da por vencido, se manda como siempre, con `fbComoPagina`. */
async function fbPrivado(env, camino, opciones = {}) {
  if (env.META_MESSENGER_TOKEN) {
    const r = await fbPedir(env.META_MESSENGER_TOKEN, 'META_MESSENGER_TOKEN', camino, opciones);
    if (r.ok) return r.dato;
    if (!LLAVE_VENCIDA.includes(r.dato?.error?.code)) throw new Error(r.dato?.error?.message || `Facebook contestó ${r.estado}`);
    console.error('META_MESSENGER_TOKEN no sirvió:', r.dato?.error?.message);
  }
  return fbComoPagina(env, camino, opciones);
}

/* LA PÁGINA, SIEMPRE POR SU NÚMERO Y NUNCA COMO "/me".

   `META_PAGE_TOKEN` no es un token de la página: es de un usuario del
   sistema ("manna-hub"). Con un token así `/me` NO es la página, es el
   usuario del sistema, y todo lo que se le pida a `/me/...` apunta al
   lugar equivocado o no existe.

   Y NO SE NOTA COMO UN ERROR CLARO. Meta contesta "Object with ID 'me'
   does not exist, cannot be loaded due to missing permissions, or does
   not support this operation", que suena a token vencido o a permiso
   faltante y no es ninguna de las dos. Costó una tarde la primera vez.

   El número vive en `wrangler.jsonc` y no es secreto: es el de la
   página pública. */
const LA_PAGINA = (env) => env.META_PAGINA_ID || 'me';

/* DAR ME GUSTA A UN COMENTARIO.

   Meta lo habilitó el 22 de abril de 2026 y pide su propio permiso:
   `instagram_manage_engagement` en Instagram y `pages_manage_engagement`
   en Facebook. Si no está en el token, esto falla con un error de
   permisos y no con otra cosa.

   LAS DOS APIS NO SE PARECEN EN NADA PARA ESTO. Instagram pide un POST
   a /me/likes con el comentario en el cuerpo; Facebook, un POST a
   /{comentario}/likes y nada más. Mismo gesto, dos formas.

   ES SECUNDARIO Y FALLA SOLO. Un me gusta que no sale no es motivo para
   no contestarle a alguien, así que quien llama lo envuelve y sigue. */
async function megustaEnComentario(env, canal, comentarioId) {
  return canal === 'instagram'
    ? igLlamar(env, '/me/likes', { method: 'POST', body: JSON.stringify({ comment_id: comentarioId }) })
    : fbComoPagina(env, `/${comentarioId}/likes`, { method: 'POST' });
}

/* CONTESTAR ABAJO DE LA PUBLICACIÓN, a la vista de todos.

   No es la respuesta: la respuesta va al privado. Esto es el aviso de
   que fuimos al privado, que es lo que ya se hacía a mano —"Te
   escribimos por privado"— y sirve para dos cosas. El que comentó ve
   que le contestamos aunque todavía no haya abierto los mensajes, y el
   que pasa por el comentario ve que acá se contesta.

   EL TEXTO NO LO ESCRIBE EL MODELO, y es a propósito: abajo de la
   publicación lo lee cualquiera, así que lo único que puede decir es
   que le escribimos. Un precio o un dato suelto en público es
   justamente lo que no queremos, y la forma de que no pase es que no
   tenga manera de ponerlo.

   SE ELIGE UNA DE VARIAS porque repetir el mismo renglón cincuenta
   veces abajo de cincuenta publicaciones se lee como un robot, y de
   hecho lo es.

   `message` va en la dirección y no en el cuerpo porque así lo pide la
   API. Es texto nuestro y público: no hay nada de nadie ahí. */
const AVISOS = [
  'Hola! Te escribimos por privado así te pasamos toda la info.',
  'Hola, cómo estás? Te mandamos un privado con todos los datos.',
  'Hola! Te acabamos de escribir por privado, fijate en tus mensajes.',
  'Gracias por escribir! Te hablamos por privado y te contamos todo.',
  'Gracias por escribirnos, ya te hablamos por privado.',
  'Gracias por escribirnos! Ya te hablo por privado.',
];

/* A UN COMENTARIO LINDO SE LE AGRADECE (Maxi, 6/11): un elogio al auto o a
   la publicación se responde abajo aunque no pida nada, y sin privado. Como
   los avisos, no lo escribe el modelo. */
const GRACIAS = [
  'Gracias!',
  'Muchas gracias!',
  'Mil gracias!',
  'Gracias por escribirnos!',
  'Gracias por comentar!',
];

/* LOS TEXTOS FIJOS EN OTROS IDIOMAS (Maxi, 1/11: "si te hablan en otro
   idioma, contestá en ese idioma"). Lo que escribe el modelo ya sale en el
   idioma del cliente; esto es lo poco que no escribe él. */
const EN_OTRO_IDIOMA = {
  en: { gracias: ['Thank you!', 'Thanks a lot!', 'Thanks for writing!'], avisos: ['Hi! We just sent you a DM with all the info.', 'Thanks for writing! Check your messages, we wrote to you.'],
    link: "Here's the link so you can see more details and photos." },
  pt: { gracias: ['Obrigado!', 'Muito obrigado!', 'Obrigado por escrever!'], avisos: ['Oi! Te mandamos uma mensagem no privado com todas as informações.', 'Obrigado por escrever! Te respondemos no privado.'],
    link: 'Te mando o link para você ver mais informações e fotos.' },
  it: { gracias: ['Grazie!', 'Grazie mille!', 'Grazie per averci scritto!'], avisos: ['Ciao! Ti abbiamo scritto in privato con tutte le informazioni.', 'Grazie per averci scritto! Ti rispondiamo in privato.'],
    link: 'Ti mando il link per vedere più informazioni e foto.' },
  fr: { gracias: ['Merci !', 'Merci beaucoup !', 'Merci de nous avoir écrit !'], avisos: ['Bonjour ! Nous vous avons écrit en privé avec toutes les infos.', 'Merci de nous avoir écrit ! On vous répond en privé.'],
    link: 'Voici le lien pour voir plus d’informations et de photos.' },
  de: { gracias: ['Danke!', 'Vielen Dank!', 'Danke für deine Nachricht!'], avisos: ['Hallo! Wir haben dir privat mit allen Infos geschrieben.', 'Danke für deine Nachricht! Wir antworten dir privat.'],
    link: 'Hier ist der Link mit mehr Infos und Fotos.' },
};
const enIdioma = (idioma) => EN_OTRO_IDIOMA[String(idioma ?? 'es').slice(0, 2).toLowerCase()] ?? null;

/* EN INSTAGRAM SE LLAMA `replies`; EN FACEBOOK, `comments`. Es la misma
   idea —colgarle una respuesta al comentario— con dos nombres, y no hay
   forma de escribir una sola llamada para los dos. */
async function avisarEnElComentario(env, canal, comentarioId, lista = AVISOS) {
  const texto = typeof lista === 'string' ? lista : lista[Math.floor(Math.random() * lista.length)];
  const camino = canal === 'instagram'
    ? `/${comentarioId}/replies?message=${encodeURIComponent(texto)}`
    : `/${comentarioId}/comments?message=${encodeURIComponent(texto)}`;
  return canal === 'instagram'
    ? igLlamar(env, camino, { method: 'POST' })
    : fbComoPagina(env, camino, { method: 'POST' });
}

/* Deja asentado lo que mandamos, en la misma conversación.
   `autor` separa lo que escribió una persona de lo que escribió la IA:
   es el compromiso de que después se pueda ver quién respondió qué.
   `mediaId` marca la publicación por la que le escribimos (un privado por
   publicación); `tipo`, si no fue texto. */
async function guardarSaliente(env, conversacionId, texto, autor, mensajeId,
  { tipo = 'texto', mediaId = null } = {}) {
  await env.DB.prepare(
    `INSERT OR IGNORE INTO mensajes
       (conversacion_id, externo_id, direccion, autor, tipo, texto, media_id)
     VALUES (?, ?, 'saliente', ?, ?, ?, ?)`
  ).bind(conversacionId, mensajeId ?? null, autor, tipo, texto, mediaId ?? null).run();

  await env.DB.prepare(
    `UPDATE conversaciones SET ultimo = datetime('now') WHERE id = ?`
  ).bind(conversacionId).run();
}

/* ── TRAER LO QUE HAY EN INSTAGRAM ───────────────────────────────

   MIENTRAS LA APP NO ESTÉ PUBLICADA, META NO AVISA. El webhook está
   programado y probado, pero Instagram no manda nada hasta que la app
   pase la revisión. Así que mientras tanto se pregunta.

   ESTO NO ES EL MODO DEFINITIVO y no debería quedar corriendo solo:
   preguntar cada tanto llega tarde, y para un bot que atiende, llegar
   tarde se nota. Es para probar hoy y para poder grabar el video que
   pide la revisión. Cuando el webhook se encienda, esto sobra. */
async function traerDeInstagram(env, { limite = 25 } = {}) {
  /* QUIÉNES SOMOS, POR NOMBRE DE USUARIO Y NO POR ID.
     Instagram tiene DOS identificadores para la misma cuenta: el que
     devuelve /me (39325821240366178) y el de la cuenta de empresa
     (17841427397601747), y los mensajes vienen con el segundo. Comparar
     contra el de /me daba siempre "no es mío", así que nuestras propias
     respuestas se guardaban como si las hubiera escrito el cliente.
     El usuario es uno solo y no se presta a confusión. */
  const miUsuario = (await igLlamar(env, '/me?fields=username'))?.username;
  if (!miUsuario) throw new Error('Instagram no devolvió el usuario de la cuenta');

  /* HAY QUE SEGUIR EL PAGINADO, Y ESTO COSTÓ UN RATO.
     La primera página vuelve con `data: []` pero CON cursor `next`. No
     quiere decir que no haya conversaciones: Meta filtra después de
     armar la página, así que las primeras pueden salir vacías y lo que
     buscás está más atrás. Quedarse en la primera y contestar "no hay
     nada" era el error.

     Con tope, igual: sin un límite, una cuenta con mucho historial deja
     al Worker dando vueltas hasta que lo cortan. */
  const paginas = [];
  let siguiente = `/me/conversations?fields=id,updated_time&limit=${limite}`;
  for (let i = 0; i < 2 && siguiente; i++) {
    const pagina = await igLlamar(env, siguiente);
    paginas.push(...(pagina?.data ?? []));
    siguiente = pagina?.paging?.next ?? null;
  }

  /* CON TOPE, Y ACÁ ESTABA EL ERROR DE "DEMASIADAS SOLICITUDES".
     Abajo se hace una llamada POR CONVERSACIÓN para traer sus mensajes.
     Con 44 conversaciones eso son 44 llamadas, y Cloudflare corta mucho
     antes. Se toman las más recientes y listo: los privados nuevos
     entran por el webhook igual, así que esto es sólo para el arranque
     y no tiene que traerlo todo de una. */
  paginas.splice(12);

  /* CUÁNTAS VIO Y CUÁNTAS GUARDÓ, POR SEPARADO.
     "No entró nada" tiene dos causas muy distintas: que Instagram no
     devuelva ninguna conversación, o que las devuelva y ya las
     tengamos. Un solo número no las distingue, y entonces hay que
     adivinar. */
  const vistas = paginas.length;
  let leidos = 0;
  let guardados = 0;

  for (const c of paginas) {
    const detalle = await igLlamar(env,
      `/${c.id}?fields=messages.limit(25){id,created_time,from{id,username},to{id,username},message,attachments}`);

    for (const m of detalle?.messages?.data ?? []) {
      leidos++;
      const mio = m.from?.username === miUsuario;
      const otro = mio ? (m.to?.data?.[0]) : m.from;
      /* Si el que no somos nosotros tampoco trae usuario, no hay con qué
         identificar la conversación y se saltea en vez de inventar. */
      if (!otro?.id) continue;

      const fila = await env.DB.prepare(
        `INSERT INTO conversaciones (canal, externo_id, nombre) VALUES ('instagram', ?, ?)
         ON CONFLICT (canal, externo_id) DO UPDATE SET
              ultimo = datetime('now'),
              nombre = COALESCE(excluded.nombre, conversaciones.nombre)
           RETURNING id`
      ).bind(otro.id, otro.username ?? null).first();
      if (!fila?.id) continue;

      /* LA FECHA SÓLO SI VINO.
         `creado` es NOT NULL con un valor por defecto, y pasarle NULL a
         mano NO usa ese valor por defecto: rompe la consulta entera. Así
         que cuando Instagram no manda la fecha, la columna no se nombra
         y la pone la base. */
      const cuando = (m.created_time || '').replace('T', ' ').slice(0, 19);
      /* UNA FOTO SIN TEXTO VIENE COMO MENSAJE VACÍO, con el adjunto
         aparte. Guardada como texto vacío desaparecía, y el bot volvía a
         pedir las fotos que el cliente ya había mandado. */
      const adjunto = m.attachments?.data?.[0];
      const tipo = m.message ? 'texto'
        : adjunto?.image_data ? 'imagen'
        : adjunto?.video_data ? 'video'
        : adjunto ? 'otro' : 'texto';
      const campos = ['conversacion_id', 'externo_id', 'direccion', 'autor', 'tipo', 'texto'];
      const valores = [
        fila.id, m.id,
        mio ? 'saliente' : 'entrante',
        mio ? 'persona' : null,
        tipo,
        m.message || null,
      ];
      if (cuando) { campos.push('creado'); valores.push(cuando); }

      const r = await env.DB.prepare(
        `INSERT OR IGNORE INTO mensajes (${campos.join(', ')})
         VALUES (${campos.map(() => '?').join(', ')})`
      ).bind(...valores).run();

      guardados += r.meta?.changes ?? 0;
    }
  }

  return { vistas, leidos, guardados };
}

/* LA CHARLA DE ANTES, ANTES DE CONTESTAR (Maxi, 31/10: un cliente había
   dicho en septiembre que tenía un A250 2014, y el bot le contestó como
   a un desconocido). El webhook sólo trae lo nuevo: si de esta persona
   no hay nada guardado de antes de hoy, se le piden a Instagram sus
   últimos mensajes. Una sola vez por charla. */
/* LO QUE ESCRIBIÓ UNA PERSONA DESDE LA APP DE INSTAGRAM O FACEBOOK (Maxi, 6/11).
   Los ecos del webhook se descartan, así que el bot no se entera. Se mira la
   charla en Meta: lo nuestro que no tenemos guardado, ni por id ni por
   texto, lo escribió alguien del equipo. */
async function charlaEnMeta(env, chat) {
  const cola = `conversations?platform=${chat.canal}&user_id=${encodeURIComponent(chat.externo_id)}`
    + `&fields=messages.limit(15){id,created_time,from{id},message}`;
  /* En Instagram `/me` sí es la cuenta: ese token es de la cuenta. En
     Facebook va el número de la página (ver `LA_PAGINA`). */
  return chat.canal === 'instagram'
    ? igLlamar(env, `/me/${cola}`)
    : fbComoPagina(env, `/${LA_PAGINA(env)}/${cola}`);
}

async function mensajesDelEquipoEnMeta(env, chat) {
  if (chat?.canal !== 'instagram' && chat?.canal !== 'messenger') return [];
  const r = await charlaEnMeta(env, chat);
  const nuestros = (r?.data?.[0]?.messages?.data ?? [])
    .filter((m) => m.from?.id !== chat.externo_id && m.message);
  if (!nuestros.length) return [];
  const { results } = await env.DB.prepare(
    `SELECT externo_id, texto FROM mensajes WHERE conversacion_id = ? AND direccion = 'saliente'`
  ).bind(chat.id).all();
  const parejo = (t) => String(t ?? '').replace(/\s+/g, ' ').trim().toLowerCase();
  const ids = new Set((results ?? []).map((m) => m.externo_id).filter(Boolean));
  const textos = new Set((results ?? []).map((m) => parejo(m.texto)));
  return nuestros.filter((m) => !ids.has(m.id) && !textos.has(parejo(m.message)));
}

/* Lo deja asentado como escrito por una persona y le pasa el chat al equipo.
   Si Instagram no contesta, sigue como estaba: no frena la respuesta. */
async function anotarAlEquipoDeMeta(env, chat) {
  const hallados = await mensajesDelEquipoEnMeta(env, chat);
  if (!hallados.length) return false;
  /* Lo viejo se guarda igual, pero sólo lo de la última semana le saca
     el chat al bot (Maxi, 11/11). */
  const recientes = hallados.filter((m) =>
    String(m.created_time ?? '').replace('T', ' ').slice(0, 19) > haceUnaSemana());
  for (const m of hallados) {
    await env.DB.prepare(
      `INSERT OR IGNORE INTO mensajes (conversacion_id, externo_id, direccion, autor, tipo, texto, creado)
       VALUES (?, ?, 'saliente', 'persona', 'texto', ?, ?)`
    ).bind(chat.id, m.id, m.message, String(m.created_time ?? '').replace('T', ' ').slice(0, 19) || aSqlite(new Date().toISOString())).run();
  }
  if (!recientes.length) return false;
  await env.DB.prepare(
    `UPDATE conversaciones SET humano = 1,
            nota = COALESCE(nota, 'Lo tomó alguien del equipo desde la app') WHERE id = ?`
  ).bind(chat.id).run();
  return true;
}

async function historialDeInstagram(env, chat) {
  if (chat?.canal !== 'instagram') return;
  const viejo = await env.DB.prepare(
    `SELECT 1 FROM mensajes WHERE conversacion_id = ? AND creado < datetime('now','-2 hours') LIMIT 1`
  ).bind(chat.id).first();
  if (viejo) return;
  const ya = (await leerEstado(env, 'historial_ig'))?.valor ?? [];
  if (ya.includes(chat.id)) return;
  await guardarEstado(env, 'historial_ig', [...ya, chat.id].slice(-500));

  const r = await igLlamar(env, `/me/conversations?platform=instagram&user_id=${encodeURIComponent(chat.externo_id)}`
    + `&fields=messages.limit(25){id,created_time,from{id},message,attachments}`);
  for (const m of r?.data?.[0]?.messages?.data ?? []) {
    const suyo = m.from?.id === chat.externo_id;
    const adjunto = m.attachments?.data?.[0];
    const tipo = m.message ? 'texto' : adjunto?.image_data ? 'imagen' : adjunto?.video_data ? 'video' : adjunto ? 'otro' : 'texto';
    const campos = ['conversacion_id', 'externo_id', 'direccion', 'autor', 'tipo', 'texto'];
    const valores = [chat.id, m.id, suyo ? 'entrante' : 'saliente', suyo ? null : 'persona', tipo, m.message || null];
    const cuando = (m.created_time || '').replace('T', ' ').slice(0, 19);
    if (cuando) { campos.push('creado'); valores.push(cuando); }
    await env.DB.prepare(
      `INSERT OR IGNORE INTO mensajes (${campos.join(', ')}) VALUES (${campos.map(() => '?').join(', ')})`
    ).bind(...valores).run();
  }
}

/* ── TRAER EL PASADO ─────────────────────────────────────────────

   EL WEBHOOK SÓLO TRAE EL PRESENTE. Avisa de lo que pasa de ahora en
   adelante, y todo lo que ya estaba —meses de comentarios— queda
   invisible. Eso no es un detalle: la mayor parte de lo que la gente
   preguntó ya pasó.

   Así que se recorren las publicaciones y se bajan sus comentarios.
   Esto es para ponerse al día una vez; lo nuevo sigue entrando solo
   por el webhook y no hace falta repetirlo.

   CADA COMENTARIO ES UNA CONVERSACIÓN DE SU AUTOR, no de la
   publicación. Si la misma persona comentó en tres reels, es una sola
   conversación con tres mensajes: lo que se atiende es a la persona.
   Y cada mensaje se queda con el `media_id` de donde salió, que es lo
   que después le dice a la IA de qué auto están hablando. */
async function traerComentariosDeInstagram(env, { desde = 0, porTanda = 5 } = {}) {
  const miUsuario = (await igLlamar(env, '/me?fields=username'))?.username;

  /* DE A TANDAS, Y ESTO NO ES UN CAPRICHO.
     Cloudflare le pone un tope a cuántas llamadas externas puede hacer
     un Worker en un solo pedido. Una llamada por publicación lo pasaba,
     el trabajo se cortaba a la mitad —y peor: se cortaba ANTES del paso
     que acomoda las fechas, así que el historial entraba fechado como
     si fuera de hoy.

     Ahora cada pedido toma unas pocas publicaciones y dice por dónde
     quedó. El panel lo vuelve a llamar hasta terminar. */
  const media = await igLlamar(env, `/me/media?fields=id&limit=100`);
  const todas = media?.data ?? [];
  const tanda = todas.slice(desde, desde + porTanda);

  let vistos = 0;
  let guardados = 0;

  for (const p of tanda) {
    const com = await igLlamar(env,
      `/${p.id}/comments?fields=id,text,timestamp,username,from&limit=50`
    ).catch(() => null);

    for (const c of com?.data ?? []) {
      vistos++;
      const quien = c.from?.id || c.username;
      if (!quien) continue;

      /* Los comentarios propios se guardan como salientes: son
         respuestas nuestras, no consultas. */
      const propio = (c.from?.username || c.username) === miUsuario;

      const fila = await env.DB.prepare(
        `INSERT INTO conversaciones (canal, externo_id, nombre) VALUES ('instagram', ?, ?)
         ON CONFLICT (canal, externo_id) DO UPDATE SET
              nombre = COALESCE(excluded.nombre, conversaciones.nombre)
           RETURNING id`
      ).bind(String(quien), c.from?.username || c.username || null).first();
      if (!fila?.id) continue;

      const cuando = (c.timestamp || '').replace('T', ' ').slice(0, 19);
      const campos = ['conversacion_id', 'externo_id', 'direccion', 'tipo',
                      'texto', 'clase', 'media_id'];
      const valores = [
        fila.id, c.id, propio ? 'saliente' : 'entrante', 'texto',
        c.text ?? null, 'comentario', p.id,
      ];
      if (propio) { campos.push('autor'); valores.push('persona'); }
      if (cuando) { campos.push('creado'); valores.push(cuando); }

      const r = await env.DB.prepare(
        `INSERT OR IGNORE INTO mensajes (${campos.join(', ')})
         VALUES (${campos.map(() => '?').join(', ')})`
      ).bind(...valores).run();

      guardados += r.meta?.changes ?? 0;
    }
  }

  const siguiente = desde + porTanda;
  return {
    vistos, guardados,
    publicaciones: todas.length,
    hechas: Math.min(siguiente, todas.length),
    siguiente: siguiente < todas.length ? siguiente : null,
  };
}

/* ── Y LO MISMO EN FACEBOOK ──────────────────────────────────────

   La gemela de `traerComentariosDeInstagram`, y está acá por el mismo
   motivo: el webhook avisa de lo que pasa de ahora en adelante, y abajo
   de las publicaciones viejas quedaron meses de gente preguntando que
   nunca va a entrar sola.

   DOS DIFERENCIAS CON INSTAGRAM, las dos de la API y ninguna de fondo:

   - `filter=stream` trae también las respuestas adentro de un
     comentario, no sólo los de arriba de todo. En Facebook se pregunta
     mucho ahí abajo ("y los km?" colgado de otro comentario), y sin
     esto esas consultas no existían para nosotros.
   - Lo nuestro se reconoce por el id de la página y no por el usuario:
     un comentario de la página viene con `from.id` igual al id de la
     página, y ese es el único dato confiable para separar lo que
     preguntaron de lo que contestamos.

   De a tandas, igual que en Instagram y por lo mismo: Cloudflare le
   pone un tope a las llamadas externas de un solo pedido. */
async function traerComentariosDeFacebook(env, { desde = 0, porTanda = 5 } = {}) {
  const miPagina = LA_PAGINA(env);

  /* LAS PUBLICACIONES DE ANUNCIO TAMBIÉN, Y NO ES UN DETALLE. Lo que se
     publica para pautar no aparece en el muro de la página, así que
     `/{pagina}/posts` no lo trae — y abajo de esos posteos es donde más
     pregunta la gente, porque son los que ven los que todavía no nos
     conocen. El comentario de la Ranger del 8/11 estaba ahí.

     Si `ads_posts` falla (es otro permiso), se sigue con las del muro:
     traer la mitad es mejor que no traer nada. */
  const delMuro = await fbComoPagina(env, `/${miPagina}/posts?fields=id&limit=100`);
  const deAnuncios = await fbComoPagina(env, `/${miPagina}/ads_posts?fields=id&limit=100`)
    .catch((e) => { console.error('No se pudieron leer las publicaciones de anuncio:', e?.message ?? e); return null; });

  const vistas = new Set();
  const todas = [...(delMuro?.data ?? []), ...(deAnuncios?.data ?? [])]
    .filter((p) => p?.id && !vistas.has(p.id) && vistas.add(p.id));
  const tanda = todas.slice(desde, desde + porTanda);

  let vistos = 0;
  let guardados = 0;

  for (const p of tanda) {
    const com = await fbComoPagina(env,
      `/${p.id}/comments?fields=id,message,created_time,from&filter=stream&limit=50`
    ).catch(() => null);

    for (const c of com?.data ?? []) {
      vistos++;
      const quien = c.from?.id;
      if (!quien) continue;

      const propio = String(quien) === String(miPagina);

      const fila = await env.DB.prepare(
        `INSERT INTO conversaciones (canal, externo_id, nombre) VALUES ('messenger', ?, ?)
         ON CONFLICT (canal, externo_id) DO UPDATE SET
              nombre = COALESCE(excluded.nombre, conversaciones.nombre)
           RETURNING id`
      ).bind(String(quien), c.from?.name ?? null).first();
      if (!fila?.id) continue;

      const cuando = (c.created_time || '').replace('T', ' ').slice(0, 19);
      const campos = ['conversacion_id', 'externo_id', 'direccion', 'tipo',
                      'texto', 'clase', 'media_id'];
      const valores = [
        fila.id, c.id, propio ? 'saliente' : 'entrante', 'texto',
        c.message ?? null, 'comentario', p.id,
      ];
      if (propio) { campos.push('autor'); valores.push('persona'); }
      if (cuando) { campos.push('creado'); valores.push(cuando); }

      const r = await env.DB.prepare(
        `INSERT OR IGNORE INTO mensajes (${campos.join(', ')})
         VALUES (${campos.map(() => '?').join(', ')})`
      ).bind(...valores).run();

      guardados += r.meta?.changes ?? 0;
    }
  }

  const siguiente = desde + porTanda;
  return {
    vistos, guardados,
    publicaciones: todas.length,
    hechas: Math.min(siguiente, todas.length),
    siguiente: siguiente < todas.length ? siguiente : null,
  };
}

/* ── INSTAGRAM: LOS NÚMEROS ──────────────────────────────────────
   ══════════════════════════════════════════════════════════════════

   NO SE DA POR SENTADO QUÉ MÉTRICAS EXISTEN. Los nombres cambiaron
   entre versiones de la API —`impressions` desapareció, `plays` pasó a
   `views`— y además dependen del tipo de publicación: un reel tiene
   `shares` y `views`, una foto no. Pedir una lista fija hace que la
   llamada entera falle por una métrica que no aplica, y se pierden
   todas las demás.

   Por eso se pide de a grupos y lo que no entra se descarta solo. Se
   guarda lo que vino, y el panel dibuja lo que haya en vez de esperar
   un juego fijo de números. */

/* Pide un grupo de métricas; si Instagram lo rechaza, prueba de a una y
   se queda con las que pasan. Un nombre inválido no tiene que llevarse
   puestas a las válidas. */
async function igMetricas(env, camino, metricas, extra = '') {
  const pedir = async (lista) =>
    igLlamar(env, `${camino}?metric=${lista.join(',')}${extra}`);

  try {
    const r = await pedir(metricas);
    return r?.data ?? [];
  } catch {
    const salieron = [];
    for (const m of metricas) {
      try {
        const r = await pedir([m]);
        salieron.push(...(r?.data ?? []));
      } catch { /* esa métrica no aplica acá */ }
    }
    return salieron;
  }
}

/* Aplana lo que devuelve Instagram —que viene como lista de objetos con
   `values` o `total_value`— a un objeto plano {metrica: numero}, que es
   lo que el panel necesita para dibujar. */
function aplanarMetricas(lista) {
  const salida = {};
  for (const m of lista ?? []) {
    if (!m?.name) continue;
    if (typeof m?.total_value?.value === 'number') {
      salida[m.name] = m.total_value.value;
    } else if (Array.isArray(m.values) && m.values.length) {
      /* El último tramo es el más reciente. */
      salida[m.name] = m.values[m.values.length - 1]?.value ?? null;
    }
  }
  return salida;
}

/* Lo último que sabemos, para mostrarlo mientras se busca lo nuevo. */
async function leerEstado(env, clave) {
  const f = await env.DB.prepare('SELECT valor, cuando FROM estado WHERE clave = ?')
    .bind(clave).first();
  if (!f) return null;
  try { return { valor: JSON.parse(f.valor), cuando: f.cuando }; }
  catch { return null; }
}

async function guardarEstado(env, clave, valor) {
  await env.DB.prepare(
    `INSERT INTO estado (clave, valor, cuando) VALUES (?, ?, datetime('now'))
     ON CONFLICT (clave) DO UPDATE SET valor = excluded.valor, cuando = excluded.cuando`
  ).bind(clave, JSON.stringify(valor)).run();
}

/* Las manos de `programadas.js`: lo que sale solo en Instagram. */
const ayudasProgramadas = (env) => ({
  sitio: SITIO,
  ig: (camino, opciones) => igLlamar(env, camino, opciones),
  leer: async () => (await leerEstado(env, 'programadas'))?.valor ?? [],
  guardar: (lista) => guardarEstado(env, 'programadas', [
    ...lista.filter((p) => p.estado !== 'espera').slice(-60),
    ...lista.filter((p) => p.estado === 'espera'),
  ]),
  avisar: (texto) => anotarAviso(env, texto),
  borrar: (clave) => env.FOTOS.delete(clave),
  dormir: (ms) => new Promise((listo) => setTimeout(listo, ms)),
});

/* RESERVA DESDE EL PANEL. Se anota o se saca de `estado.reservados`.
   Si estaba reservado y vuelve a publicado, es que se cayó la reserva:
   igual que cuando se lo dicen al bot, va el aviso con los que
   preguntaron mientras tanto. Si se vende, sale sin aviso. */
async function marcarReserva(env, id, reservar, estado) {
  const reservados = (await leerEstado(env, 'reservados'))?.valor ?? [];
  const estaba = reservados.includes(id);
  if (reservar && !estaba) await guardarEstado(env, 'reservados', [...reservados, id]);
  if (reservar || !estaba) return;
  await guardarEstado(env, 'reservados', reservados.filter((n) => n !== id));
  if (estado !== 'publicado') return;
  const esperan = (await leerEstado(env, 'esperan_reserva'))?.valor ?? {};
  const auto = await env.DB.prepare('SELECT marca, modelo FROM autos WHERE id = ?').bind(id).first();
  const lineas = [];
  for (const chatId of esperan[id] ?? []) {
    const c = await env.DB.prepare('SELECT id, canal, externo_id, nombre FROM conversaciones WHERE id = ?')
      .bind(chatId).first();
    if (c) lineas.push(lineaDe(c, 'Importante', `Preguntó por el ${auto?.modelo ?? 'auto'} mientras estaba reservado. Avisale que se liberó.`));
  }
  delete esperan[id];
  await guardarEstado(env, 'esperan_reserva', esperan);
  await anotarAviso(env, `Se cayó la reserva del ${auto ? `${auto.marca} ${auto.modelo}` : 'auto'}` +
    (lineas.length ? `. Avisales a los que preguntaron:\n${lineas.join('\n')}` : '. Nadie preguntó mientras estuvo reservado.'));
}

/* ACTUALIZAR DE A TANDAS, Y GUARDANDO EN CADA UNA.
   Son treinta y pico de consultas —una por publicación— y Cloudflare
   corta antes. Cada pedido hace un pedazo y lo guarda; si se corta, lo
   guardado sirve igual y la próxima sigue donde iba.

   La primera tanda trae lo barato y lo más mirado —seguidores,
   alcance, público— para que la pantalla tenga algo bueno enseguida,
   y las publicaciones van después. */
async function actualizarNumeros(env, { desde = 0, porTanda = 6 } = {}) {
  const guardado = (await leerEstado(env, 'instagram_numeros'))?.valor ?? {};

  if (desde === 0) {
    const perfil = await igLlamar(env,
      '/me?fields=id,username,name,followers_count,follows_count,media_count,profile_picture_url');

    const cuenta = aplanarMetricas(await igMetricas(env, '/me/insights',
      ['reach', 'profile_views', 'accounts_engaged', 'total_interactions'],
      '&period=day'));

    const publico = {};
    for (const corte of ['age', 'gender', 'country']) {
      const r = await igMetricas(env, '/me/insights', ['follower_demographics'],
        `&period=lifetime&metric_type=total_value&breakdown=${corte}`);
      const dims = r?.[0]?.total_value?.breakdowns?.[0]?.results ?? [];
      if (dims.length) {
        publico[corte] = dims
          .map((d) => ({ valor: d.dimension_values?.[0], cuantos: d.value }))
          .sort((a, b) => b.cuantos - a.cuantos);
      }
    }

    const media = await igLlamar(env,
      '/me/media?fields=id,caption,media_type,media_product_type,permalink,' +
      'thumbnail_url,media_url,timestamp,like_count,comments_count&limit=24');

    /* Las publicaciones entran sin sus métricas: las trae la tanda
       siguiente. Así la pantalla ya muestra cuáles son y cuándo, y los
       números van apareciendo. */
    const publicaciones = (media?.data ?? []).map((p) => ({
      id: p.id,
      texto: p.caption ?? null,
      tipo: p.media_product_type || p.media_type || null,
      enlace: p.permalink ?? null,
      imagen: p.thumbnail_url || p.media_url || null,
      cuando: p.timestamp ?? null,
      likes: p.like_count ?? null,
      comentarios: p.comments_count ?? null,
    }));

    const nuevo = { perfil, cuenta, publico, publicaciones };
    await guardarEstado(env, 'instagram_numeros', nuevo);
    /* `siguiente: 1` Y NO 0. Las tandas de métricas arrancan en 1 —el 0
       es esta primera, la de los datos de cuenta— y devolver 0 hacía
       que el panel volviera a pedir ESTA tanda para siempre: nunca
       llegaba a las métricas de cada publicación, y la tabla quedaba
       con los títulos y sin un solo número. Un cero donde iba un uno. */
    return {
      ...nuevo,
      total: publicaciones.length,
      hechas: 0,
      siguiente: publicaciones.length ? 1 : null,
    };
  }

  /* Y acá las métricas de cada publicación, de a poco. */
  const publicaciones = guardado.publicaciones ?? [];
  const tanda = publicaciones.slice(desde - 1, desde - 1 + porTanda);

  for (const p of tanda) {
    const n = aplanarMetricas(await igMetricas(env, `/${p.id}/insights`,
      ['reach', 'views', 'shares', 'saved', 'total_interactions']));
    p.alcance = n.reach ?? null;
    p.reproducciones = n.views ?? null;
    p.envios = n.shares ?? null;
    p.guardados = n.saved ?? null;
    p.interacciones = n.total_interactions ?? null;
  }

  await guardarEstado(env, 'instagram_numeros', guardado);

  const hechas = Math.min(desde - 1 + porTanda, publicaciones.length);
  return {
    ...guardado,
    total: publicaciones.length,
    hechas,
    siguiente: hechas < publicaciones.length ? hechas + 1 : null,
  };
}

async function instagramNumeros(env, { cuantas = 24 } = {}) {
  const perfil = await igLlamar(env,
    '/me?fields=id,username,name,followers_count,follows_count,media_count,profile_picture_url');

  /* De la cuenta. `day` y no `lifetime`: lo que importa es si se está
     moviendo, no el acumulado histórico. */
  const cuenta = aplanarMetricas(await igMetricas(env, '/me/insights',
    ['reach', 'profile_views', 'accounts_engaged', 'total_interactions'],
    '&period=day'));

  /* El público. Es lo que Tomás venía mirando a mano en la app, y es lo
     que dice si un reel le llegó a quien tenía que llegarle. */
  const publico = {};
  for (const corte of ['age', 'gender', 'country']) {
    const r = await igMetricas(env, '/me/insights', ['follower_demographics'],
      `&period=lifetime&metric_type=total_value&breakdown=${corte}`);
    const dims = r?.[0]?.total_value?.breakdowns?.[0]?.results ?? [];
    if (dims.length) {
      publico[corte] = dims
        .map((d) => ({ valor: d.dimension_values?.[0], cuantos: d.value }))
        .sort((a, b) => b.cuantos - a.cuantos);
    }
  }

  /* Y las publicaciones, una por una. Las métricas por publicación son
     las que sirven para medir el método del feed: los ENVÍOS sobre todo,
     que es el número que mueve a quién le llega. */
  const media = await igLlamar(env,
    `/me/media?fields=id,caption,media_type,media_product_type,permalink,` +
    `thumbnail_url,media_url,timestamp,like_count,comments_count&limit=${cuantas}`);

  const publicaciones = [];
  for (const p of media?.data ?? []) {
    const n = aplanarMetricas(await igMetricas(env, `/${p.id}/insights`,
      ['reach', 'views', 'shares', 'saved', 'total_interactions', 'likes', 'comments']));
    publicaciones.push({
      id: p.id,
      texto: p.caption ?? null,
      tipo: p.media_product_type || p.media_type || null,
      enlace: p.permalink ?? null,
      imagen: p.thumbnail_url || p.media_url || null,
      cuando: p.timestamp ?? null,
      /* like_count y comments_count vienen del objeto y son más
         confiables que las métricas homónimas, que no todas las
         publicaciones tienen. */
      likes: p.like_count ?? n.likes ?? null,
      comentarios: p.comments_count ?? n.comments ?? null,
      alcance: n.reach ?? null,
      reproducciones: n.views ?? null,
      envios: n.shares ?? null,
      guardados: n.saved ?? null,
      interacciones: n.total_interactions ?? null,
    });
  }

  return { perfil, cuenta, publico, publicaciones };
}

/* ══════════════════════════════════════════════════════════════════
   EL BOT
   ══════════════════════════════════════════════════════════════════

   QUÉ DICE Y CÓMO LO DICE ESTÁ EN src/instrucciones.js. Acá está lo que
   lo rodea: qué historial ve, qué stock, de qué publicación o anuncio
   viene, y qué se hace con lo que contesta.

   HAIKU Y NO OPUS. Lo eligió Tomás y para esto cierra: son dos
   renglones de atención al cliente con las reglas servidas, no un
   problema difícil. Sale unas cuarenta veces más barato. */
const MODELO = 'claude-haiku-5-5';

/* LO QUE LE LLEGA AL CLIENTE VA CON SONNET (Maxi, 5/11). El resto (describir
   fotos, clasificar, los resúmenes, hablar con Maxi) sigue con Haiku. */
const MODELO_CHARLA = 'claude-sonnet-5-5';

/* CONTESTA EN UNA FORMA FIJA Y NO EN TEXTO SUELTO.
   Además del mensaje, el bot dice qué ficha de auto mandar, si lo tiene
   que seguir una persona y —en un comentario— si conviene escribirle y
   ponerle me gusta. Cada cosa en su campo: el código no interpreta nada.

   `partes`: cada una sale como un mensaje aparte, con pausas.
   `responder` y `megusta` sólo pesan en un comentario: a un privado se
   le contesta siempre. */
const FORMA_DE_RESPUESTA = {
  type: 'object',
  properties: {
    partes: { type: 'array', items: { type: 'string' } },
    ficha_de: { anyOf: [{ type: 'integer' }, { type: 'null' }] },
    pasar_a_persona: { anyOf: [{ type: 'string' }, { type: 'null' }] },
    responder: { type: 'boolean' },
    megusta: { type: 'boolean' },
    ubicacion: { type: 'boolean' },
    ir_a_whatsapp: { type: 'boolean' },
    para_tasar: { anyOf: [{ type: 'string', enum: ['permuta', 'consignacion'] }, { type: 'null' }] },
    resumen_para_tasar: { anyOf: [{ type: 'string' }, { type: 'null' }] },
    intencion_compra: { anyOf: [{ type: 'string' }, { type: 'null' }] },
    listo_para_cotizar: { type: 'boolean' },
    consulta_a_maxi: { anyOf: [{ type: 'string' }, { type: 'null' }] },
    no_supo: { type: 'string' },
    visita: { anyOf: [{ type: 'string' }, { type: 'null' }] },
    visita_auto: { anyOf: [{ type: 'string' }, { type: 'null' }] },
    visita_nombre: { anyOf: [{ type: 'string' }, { type: 'null' }] },
    visita_condiciones: { anyOf: [{ type: 'string' }, { type: 'null' }] },
    visita_claves: { type: 'array', items: { type: 'string' } },
    interesado_reservado: { anyOf: [{ type: 'integer' }, { type: 'null' }] },
    idioma: { type: 'string' },
    visita_a_confirmar: { type: 'boolean' },
    busca: { anyOf: [{ type: 'string' }, { type: 'null' }] },
    respuesta_publica: { anyOf: [{ type: 'string' }, { type: 'null' }] },
  },
  required: ['partes', 'ficha_de', 'pasar_a_persona', 'responder', 'megusta', 'ubicacion',
    'ir_a_whatsapp', 'para_tasar', 'resumen_para_tasar', 'intencion_compra', 'listo_para_cotizar', 'consulta_a_maxi', 'no_supo', 'visita', 'visita_auto', 'visita_nombre', 'visita_condiciones', 'visita_claves', 'interesado_reservado', 'idioma', 'visita_a_confirmar', 'busca', 'respuesta_publica'],
  additionalProperties: false,
};

const FORMA_EN_TEXTO = `

TU RESPUESTA FINAL ES SÓLO UN OBJETO JSON, sin nada antes ni después
{"partes": ["primer mensaje", "segundo mensaje"], "ficha_de": número del auto o null, "pasar_a_persona": "motivo" o null, "responder": true, "megusta": false, "ubicacion": false, "ir_a_whatsapp": false, "para_tasar": null, "resumen_para_tasar": null, "intencion_compra": null, "listo_para_cotizar": false, "consulta_a_maxi": null, "no_supo": "", "visita": null, "visita_auto": null, "visita_condiciones": null, "visita_claves": [], "interesado_reservado": null, "idioma": "es", "visita_a_confirmar": false, "busca": null, "respuesta_publica": null}
Escribí "partes" siempre, aunque "responder" sea false: así se puede revisar
qué hubieras dicho.`;

/* TOLERANTE AL LEER, ESTRICTO AL DECIDIR.
   La respuesta es el texto que viene después de la última búsqueda, y del
   objeto JSON se toma de la primera llave a la última. Si no se entiende
   nada, vuelve sin partes y arriba se repregunta. */
function loQueDijo(respuesta) {
  const bloques = respuesta.content ?? [];
  const ultimaBusqueda = bloques.map((b) => b.type).lastIndexOf('web_search_tool_result');
  const final = bloques.slice(ultimaBusqueda + 1)
    .filter((b) => b.type === 'text').map((b) => b.text).join('');
  let dato = null;
  try { dato = JSON.parse(final.slice(final.indexOf('{'), final.lastIndexOf('}') + 1)); } catch { /* sin partes */ }
  const partes = (Array.isArray(dato?.partes) ? dato.partes : [])
    .map((t) => String(t ?? '').trim()).filter(Boolean).slice(0, 4);
  return { ...(dato ?? {}), partes };
}

/* LO QUE NO ES TEXTO, DICHO CON PALABRAS.
   Antes un audio o una foto desaparecían del historial que veía el bot,
   y entonces pedía las fotos que el cliente ya había mandado. Ahora
   sabe que llegaron, aunque no las vea. */
const NO_ES_TEXTO = {
  imagen: '[Mandó una foto]',
  audio: '[Mandó un audio]',
  video: '[Mandó un video]',
  documento: '[Mandó un archivo]',
  ubicacion: '[Mandó una ubicación]',
  otro: '[Mandó algo que no es texto]',
};

/* EL HISTORIAL EN TURNOS, ALTERNADOS Y EMPEZANDO POR LA PERSONA.
   La API pide que arranque el cliente, así que lo nuestro que haya antes
   se saltea. Y no puede terminar en un turno nuestro: si lo último lo
   escribimos nosotros, se le avisa al bot con una línea. */
/* EL DÍA EN BUENOS AIRES, "2026-10-28", de una fecha de la base
   ("2026-10-28 23:10:00", en UTC) o de ahora. Para saber si ya se saludó
   hoy: después de medianoche de acá es otro día, aunque en UTC no. */
/* EL DÍA QUE EL BOT YA DIO POR HECHO (9/12). Si en lo que contesta dice
   "quedamos mañana", "te esperamos el jueves", "a qué hora te queda bien
   mañana?" o "queda agendado el martes", ese día va a la agenda aunque el
   modelo no haya llenado "visita". Devuelve "AAAA-MM-DD" o null. */
function visitaDeRespaldo(texto) {
  const t = String(texto ?? '').toLowerCase();
  const DIA = '(hoy|ma[nñ]ana|el (lunes|martes|mi[eé]rcoles|jueves|viernes|s[aá]bado))';
  const m = t.match(new RegExp(`(quedamos|te esperamos|te espero|queda agendad[oa]|a qu[eé] hora te queda bien|a qu[eé] hora ven[ií]s)[^.?!\\n]*?\\b${DIA}\\b`))
    || t.match(new RegExp(`\\b${DIA}\\b[^.?!\\n]*?(te esperamos|te espero|quedamos)`));
  if (!m) return null;
  const palabra = (m[0].match(/\b(hoy|ma[nñ]ana|lunes|martes|mi[eé]rcoles|jueves|viernes|s[aá]bado)\b/) ?? [])[1];
  if (!palabra) return null;
  const hoy = new Date(diaDeBsAs() + 'T12:00:00Z');
  let suma;
  if (palabra === 'hoy') suma = 0;
  else if (/^ma[nñ]ana$/.test(palabra)) suma = 1;
  else {
    const n = ['domingo', 'lunes', 'martes', 'miercoles', 'jueves', 'viernes', 'sabado']
      .indexOf(palabra.normalize('NFD').replace(/[\u0300-\u036f]/g, ''));
    if (n < 0) return null;
    suma = ((n - hoy.getUTCDay() + 7) % 7) || 7;
  }
  return new Date(hoy.getTime() + suma * 86400000).toISOString().slice(0, 10);
}

function diaDeBsAs(sqlite) {
  const d = sqlite ? new Date(String(sqlite).replace(' ', 'T') + 'Z') : new Date();
  return new Date(d.getTime() - 3 * 3600 * 1000).toISOString().slice(0, 10);
}

/* "¡HOLA! QUIERO MÁS INFORMACIÓN." ES UNA CONSULTA DE CONSIGNACIÓN.
   Es el mensaje que Meta pone solo en el anuncio de consignaciones, que no
   deja cambiarlo (28/10). Maxi: si alguien arranca con eso, tal cual y con
   los dos signos del "Hola", viene a vender su auto. Se perdona la tilde y
   el punto final; los signos del "¡Hola!" no, que son lo que lo distingue
   de cualquier otro "hola, quiero info". */
function esDeConsignacion(texto) {
  const t = String(texto ?? '').toLowerCase()
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ').trim();
  return /^¡hola! quiero mas informacion\.?$/.test(t);
}

/* ── EL TIEMPO QUE PASÓ, QUE ANTES SE PERDÍA ─────────────────────

   El historial iba sin una sola fecha. Una charla de hace una semana le
   llegaba al bot pegada a la de hoy, como si fuera todo seguido, y
   entonces arrastraba lo que había quedado pendiente. El 28/10 pasó
   justo eso: alguien escribió "Hola" y el bot volvió a pasar el chat a
   una persona por una pregunta del 21 que desde el 23 ya tiene
   respuesta.

   Ahora, cuando entre dos mensajes pasaron horas, se lo decimos. Sólo
   antes de uno del cliente: metido adentro de uno nuestro sonaría a que
   lo dijimos nosotros. */
const HUECO = 4 * 3600 * 1000;

function haceCuanto(ms) {
  const horas = Math.round(ms / 3600000);
  if (horas < 48) return `${horas} horas`;
  return `${Math.round(horas / 24)} días`;
}

function historialParaClaude(mensajes, desdeAnuncio = null) {
  const turnos = [];
  let anteriorCuando = null;
  let marcado = false;
  for (const m of mensajes) {
    const nuestro = m.direccion === 'saliente';
    let contenido = nuestro
      ? (m.tipo === 'texto' ? m.texto : m.texto && `[Le mandamos ${m.texto.toLowerCase()}]`)
      : m.tipo === 'texto' ? m.texto
      : m.tipo === 'audio' && m.texto ? `[Mandó un audio. Dice: «${m.texto}»]`
      : m.tipo === 'imagen' && m.texto?.includes(MARCA_FOTO) ? (() => {
          const i = m.texto.indexOf(MARCA_FOTO);
          const leyenda = m.texto.slice(0, i).trim();
          const seVe = m.texto.slice(i + MARCA_FOTO.length).replace(/\]$/, '');
          return `[Mandó una foto. Se ve: ${seVe}]` + (leyenda ? ` Escribió: «${leyenda}»` : '');
        })()
      /* UNA FOTO PUEDE VENIR CON UNA LEYENDA, y suele ser lo que hay que
         leer: "este es el mío, tiene 40 mil km". Llega en el mismo campo
         que el texto y se guardaba bien, pero acá se perdía: para todo lo
         que no fuera texto ni audio, el bot veía el cartel y nada más. */
      : m.tipo === 'otro' && m.texto === MARCA_ESTADOS
        ? '[Respondió a uno de nuestros anuncios en estados de WhatsApp. WhatsApp NO nos deja leer lo que '
          + 'escribió: casi siempre es "Precio?" o "quiero info de este auto". Contestale como a quien pidió '
          + 'info y precio de ese auto, y el PRECIO tiene que estar sí o sí en tu respuesta (no hace falta que '
          + 'vaya primero). Si el anuncio de arriba dice el auto, es ESE: nunca "qué auto estás buscando?". '
          + 'Si no hay ningún dato del auto, preguntá con naturalidad por cuál auto escribe, para pasarle el precio. '
          + 'El precio va justo antes de la pregunta final.]'
      : m.texto ? `${NO_ES_TEXTO[m.tipo] ?? NO_ES_TEXTO.otro} Escribió: «${m.texto}»`
      : (NO_ES_TEXTO[m.tipo] ?? NO_ES_TEXTO.otro);
    if (!contenido) continue;

    const cuando = m.creado ? new Date(String(m.creado).replace(' ', 'T') + 'Z').getTime() : null;
    if (!nuestro && cuando && anteriorCuando && cuando - anteriorCuando >= HUECO) {
      contenido = `[Pasaron ${haceCuanto(cuando - anteriorCuando)} desde el mensaje de arriba]\n` + contenido;
    }
    if (!nuestro && !marcado && desdeAnuncio && cuando && cuando >= desdeAnuncio) {
      marcado = true;
      contenido = '[DESDE ACÁ ESCRIBE POR UN ANUNCIO NUEVO. Lo de arriba es una charla anterior, ya pasó: '
        + 'no contestes por el auto nuestro del que se hablaba antes, salvo que el anuncio sea del mismo. Lo que contó de él sigue valiendo]\n' + contenido;
    }
    if (cuando) anteriorCuando = cuando;

    const rol = nuestro ? 'assistant' : 'user';
    const anterior = turnos[turnos.length - 1];
    if (anterior?.role === rol) anterior.content += '\n' + contenido;
    else if (rol === 'user' || turnos.length) turnos.push({ role: rol, content: contenido });
  }

  if (turnos[turnos.length - 1]?.role === 'assistant') {
    turnos.push({
      role: 'user',
      content: '[No escribió nada nuevo desde nuestra última respuesta. Escribí un seguimiento corto sólo si suma algo.]',
    });
  }
  return turnos;
}

/* VOLVIÓ POR UN ANUNCIO NUEVO: desde qué momento manda ese anuncio, o null si no
   vino de uno o si la charla empezó con él. Un minuto de margen: la hora de Meta y
   la de la base no son la misma. Los anuncios guardados antes del 16/12 no tienen
   hora y quedan como estaban. */
const msUtc = (creado) => Date.parse(`${String(creado).slice(0, 19).replace(' ', 'T')}Z`);
/* Las preguntas que arma Meta en el botón del anuncio. Si alguien vuelve con una de
   éstas y Meta no mandó el anuncio, igual vino de uno: no se supone el auto viejo. */
const PREGUNTA_DE_ANUNCIO = /^¿\s*d[oó]nde puedo ver el (coche|auto|veh[ií]culo)\s*\?$|^¡hola! (quiero|quisiera) m[aá]s informaci[oó]n\.?$/i;

function anuncioNuevo(anuncio, mensajes) {
  const lista = (mensajes ?? []).filter((m) => m.creado);
  const visto = Date.parse(anuncio?.visto ?? '');
  const desde = visto && lista.some((m) => msUtc(m.creado) < visto - 60 * 1000) ? visto - 60 * 1000 : null;
  for (let i = lista.length - 1; i > 0; i--) {
    const cuando = msUtc(lista[i].creado);
    if (visto && cuando <= visto + 60 * 1000) break;
    if (lista[i].direccion === 'entrante' && PREGUNTA_DE_ANUNCIO.test(String(lista[i].texto ?? '').trim())
      && lista.slice(0, i).some((m) => m.direccion === 'entrante' && cuando - msUtc(m.creado) >= HUECO)) return { desde: cuando, conocido: false };
  }
  return desde ? { desde, conocido: true } : null;
}

/* PIENSA LA RESPUESTA. NO MANDA NADA: eso lo decide quien la llama.
   Es una sola función para el borrador del panel, para la prueba sin
   mandar y para cuando contesta solo: el contexto que junta es el mismo,
   y dos copias garantizan que el día que se arregle una, la otra quede
   vieja. */
/* ── DE QUÉ AUTO ES UNA PUBLICACIÓN, UNA HISTORIA O UN ANUNCIO ────
   Maxi (29/10): "si escriben 'info' o 'precio' en una publicación del
   C300, ya tenés que saber que es el C300; nunca le vuelvas a preguntar
   por qué auto". Antes el bot dependía de que el texto de la publicación
   nombrara el modelo, y un reel con texto genérico lo dejaba a ciegas.
   Ahora:
   1. busca el modelo en el texto (rápido, sin costo);
   2. si no aparece, MIRA LA IMAGEN y la compara con el stock;
   3. si es de consignación ("vendé tu auto"), lo dice.
   Se resuelve una vez por publicación y queda guardado
   (`estado.publicaciones`). */
const NO_DISTINGUE = /^(coupe|coupé|cabrio|cabriolet|sedan|plus|line|sport|mild|hybrid|sdrive|limited|lounge|gr|iii|ii|benz)$/;

function clavesDe(a) {
  const t = String(a.modelo ?? '').toLowerCase().split(/[^a-z0-9]+/).filter((x) => x.length >= 2 && !NO_DISTINGUE.test(x));
  const primera = t[0] ?? '';
  return /^\d+$/.test(primera) ? [String(a.marca ?? '').toLowerCase().split(/\s+/)[0]].filter(Boolean) : [primera].filter(Boolean);
}

/* v4 (5/11): antes un posteo podía quedar "general" sin que nadie mirara su
   imagen, y así quedaba para siempre. Se vuelven a reconocer todos. */
const CLAVE_PUBLICACION = (clave) => `v5|${clave}`;

/* CON QUÉ NOMBRE SE GUARDA UNA PUBLICACIÓN. El prefijo dice de qué red
   es, y hace falta: los ids de Instagram y los de Facebook son números
   distintos, y sin el prefijo dos publicaciones de redes distintas
   podrían pisarse en la misma clave. */
const CLAVE_DE_RED = (canal, id) => `${canal === 'instagram' ? 'ig' : 'fb'}:${id}`;

/* QUÉ ES UNA PUBLICACIÓN NUESTRA, SIN QUE IMPORTE EN QUÉ RED ESTÁ.

   Instagram y Facebook devuelven lo mismo con otros nombres: el texto
   es `caption` o `message`, el link es `permalink` o `permalink_url`, y
   la imagen es `thumbnail_url`/`media_url` o `full_picture`. Se
   emparejan acá, y de acá para arriba se pide "el texto y la imagen de
   esta publicación" sin preguntar de dónde salió.

   EL VIDEO SE PIDE PORQUE A VECES ES LO ÚNICO QUE DICE DE QUÉ AUTO ES
   (ver `loQueSeDiceEnElReel`). En Instagram se reconoce porque la
   publicación tiene tapa; en Facebook, porque el adjunto dice que es un
   video y trae su `source`. */
async function leerPublicacion(env, canal, id) {
  if (canal === 'instagram') {
    const m = await igLlamar(env, `/${id}?fields=caption,permalink,media_url,thumbnail_url`);
    return {
      texto: m?.caption ?? null,
      enlace: m?.permalink ?? null,
      imagen: m?.thumbnail_url ?? m?.media_url ?? null,
      video: m?.thumbnail_url ? m?.media_url ?? null : null,
    };
  }
  const p = await fbComoPagina(env,
    `/${id}?fields=message,permalink_url,full_picture,attachments{media_type,media}`);
  const adjunto = p?.attachments?.data?.[0];
  return {
    texto: p?.message ?? null,
    enlace: p?.permalink_url ?? null,
    imagen: p?.full_picture ?? adjunto?.media?.image?.src ?? null,
    video: adjunto?.media_type === 'video' ? adjunto?.media?.source ?? null : null,
  };
}

/* LA IMAGEN SE BAJA ACÁ Y SE MANDA ENTERA: el link de Instagram vence y a veces
   no se deja leer desde afuera. Si no se puede bajar, se prueba con el link. */
async function imagenParaClaude(imagen) {
  try {
    const r = await fetch(imagen);
    const tipo = String(r.headers.get('content-type') ?? '').split(';')[0].trim();
    if (r.ok && TIPOS_FOTO.includes(tipo)) {
      const bytes = await r.arrayBuffer();
      if (bytes.byteLength <= TOPE_FOTO) {
        return { type: 'image', source: { type: 'base64', media_type: tipo, data: aBase64Plano(bytes) } };
      }
    }
    /* UNA HISTORIA EN VIDEO NO ES UNA FOTO (Maxi, 9/12, Víctor: respondió a la
       historia del A5, el link era un video y el bot preguntó "de qué auto es").
       Un video no se manda como imagen: se usa su tapa o lo que se dice. */
    if (r.ok && /^video\//.test(tipo)) return null;
  } catch (e) {
    console.error('No se pudo bajar la imagen del posteo:', e?.message ?? e);
  }
  return { type: 'image', source: { type: 'url', url: imagen } };
}

/* LO QUE SE DICE EN EL REEL (Maxi, 5/11): cuando ni la tapa ni el copy dicen de
   qué auto es, se escucha el video con el mismo Whisper de Cloudflare que los
   audios. No sale de Cloudflare, no se guarda, y sólo se hace una vez por posteo. */
const TOPE_REEL = 20 * 1024 * 1024;
async function loQueSeDiceEnElReel(env, video) {
  if (!env.AI || !video) return '';
  try {
    const r = await fetch(video);
    if (!r.ok || Number(r.headers.get('content-length') ?? 0) > TOPE_REEL) return '';
    const bytes = await r.arrayBuffer();
    if (bytes.byteLength > TOPE_REEL) return '';
    const dicho = await env.AI.run('@cf/openai/whisper-large-v3-turbo', { audio: aBase64Plano(bytes), language: 'es' });
    return String(dicho?.text ?? '').trim().slice(0, 3000);
  } catch (e) {
    console.error('No se pudo escuchar el reel:', e?.message ?? e);
    return '';
  }
}

/* `soloTexto`: para los anuncios. El auto de un anuncio sale sólo de su título
   o de su texto, nunca de la foto ni de lo guardado de una foto (Maxi, 18/12:
   a un anuncio el bot le contestó con un auto que no era el que buscaba el
   cliente, y ese reconocimiento quedaba guardado para todo el anuncio). Lo que
   no nombra un auto queda como "general" y el bot pregunta cuál le interesa. */
async function deQueEs(env, clave, { texto = '', imagen = null, video = null, soloTexto = false } = {}) {
  if (!clave) return null;
  const guardadas = (await leerEstado(env, 'publicaciones'))?.valor ?? {};
  const k = CLAVE_PUBLICACION(clave);
  if (!soloTexto && guardadas[k]) return guardadas[k];

  const { results: autos } = await env.DB.prepare(
    `SELECT id, marca, modelo, anio, estado FROM autos WHERE estado IN ('publicado','vendido')
      ORDER BY estado DESC, orden`
  ).all();
  const t = String(texto ?? '').toLowerCase();
  let res = null;
  /* Si la imagen resultó ser un video, no se miró nada: no se guarda "general". */
  let mirada = false;

  if (CLAVES_CONSIGNACION.test(t)) res = { tipo: 'consignacion' };
  else if (t) {
    const coinciden = (autos ?? []).filter((a) => clavesDe(a).some((k) => new RegExp(`\\b${k}\\b`).test(t)));
    const publicados = coinciden.filter((a) => a.estado === 'publicado');
    const uno = publicados.length === 1 ? publicados[0] : coinciden.length === 1 ? coinciden[0] : null;
    if (uno) res = { tipo: 'auto', auto: uno.id };
  }

  if (!res && !soloTexto && env.ANTHROPIC_API_KEY && (t || imagen)) {
    try {
      const client = clienteIA(env, 'De qué auto es el posteo');
      const fotoDelPosteo = imagen ? await imagenParaClaude(imagen) : null;
      mirada = !!fotoDelPosteo;
      if (imagen && !fotoDelPosteo && !video) video = imagen;
      const preguntar = async (dicho = '') => { const r = await client.messages.create({
        model: MODELO_CHARLA,
        max_tokens: 400,
        output_config: { effort: 'low', format: { type: 'json_schema', schema: {
          type: 'object',
          properties: {
            tipo: { type: 'string', enum: ['auto', 'consignacion', 'general'] },
            auto: { anyOf: [{ type: 'integer' }, { type: 'null' }] },
          },
          required: ['tipo', 'auto'], additionalProperties: false,
        } } },
        messages: [{ role: 'user', content: [
          ...(fotoDelPosteo ? [fotoDelPosteo] : []),
          { type: 'text', text: `Es una publicación, historia o anuncio de Manna Selected, una concesionaria de autos.
${t ? `Su texto: «${t.slice(0, 1500)}»` : 'No tiene texto.'}
${dicho ? `Lo que se dice en el video: «${dicho}»\n` : ''}Estos son nuestros autos (número, auto, estado):
${(autos ?? []).map((a) => `${a.id}: ${a.marca} ${a.modelo} ${a.anio ?? ''} (${a.estado})`).join('\n')}
Decí de cuál de estos autos es ("tipo": "auto" y su número), si es para que la gente nos deje su auto en consignación ("consignacion"), o si es general, de varios autos o de ninguno ("general").
Mirá bien la imagen: el auto que se muestra, su forma, su marca, y lo que tenga escrito encima (modelo, año, precio). El texto suele ser una frase que no nombra el auto, así que la imagen manda. Si en la imagen se ve un auto y por su marca y su forma encaja con uno solo de la lista, es ese.
Tiene que ser ese auto: misma marca y mismo modelo. Si es otro que no está en la lista (por ejemplo una Ford Ranger, que no publicamos), o podría ser más de uno de la lista, es "general". Nunca elijas uno "parecido".` },
        ] }],
      });
      return JSON.parse((r.content ?? []).find((b) => b.type === 'text')?.text ?? '{}'); };
      let d = await preguntar();
      if (d.tipo !== 'auto' && d.tipo !== 'consignacion' && video) {
        const dicho = await loQueSeDiceEnElReel(env, video);
        if (dicho) d = await preguntar(dicho);
      }
      if (d.tipo === 'auto' && (autos ?? []).some((a) => a.id === d.auto)) res = { tipo: 'auto', auto: d.auto };
      else if (d.tipo === 'consignacion') res = { tipo: 'consignacion' };
      else res = { tipo: 'general' };
    } catch (e) {
      console.error('No se pudo reconocer la publicación:', e?.message ?? e);
      /* Un error no es "no es de ningún auto": no se guarda, se reintenta. */
      return { tipo: 'general' };
    }
  }
  res = res ?? { tipo: 'general' };
  if (soloTexto) return res;
  /* UN POSTEO SIN MIRAR SU IMAGEN NO QUEDA COMO "general": se vuelve a probar.
     Vale igual para Instagram y para Facebook; un anuncio no tiene imagen
     que mirar, así que ese sí queda guardado. */
  if (res.tipo === 'general' && !mirada && /^(ig|fb|anuncio-img):/.test(clave)) return res;
  guardadas[k] = res;
  await guardarEstado(env, 'publicaciones', Object.fromEntries(Object.entries(guardadas).slice(-400)));
  return res;
}

/* SI CONTESTÓ LO QUE LE PREGUNTAMOS, SE LE CONTESTA (23/11: le preguntamos "Qué
   auto tenés?", mandó "bmw x1 / 2017 / 120 km / 2.0 sport drive" en cuatro
   mensajes y el bot decidió que no hacía falta contestar). En un privado, el
   "responder": false sólo vale si todo lo que mandó desde nuestro último
   mensaje es un cierre: ok, dale, gracias, perfecto, un emoji o un sticker. */
/* NO TE PRENDAS (Maxi, 4/12, Pablo …2214: "Si no te pregunta nada, no le contestes nada.
   Esperá los datos para que podamos pasarle una diferencia. Si él te pregunta algo, se lo
   respondemos. Pero no te prendas"). Si ya le pedimos las fotos de su auto y desde
   entonces manda fotos o datos sin preguntar nada, el modelo puede no contestar: no se lo
   obliga `mandoAlgoConcreto`. */
function juntandoFotos(mensajes) {
  const lista = mensajes ?? [];
  let i = lista.length - 1;
  const suyos = [];
  while (i >= 0 && lista[i].direccion === 'entrante') suyos.push(lista[i--]);
  if (!suyos.length || i < 0) return false;
  if (suyos.some((m) => /\?/.test(String(m.texto ?? '').replace(/\[[^\]]*\]/g, '')))) return false;
  const nuestros = [];
  for (let j = i; j >= 0 && nuestros.length < 6; j--) if (lista[j].direccion === 'saliente') nuestros.push(lista[j]);
  return nuestros.some((m) => PIDE_FOTOS_DE_SU_AUTO.test(String(m.texto ?? '')));
}

function mandoAlgoConcreto(mensajes) {
  const lista = mensajes ?? [];
  let i = lista.length - 1;
  const suyos = [];
  while (i >= 0 && lista[i].direccion === 'entrante') suyos.push(lista[i--]);
  if (!suyos.length || i < 0) return false;
  /* "Sí señor" de cierre también cuenta (Maxi, 17/12: el bot contestó "Si señor" a un "Si señor" y el cierre no lo reconocía, así que lo forzaba a responder). */
  const cierre = /^[\s\p{Extended_Pictographic}\p{P}]*((ok(a|ey)?|oki|dale|listo|gracias|muchas|mil|perfecto|genial|joya|buen[ií]simo|b[aá]rbaro|excelente|lo vi|visto|s[ií](?:[\s\p{P}]*se[ñn]or)?|bueno|de una|abrazo|saludos|igualmente|vos tambi[eé]n|crack|capo|maestro|hermano|che)[\s\p{Extended_Pictographic}\p{P}]*)*$/iu;
  return suyos.some((m) => {
    if (m.tipo === 'sticker' || m.tipo === 'reaccion') return false;
    if (['imagen', 'video', 'audio', 'ubicacion', 'documento'].includes(m.tipo)) return true;
    return !cierre.test(String(m.texto ?? '').trim());
  });
}

async function pensarRespuesta(env, conversacionId, { automatico = false, deNoche = false, simulacion = null } = {}) {
  if (!env.ANTHROPIC_API_KEY) {
    throw new Error('Falta cargar ANTHROPIC_API_KEY en Cloudflare');
  }

  /* UNA SIMULACIÓN NO TOCA LA BASE: la charla viene escrita a mano. */
  const chat = simulacion ?? await env.DB
    .prepare(`SELECT canal, externo_id, nombre${(await hayColumnaAnuncio(env)) ? ', anuncio' : ''}
                FROM conversaciones WHERE id = ?`)
    .bind(conversacionId).first();
  if (!chat) throw new Error('Esa conversación no está');
  let anuncio = null;
  try { anuncio = chat.anuncio ? JSON.parse(chat.anuncio) : null; } catch { /* viejo o roto */ }

  const { results: mensajes } = simulacion ? { results: simulacion.mensajes } : await env.DB.prepare(
    `SELECT direccion, autor, tipo, texto, clase, media_id, externo_id, creado
       FROM mensajes WHERE conversacion_id = ?
      ORDER BY creado, id`
  ).bind(conversacionId).all();

  /* Lo que tiene algo: un texto, o una foto o un audio aunque no traiga
     texto. Un mensaje vacío no le dice nada al bot. */
  const { prueba } = await configDelBot(env);
  const todos = (mensajes ?? []).filter((m) => m.texto || m.tipo !== 'texto')
    /* En modo prueba, lo de Maxi como jefe no es parte de la charla. */
    .filter((m) => !(prueba && esElJefe(env, chat)) || m.creado >= aSqlite(prueba));
  if (!todos.length) throw new Error('No hay nada que contestar todavía');

  const ultimo = todos[todos.length - 1];
  const esComentario = ultimo.clase === 'comentario';

  /* ── EL CONTEXTO DE UN COMENTARIO NO ES EL HILO ──────────────────

     Una "conversación" es una persona, no una charla: si alguien comentó
     cuarenta y seis veces en dieciséis publicaciones, las cuarenta y seis
     no son un diálogo seguido.

     UN COMENTARIO SE MIRA SOLO, contra su publicación: lo que esa persona
     escribió EN ESA publicación y nada más.

     UN PRIVADO SÍ ES UNA CHARLA, pero sólo con los privados, y los
     últimos veinte: más atrás ya no se está hablando de lo mismo. */
  const todosPrivados = todos.filter((m) => m.clase !== 'comentario');
  /* UNA TANDA DE FOTOS NO TAPA LA CHARLA (Maxi, 9/11): un cliente mandó
     veinte fotos seguidas, ocuparon los veinte lugares y el bot creyó que
     era el primer mensaje: lo volvió a saludar y le preguntó por qué auto
     venía, cuando ya lo habían hablado. De cada tanda seguida de fotos del
     cliente quedan tres; las demás ya están resumidas en esas. */
  const privados = todosPrivados.filter((m, i, arr) => {
    if (m.tipo !== 'imagen' || m.direccion !== 'entrante') return true;
    let antes = 0;
    for (let j = i - 1; j >= 0 && arr[j].tipo === 'imagen' && arr[j].direccion === 'entrante'; j--) antes++;
    return antes < 3;
  }).slice(-20);
  const hilo = esComentario
    ? todos.filter((m) => m.clase === 'comentario' && m.media_id === ultimo.media_id)
    : (privados.length ? privados : [ultimo]);

  const nuevo = esComentario ? null : anuncioNuevo(anuncio, todosPrivados);
  const desdeNuevo = nuevo?.desde ?? null;
  /* El guardado es de un anuncio anterior: no sirve para éste. */
  if (nuevo && !nuevo.conocido) anuncio = null;
  const turnos = historialParaClaude(hilo, desdeNuevo);
  if (!turnos.length) throw new Error('No hay nada que contestar todavía');

  /* El primer mensaje de la persona en esta charla. */
  const primero = privados.find((m) => m.direccion === 'entrante' && m.texto);
  const deConsignacion = !esComentario && esDeConsignacion(primero?.texto);

  /* EL STOCK ENTERO, CON LO QUE EL CLIENTE PUEDE PREGUNTAR. */
  const { results: autos } = await env.DB.prepare(
    `SELECT a.id, a.marca, a.modelo, a.anio, a.km, a.precio, a.moneda,
            a.motor, a.transmision, a.combustible, a.color, a.descripcion,
            (SELECT COUNT(*) FROM fotos f WHERE f.auto_id = a.id) AS fotos
       FROM autos a WHERE a.estado = 'publicado'
      ORDER BY a.orden, a.creado DESC`
  ).all();

  /* LO RESERVADO CON SEÑA (Maxi, 29/10): sigue publicado, pero no se
     ofrece como disponible. Vive en `estado.reservados` porque la tabla
     de autos no tiene ese estado y agregarlo pide cambiar la base. */
  const reservadosIds = (await leerEstado(env, 'reservados'))?.valor ?? [];
  const reservados = (autos ?? []).filter((a) => reservadosIds.includes(a.id));

  /* LO QUE YA SE VENDIÓ, para no ofrecerlo (Maxi, 29/10: el bot seguía
     ofreciendo el 500C en Instagram, abajo de su publicación vieja). */
  const { results: vendidos } = await env.DB.prepare(
    `SELECT marca, modelo, anio, km, precio, moneda FROM autos WHERE estado = 'vendido'
      AND COALESCE(editado, creado) > datetime('now','-180 days')`
  ).all();

  /* DE QUÉ PUBLICACIÓN SALE ESTO.
     En un comentario, la suya. En un privado, la del comentario que lo
     originó — pero sólo si fue de lo último que pasó: si hay que irse
     diez mensajes atrás, ya no es de eso que están hablando. */
  const origen = esComentario
    ? ultimo
    : [...todos].reverse().find((m) => m.media_id
        /* Un anuncio más nuevo le gana a la publicación o historia de antes. */
        && !(desdeNuevo && msUtc(m.creado) < desdeNuevo)
        && Date.now() - new Date(String(m.creado).replace(' ', 'T') + 'Z').getTime() < 72 * HORAS);

  let posteo = null;
  let nuestro = null;
  let publicacion = null;

  if (origen?.media_id) {
    /* En Instagram el texto sale de las estadísticas que ya tenemos
       guardadas, así que no cuesta una llamada. De Facebook no
       guardamos estadísticas: ahí siempre se pregunta. */
    const guardado = chat.canal === 'instagram'
      ? (await leerEstado(env, 'instagram_numeros'))?.valor : null;
    posteo = (guardado?.publicaciones ?? [])
      .find((p) => p.id === origen.media_id)?.texto ?? null;

    /* Y SI NO ESTÁ GUARDADA, SE PREGUNTA. La gente comenta en posteos de
       hace meses, que no entraron en la última lectura. Una llamada y
       sólo cuando falta; si tampoco sale, se sigue sin ella. */
    let imagen = ((await leerEstado(env, 'historias'))?.valor ?? {})[origen.media_id] ?? null;
    let video = null;
    const clavePosteo = CLAVE_DE_RED(chat.canal, origen.media_id);
    const yaSabida = ((await leerEstado(env, 'publicaciones'))?.valor ?? {})[CLAVE_PUBLICACION(clavePosteo)];
    /* LA TAPA DE INSTAGRAM LE GANA AL LINK DE LA HISTORIA: ese link puede ser
       el video entero, que no se deja mirar como foto (Víctor, 9/12, A5). Si
       Instagram ya no la da (pasaron las 24 h), el video se escucha. */
    if (!yaSabida && imagen && /\.mp4|video/i.test(imagen)) { video = imagen; imagen = null; }
    if (!posteo || !yaSabida) {
      try {
        const m = await leerPublicacion(env, chat.canal, origen.media_id);
        posteo = posteo ?? m.texto;
        imagen = m.imagen ?? imagen;
        video = m.video ?? video;
      } catch (e) {
        console.error('No se pudo leer la publicación:', e?.message ?? e);
      }
    }
    publicacion = await deQueEs(env, clavePosteo, { texto: posteo, imagen, video });

    /* Y EL COMENTARIO QUE PONEMOS NOSOTROS AL PUBLICAR, si hay: ahí
       suelen ir los datos que no entraron en la descripción. No las
       respuestas a la gente, que arrancan con la arroba. */
    const propio = await env.DB.prepare(
      `SELECT texto FROM mensajes
        WHERE media_id = ? AND clase = 'comentario' AND direccion = 'saliente'
          AND texto IS NOT NULL AND texto NOT LIKE '@%'
        ORDER BY creado, id LIMIT 1`
    ).bind(origen.media_id).first();
    nuestro = propio?.texto ?? null;
  }
  if (simulacion?.posteo) posteo = simulacion.posteo;

  /* EL ANUNCIO SE RECONOCE SÓLO POR SU TEXTO (título o texto del anuncio). Si no
     nombra un auto, no se adivina por la foto: el bot pregunta cuál le interesa. */
  const delAnuncio = !publicacion && anuncio && (anuncio.titulo || anuncio.texto || anuncio.imagen || anuncio.video)
    ? await deQueEs(env, `${anuncio.imagen || anuncio.video ? 'anuncio-img' : 'anuncio'}:${anuncio.id ?? `${anuncio.titulo}|${anuncio.texto}`.slice(0, 120)}`,
      { texto: [anuncio.titulo, anuncio.texto].filter(Boolean).join('\n'), imagen: anuncio.imagen ?? null, video: anuncio.video ?? null, soloTexto: true })
    : null;
  /* UN LINK A UNA PUBLICACIÓN NUESTRA DE INSTAGRAM, pegado en el chat
     (Maxi, 1/11: lo mandaron por WhatsApp y el bot pidió que le dijeran
     qué auto era). Se busca entre nuestras publicaciones por el código
     del link y se reconoce el auto por su texto. */
  let delLink = null;
  if (!publicacion && !delAnuncio) {
    const codigo = [...privados].reverse().filter((m) => !desdeNuevo || msUtc(m.creado) >= desdeNuevo).map((m) => String(m.texto ?? '')
      .match(/instagram\.com\/(?:p|reel|reels)\/([\w-]+)/i)?.[1]).find(Boolean);
    if (codigo) {
      try {
        const media = await igLlamar(env, '/me/media?fields=id,permalink,caption,media_url,thumbnail_url&limit=50');
        const p = (media?.data ?? []).find((x) => String(x.permalink ?? '').includes(`/${codigo}`));
        if (p) {
          delLink = await deQueEs(env, `ig:${p.id}`, { texto: p.caption ?? '', imagen: p.thumbnail_url ?? p.media_url ?? null, video: p.thumbnail_url ? p.media_url ?? null : null });
          if (!posteo && p.caption) posteo = p.caption;
        }
      } catch (e) {
        console.error('No se pudo leer el link de Instagram:', e?.message ?? e);
      }
    }
  }
  const origenSabido = publicacion ?? delAnuncio ?? delLink;
  let deQueAuto = null;
  if (origenSabido?.tipo === 'auto') {
    const a = (autos ?? []).find((x) => x.id === origenSabido.auto)
      ?? await env.DB.prepare('SELECT id, marca, modelo, anio, estado FROM autos WHERE id = ?').bind(origenSabido.auto).first();
    if (a) deQueAuto = `[${a.id}] ${[a.marca, a.modelo, a.anio].filter(Boolean).join(' ')}`
      + (a.estado === 'vendido' ? ' (YA SE VENDIÓ)' : reservadosIds.includes(a.id) ? ' (RESERVADO CON SEÑA)' : '');
  }

  /* UN CLIENTE QUE YA VENÍA HABLANDO POR OTRO LADO (Maxi, 20/11: Marcelo
     Toledo, el de la C250, habló por Instagram y con Maxi; le pasaron el
     celular y puede escribir por WhatsApp. "No lo tomes como una
     conversación nueva, es muy importante ese cliente"). Los esperados se
     cargan en /api/admin/esperados; si este chat es uno de ellos, el bot
     lee la charla anterior y sigue desde ahí, y a Maxi le llega el aviso. */
  const previa = simulacion ? null : await charlaPreviaDeEsperado(env, conversacionId, chat, todos);

  const client = clienteIA(env, 'Respuestas a clientes');
  const pedido = {
    model: MODELO_CHARLA,
    /* Sonnet piensa antes de contestar y eso también cuenta acá. */
    max_tokens: 8000,
    /* Esfuerzo bajo: son dos renglones de atención al cliente.
       SIN FORMATO FORZADO MIENTRAS PUEDE BUSCAR: las búsquedas traen
       citas, y las citas no conviven con un formato JSON forzado. La
       forma se pide en las instrucciones y se lee con tolerancia abajo. */
    output_config: { effort: 'low' },
    system: instruccionesDelBot({
      /* TODO LO QUE DIJO EL CLIENTE, no sólo lo de los últimos 20
         mensajes: lo que contó al principio de una charla larga (qué
         auto tiene, los km) se perdía y el bot lo volvía a preguntar. */
      loQueDijo: todos.filter((m) => m.clase !== 'comentario' && m.direccion === 'entrante' && m.texto)
        .map((m) => `[${String(m.creado).slice(5, 16)}] ${m.texto.replace(/\s+/g, ' ').slice(0, 300)}`)
        .slice(-80),
      autos: autos ?? [], posteo, nuestro, anuncio, anuncioNuevo: Boolean(desdeNuevo), canal: chat.canal,
      automatico, esComentario, deNoche, nombre: chat.nombre,
      /* "¡Hola! Quiero más información." es el mensaje de cualquier
         anuncio, no sólo el de consignaciones (Maxi, 1/11: un cliente del
         anuncio del 118i recibió "Querés vender tu auto?"). Si se sabe que
         viene de un auto, manda el auto; si no se sabe de dónde viene, se
         pregunta en vez de suponer. */
      deConsignacion: origenSabido?.tipo === 'consignacion'
        || (deConsignacion && !origenSabido ? 'dudoso' : false),
      deQueAuto,
      aprendizajes: await loAprendido(env),
      vendidos: (vendidos ?? []).map((a) => [a.marca, a.modelo, a.anio].filter(Boolean).join(' ')
        + (a.km !== null ? `, ${a.km} km` : '') + (a.precio ? ` (estaba en ${a.moneda} ${a.precio})` : '')),
      reservados: reservados.map((a) => `[${a.id}] ${[a.marca, a.modelo, a.anio].filter(Boolean).join(' ')}`),
      porEntrar: ((await leerEstado(env, 'por_entrar'))?.valor ?? []).map((a) => a.texto),
      hoy: hoyEnBsAs(),
      tomados: ((await leerEstado(env, 'agenda'))?.valor ?? [])
        .filter((v) => v.chat !== conversacionId && v.visita.length > 10).map((v) => v.visita),
      /* Si ya le escribimos por privado, no vuelve a saludar. Lo decide
         el código y no el bot: en una charla larga, el bot se olvidaba. */
      yaHablamos: todosPrivados.some((m) => m.direccion === 'saliente'),
      /* "Hoy" es el día de Buenos Aires. Las fechas de la base son UTC. */
      saludamosHoy: todosPrivados.some((m) => m.direccion === 'saliente' && diaDeBsAs(m.creado) === diaDeBsAs()),
    }) + (previa ?? '') + (simulacion ? '' : await RT.contextoParaElBot(env, conversacionId)) + FORMA_EN_TEXTO,
    /* BUSCAR EN LA WEB, PARA NO INVENTAR: el modelo del auto del cliente
       (una versión, un motor) y, desde el 28/10, el tema que traiga a la
       charla (Maxi: "que converse de cualquier tema e investigue"). Se
       busca el tema, NUNCA a la persona, y lo hace Anthropic, que ya está
       declarado. Tres por respuesta como mucho. */
    tools: [{ type: 'web_search_20250305', name: 'web_search', max_uses: 3 }],
    messages: turnos,
  };

  let respuesta;
  try {
    respuesta = await client.messages.create(pedido);
  } catch (e) {
    /* Si la cuenta no tiene la búsqueda web habilitada, se contesta igual
       sin buscar y con el formato forzado. */
    if (!(e instanceof Anthropic.BadRequestError)) throw e;
    console.error('Sin búsqueda web:', e.message);
    const { tools, ...sinBuscar } = pedido;
    respuesta = await client.messages.create({
      ...sinBuscar,
      output_config: { effort: 'low', format: { type: 'json_schema', schema: FORMA_DE_RESPUESTA } },
    });
  }

  /* Una búsqueda larga puede cortar el turno a la mitad (`pause_turn`):
     se le devuelve lo que llevaba para que siga, una vez. */
  if (respuesta.stop_reason === 'pause_turn') {
    respuesta = await client.messages.create({
      ...pedido,
      messages: [...turnos, { role: 'assistant', content: respuesta.content }],
    });
  }

  /* Si Sonnet no quiere contestar, se intenta con Haiku antes de dejar
     al cliente sin respuesta. */
  if (respuesta.stop_reason === 'refusal') {
    respuesta = await client.messages.create({ ...pedido, model: MODELO });
  }
  if (respuesta.stop_reason === 'refusal') {
    throw new Error('Claude no quiso contestar esta conversación');
  }

  /* ANTES DE DEJARLO MUDO, SE LE PREGUNTA DE NUEVO.
     Con la búsqueda web prendida la forma no se puede forzar: se pide en
     las instrucciones y a veces el bot contesta en texto suelto. Pasó el
     28/10 con un "hola, cómo estás" por Instagram: no hubo JSON, saltó el
     error y el cliente se quedó sin respuesta. Ahora se repregunta una vez
     sin buscar y con la forma obligada, que esa sí la garantiza la API.
     Un cliente esperando es peor que una respuesta sin cita. */
  let dato = loQueDijo(respuesta);
  const eligioCallar = () => dato.responder === false || Boolean(String(dato.no_supo ?? '').trim());
  if (!dato.partes.length && !eligioCallar()) {
    /* Sin el texto del mensaje: en el log van el motivo del corte y los
       tipos de bloque, que alcanzan para entender qué pasó. */
    console.error('Sin JSON, repregunta:', JSON.stringify({
      motivo: respuesta.stop_reason,
      bloques: (respuesta.content ?? []).map((b) => b.type),
    }));
    const { tools: _sinUsar, ...sinBuscar } = pedido;
    respuesta = await client.messages.create({
      ...sinBuscar,
      output_config: { effort: 'low', format: { type: 'json_schema', schema: FORMA_DE_RESPUESTA } },
    });
    dato = loQueDijo(respuesta);
  }

  /* SIN "¿" DE APERTURA, SIEMPRE. Es una regla de las instrucciones y
     igual se escapaba alguno (Hugo, 28/10): se saca acá, que no falla. */
  /* NI CITAS NI ETIQUETAS (1/11: a un cliente le llegó "<cite index=…>"
     de una búsqueda web pegado en el mensaje). El texto de adentro queda;
     las marcas se van. */
  const partes = dato.partes.map((p) => String(p)
    .replace(/<\/?cite\b[^>]*>/gi, '')
    .replace(/<\/?[a-z][^>]*>/gi, '')
    .replace(/[¿¡]/g, '').replace(/[ \t]{2,}/g, ' ').trim()).filter(Boolean);
  if (!partes.length && !eligioCallar()) throw new Error('Claude no devolvió una respuesta');

  /* El número de auto se cruza con el stock: uno inventado o vendido no
     llega a ningún lado. */
  /* EL LINK SALE SÓLO SI EL BOT LO PIDE: cuando piden info o fotos (Maxi, 5/11). */
  const yaHablo = todosPrivados.some((m) => m.direccion === 'saliente');
  const enWhatsapp = chat.canal === 'whatsapp';
  /* Sin link al confirmar una visita ni cuando se habla de su auto o de
     números (Maxi, 5/11). */
  const sinLink = /^\d{4}-\d{2}-\d{2}/.test(dato.visita ?? '') || Boolean(dato.para_tasar)
    || Boolean(dato.pasar_a_persona) || /con el equipo|al equipo/i.test(partes.join(' '));
  /* EL LINK, SÓLO SI LO PIDE (Maxi, 5/11: "no mandes link por mandar"). */
  /* PIDIÓ LA UBICACIÓN DE UN AUTO NUESTRO (Maxi, 10/11): con la dirección
     va el link, si todavía no lo tiene. Quien pregunta dónde verlo ya
     está interesado. */
  /* "Quiero info" ya no trae fotos y link de una (Maxi, 29/11: "no mandes todo junto"). */
  /* LO QUE ESCRIBIÓ DE UN TIRÓN, NO SÓLO EL ÚLTIMO (Maxi, 9/12, Fernando …6865: "Pasame
     fotos" / "Por aca" / "O" / "Link" / "." en cinco mensajes; el último era un punto,
     no se vio el pedido y le salió "Sí, claro!" sin link). Se lee todo lo suyo desde
     nuestro último mensaje. */
  const iNuestro = todosPrivados.map((m) => m.direccion).lastIndexOf('saliente');
  const rafaga = todosPrivados.slice(iNuestro + 1).filter((m) => m.direccion === 'entrante')
    .map((m) => String(m.texto ?? '')).join(' ').replace(/\[[^\]]*\]/g, '');
  const loPide = /foto|video|imagen|link|ficha/i.test(rafaga) || dato.ubicacion === true;
  /* SI PIDE FOTOS, SALEN FOTOS AUNQUE EL MODELO NO HAYA PUESTO "ficha_de" (Maxi, 4/12,
     Carlos …6062: pidió fotos del interior del Lexus, le salió "Sí, claro!" y después
     "Ya te van a llegar las fotos." sin ninguna foto). Si falta el número, el auto sale
     de lo que escribió él o del anuncio por el que vino: marca o modelo de nuestro stock. */
  const pideFotos = /foto|imagen|im[aá]gen/i.test(rafaga);
  let auto = loPide ? (autos ?? []).find((a) => a.id === dato.ficha_de) : null;
  if (!auto && (pideFotos || /link|ficha/i.test(rafaga))) {
    /* Con un anuncio nuevo cuenta sólo lo escrito desde ahí, y si no nombró otro, el del anuncio. */
    auto = autoDeLaCharla(autos, desdeNuevo ? todosPrivados.filter((m) => msUtc(m.creado) >= desdeNuevo) : todosPrivados, anuncio)
      ?? (desdeNuevo && origenSabido?.tipo === 'auto' ? (autos ?? []).find((a) => a.id === origenSabido.auto) ?? null : null);
  }

  /* La frase del link la pone `conPresentacion`: si el modelo también la
     escribe, sale dos veces. */
  if (auto) {
    const limpias = partes
      .map((t) => t.replace(/\s*((Acá )?te (paso|dejo|mando) (más fotos|más info|el link|un link)[^.\n]*|De paso, te (mando|paso) un link[^.\n]*)\.?/gi, '').trim())
      .filter(Boolean);
    partes.splice(0, partes.length, ...(limpias.length ? limpias : ['Dale!']));
  }

  /* SI YA DIJO POR QUÉ AUTO NUESTRO VIENE, NO SE LE PREGUNTA (23/11, Marce: arrancó
     con "Quiero información sobre la Ranger LTD", ofreció su Cronos y el bot le
     preguntó "Con qué auto nuestro lo querés combinar?"). Si en lo que escribió
     aparece un modelo de nuestro stock, esa pregunta se saca. */
  const nombrados = todosPrivados.filter((m) => m.direccion === 'entrante')
    .map((m) => String(m.texto ?? '').toLowerCase()).join(' ');
  const yaDijoElAuto = (autos ?? []).some((a) => String(a.modelo ?? '').toLowerCase().split(/\s+/)
    .some((w) => w.length >= 3 && /\d|ranger|hilux|gla|mach|rebel|ram/.test(w) && nombrados.includes(w)));
  if (yaDijoElAuto) {
    const sin = partes.filter((t) => !/con qu[eé] auto (nuestro )?(lo|la) quer[eé]s (combinar|permutar)|qu[eé] auto nuestro te interesa|por cu[aá]l de nuestros autos/i.test(t));
    if (sin.length) partes.splice(0, partes.length, ...sin);
  }

  /* NUNCA TODO EN UN MENSAJE (Maxi, 4/11). Si en un privado la pregunta
     quedó pegada al final de un texto, se separa: es la regla de "partes"
     y el modelo a veces la saltea. En un comentario Meta deja uno solo. */
  const ultimaParte = partes[partes.length - 1] ?? '';
  const conPregunta = ultimaParte.match(/^([\s\S]*[.!])\s+([^.!?]+\?)\s*$/);
  if (!esComentario && conPregunta) partes.splice(partes.length - 1, 1, conPregunta[1], conPregunta[2]);

  /* EL SPEECH DE MAXI SALE TAL CUAL (26/12): en el primer pedido de info no escribe la IA. */
  const speech = esComentario ? null : speechFijo({
    canal: chat.canal, mensajes: todosPrivados, autos: autos ?? [], reservadosIds, desdeNuevo,
    origenAuto: origenSabido?.tipo === 'auto' ? origenSabido.auto : null,
    linkDe: (a) => SITIO + enlaceDe(a),
  });
  if (speech) partes.splice(0, partes.length, ...speech.partes);

  /* LA TRANSFERENCIA SALE CON LOS TEXTOS DE MAXI (28/12), con la cuenta sobre el precio
     del auto del que se habla. */
  const autoHablado = (autos ?? []).find((a) => a.id === dato.ficha_de)
    ?? autoDeLaCharla(autos, desdeNuevo ? todosPrivados.filter((m) => msUtc(m.creado) >= desdeNuevo) : todosPrivados, anuncio)
    ?? (autos ?? []).find((a) => origenSabido?.tipo === 'auto' && a.id === origenSabido.auto) ?? null;
  const conTransferencia = ponerTransferencia(partes, autoHablado);
  if (conTransferencia) partes.splice(0, partes.length, ...conTransferencia);

  /* UN HOLA SOLO SALE CON LA FRASE DE MAXI (29/12, ver `holaSolo`). En Instagram un chat viejo
     puede tener guardado sólo el usuario: ahí el nombre se le pide al perfil. */
  const datosDelHola = {
    canal: chat.canal, mensajes: todosPrivados, nombre: chat.nombre, conOrigen: Boolean(origenSabido || anuncio),
    anuncioVisto: Math.max(Date.parse(anuncio?.visto ?? '') || 0, desdeNuevo ?? 0),
  };
  let hola = esComentario || speech ? null : holaSolo(datosDelHola);
  if (hola && chat.canal === 'instagram' && chat.externo_id && !nombreParaSaludar(chat.nombre)) {
    const perfil = await igLlamar(env, `/${encodeURIComponent(chat.externo_id)}?fields=name`).catch(() => null);
    hola = holaSolo({ ...datosDelHola, nombre: perfil?.name });
  }
  if (hola) partes.splice(0, partes.length, hola);

  /* SI NO SABE, NO DICE NADA (Maxi, 28/12): ni "lo consulto" ni relleno. Lo que sí
     sabe de ese mismo mensaje sale igual; el speech de presentación también. */
  const dudas = !esComentario && !speech && !hola && Boolean(String(dato.no_supo ?? '').trim());
  if (dudas) partes.splice(0, partes.length, ...(dato.responder === false ? [] : sinPromesas(partes)));
  const callado = !partes.length;

  return {
    partes,
    idioma: /^[a-z]{2}$/i.test(dato.idioma ?? '') ? dato.idioma.toLowerCase() : 'es',
    texto: partes.join('\n\n'),
    /* TRES MENSAJES COMO MUCHO, CONTANDO EL LINK (Maxi, 5/11). El primer
       contacto es el único que puede llevar uno más: es el saludo. */
    /* En Instagram y Messenger la frase y el link son dos mensajes. */
    autoId: speech || hola || ((sinLink || (yaHablo && partes.length >= (enWhatsapp ? 3 : 2))) && !pideFotos) ? null : auto?.id ?? null,
    derivar: dato.pasar_a_persona ? String(dato.pasar_a_persona).slice(0, 200) : null,
    /* A un privado se le contesta siempre; a un comentario, si el bot
       decide que hay algo concreto que contestar. */
    responder: callado ? false : esComentario ? dato.responder === true
      : Boolean(hola) || dato.responder !== false || (!dato.pasar_a_persona && mandoAlgoConcreto(todosPrivados) && !juntandoFotos(todosPrivados)),
    megusta: esComentario && dato.megusta === true,
    /* LA RESPUESTA PÚBLICA (Maxi, 26/11): sólo en comentarios y sin privado. */
    respuestaPublica: esComentario && dato.responder !== true ? textoPublicoSeguro(dato.respuesta_publica) : null,
    /* SI PIDE DÓNDE ESTAMOS, LA UBICACIÓN SALE SÍ O SÍ (Maxi, 2/11: a
       "dónde están ubicados?" el bot contestó con otra pregunta). */
    /* CAMBIO 22/11 (Maxi): a "dónde están" primero va "Barracas, CABA" y el mapa
       sólo si es una posible visita. La regla de abajo ya no fuerza el mapa a
       cualquiera: lo fuerza si hay visita en juego o si ya le dijimos Barracas y
       vuelve a pedir la dirección. */
    ubicacion: !speech && !hola && (dato.ubicacion === true || (!esComentario
      && /(d[oó]nde (est[aá]n|est[aá]s|quedan|queda|son|sos|es|los encuentro)|ubicaci[oó]n|direcci[oó]n|c[oó]mo llego)/i.test(String(ultimo?.texto ?? ''))
      && (Boolean(dato.visita) || todosPrivados.some((m) => m.direccion === 'saliente' && /Barracas, CABA/i.test(m.texto ?? ''))))),
    /* Que siga por WhatsApp sin pasarlo a una persona: la Ranger, que se
       atiende sólo por ahí (ver AUTOS QUE NO ESTÁN EN EL SITIO). */
    irAWhatsapp: dato.ir_a_whatsapp === true,
    /* Un auto que dejan para evaluar, con lo que se juntó. */
    paraTasar: ['permuta', 'consignacion'].includes(dato.para_tasar) ? dato.para_tasar : null,
    resumenParaTasar: dato.resumen_para_tasar ? String(dato.resumen_para_tasar).slice(0, 300) : null,
    intencionCompra: dato.intencion_compra ? String(dato.intencion_compra).slice(0, 200) : null,
    listoParaCotizar: dato.listo_para_cotizar === true && ['permuta', 'consignacion'].includes(dato.para_tasar),
    noSupo: !hola && typeof dato.no_supo === 'string' && dato.no_supo.trim() ? dato.no_supo.trim().slice(0, 200) : null,
    autoHablado: autoHablado ? [autoHablado.marca, autoHablado.modelo, autoHablado.anio].filter(Boolean).join(' ') : null,
    consulta: !hola && dato.consulta_a_maxi ? String(dato.consulta_a_maxi).slice(0, 400) : null,
    visita: esComentario ? null : /^\d{4}-\d{2}-\d{2}( \d{2}:\d{2})?$/.test(dato.visita ?? '') ? dato.visita
      : visitaDeRespaldo(partes.join(' ')),
    /* SI EL BOT CERRÓ UN DÍA Y NO LO ANOTÓ (9/12: "quedamos mañana entonces" y no
       quedó en la agenda). Viene del texto, no del modelo: a confirmar y sin pisar
       una visita de ese mismo día que ya esté anotada. */
    visitaRespaldo: !esComentario && !/^\d{4}-\d{2}-\d{2}( \d{2}:\d{2})?$/.test(dato.visita ?? '')
      && Boolean(visitaDeRespaldo(partes.join(' '))),
    visitaAuto: dato.visita_auto ? String(dato.visita_auto).slice(0, 120) : null,
    visitaNombre: dato.visita_nombre ? String(dato.visita_nombre).trim().slice(0, 80) : null,
    visitaCondiciones: dato.visita_condiciones ? String(dato.visita_condiciones).slice(0, 300) : null,
    visitaClaves: clavesDeVisita(dato.visita_claves),
    /* LA DE HOY LA CONFIRMA MAXI (Maxi, 14/11: "si quiere venir ese mismo
       día, ahí me consultás a mí"). Otro día con día y hora firmes queda
       agendada; si el bot dice que no está cerrada, también a confirmar. */
    visitaAConfirmar: String(dato.visita ?? '').slice(0, 10) === diaDeBsAs() || dato.visita_a_confirmar === true
      || !/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/.test(dato.visita ?? ''),
    busca: dato.busca ? String(dato.busca).slice(0, 160) : null,
    interesadoReservado: reservados.some((a) => a.id === dato.interesado_reservado) ? dato.interesado_reservado : null,
    conPosteo: Boolean(posteo),
    deQueAuto,
    esComentario,
    ultimo,
  };
}

/* ── LA FICHA DE UN AUTO, EN VEZ DE FOTOS SUELTAS ────────────────

   ASÍ LO HACE MAXI A MANO: no manda fotos, manda el link del auto en el
   garage. WhatsApp, Instagram y Messenger arman solos la vista previa con
   la portada, y desde ahí el cliente ve todas las fotos y los datos. */
async function fichaDe(env, autoId) {
  const auto = await env.DB.prepare(
    `SELECT id, marca, modelo, anio FROM autos WHERE id = ? AND estado = 'publicado'`
  ).bind(autoId).first();
  if (!auto) return null;
  return {
    titulo: [auto.marca, auto.modelo, auto.anio].filter(Boolean).join(' '),
    enlace: SITIO + enlaceDe(auto),
  };
}

/* ── MANDAR, POR CUALQUIERA DE LOS TRES ──────────────────────────

   UNA FUNCIÓN PARA LOS TRES CANALES. Lo que cambia es la dirección, la
   llave y la forma del pedido; quien llama no tiene que saber por dónde
   sale.

   CADA CANAL CON SU LLAVE, cargada con `wrangler secret put`:
   - WhatsApp: WHATSAPP_TOKEN (y el número en WHATSAPP_PHONE_ID).
   - Messenger: META_PAGE_TOKEN, el de la página de Facebook.
   - Instagram: META_IG_TOKEN, el que ya se usa.

   EL ERROR DE META VUELVE TAL CUAL: si se venció la ventana de 24 horas,
   si falta un permiso o si el token murió, lo dice con todas las letras,
   y eso es lo que tiene que leer el que está atendiendo. */
const GRAPH = 'https://graph.facebook.com/v23.0';

async function graphMandar(token, nombre, camino, cuerpo) {
  if (!token) throw new Error(`Falta cargar ${nombre} en Cloudflare`);
  const r = await fetch(GRAPH + camino, {
    method: 'POST',
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    body: JSON.stringify(cuerpo),
  });
  const dato = await r.json().catch(() => ({}));
  if (!r.ok) {
    /* QUIEN RECHAZO Y CON QUE TOKEN, en el mensaje mismo. Meta devuelve
       textos como "Authentication Error" a secas, que leidos en un log
       parecen un problema de la clave de Claude y mandan a buscar del
       lado equivocado. El nombre del secreto que fallo es lo que dice
       cual hay que renovar. */
    const e = new Error(
      `Meta rechazo el envio (${nombre}): ${dato?.error?.message || r.status}`);
    e.codigo = dato?.error?.code ?? null;
    e.deMeta = true;
    throw e;
  }
  return dato;
}

/* LAS OTRAS FORMAS DE ESCRIBIR UN CELULAR ARGENTINO.

   El número llega del webhook como 549 + área + línea, que es el
   correcto y el único que usa WhatsApp. Pero la lista de destinatarios
   del número de prueba no se compara contra ése: se compara contra cómo
   quedó anotado el número ahí, y Meta lo anota a su manera. A un número
   lo guardó sin el 9 (54 11 ...) y a otro con el viejo 15 adentro
   (54 11 15 ...), que es lo que arma su propia herramienta de envío.
   Cuando no coincide, rechaza con el código 131030 y nada más.

   Por eso, y SÓLO ante ese código, se reintenta con las otras formas.
   El 15 va después del área, y el área puede tener 2, 3 o 4 dígitos
   (11 en Buenos Aires, 351 en Córdoba, 2302 en General Villegas), así
   que se prueban los tres cortes en vez de adivinar uno.

   ESTO ES DEL NÚMERO DE PRUEBA Y SE VA CON ÉL. Un número de producción
   no tiene lista de destinatarios, así que el 131030 no existe y este
   reintento nunca corre. Cualquier otro error sube tal cual. */
const OTRAS_FORMAS = (n) => {
  if (!/^549\d{10}$/.test(n)) return [];
  const resto = n.slice(3);
  return ['54' + resto,
          ...[2, 3, 4].map((a) => '54' + resto.slice(0, a) + '15' + resto.slice(a))];
};

/* EL ID DEL COMENTARIO NO ES EL ID DEL CHAT, y en Facebook eso importa.

   En Instagram el que comenta y el que escribe por privado son el mismo
   id, así que desde el primer comentario la conversación ya es la
   correcta. En Facebook no: el aviso del comentario trae un id y
   Messenger usa otro (el PSID). Si no se emparejan, cuando la persona
   conteste el privado se abre una conversación NUEVA: el bot la lee
   como a un desconocido —sin saber por qué auto venía— y el freno de
   "un privado por publicación" deja de contar.

   LA RESPUESTA PRIVADA ES EL ÚNICO MOMENTO EN QUE META DICE LOS DOS.
   Se manda contra el comentario y contesta con el `recipient_id`, que
   es el del privado. Ahí, y sólo ahí, se puede corregir.

   SI YA HAY OTRA CONVERSACIÓN CON ESE PSID, NO SE TOCA NADA. Unirlas
   sería fusionar dos charlas a ciegas, que es peor que tener dos: se
   deja como está y se sigue. */
async function emparejarConElPrivado(env, chat, psid) {
  if (!psid || !chat?.id || String(psid) === String(chat.externo_id)) return;
  const otra = await env.DB.prepare(
    `SELECT id FROM conversaciones WHERE canal = 'messenger' AND externo_id = ?`
  ).bind(String(psid)).first();
  if (otra?.id) return;
  await env.DB.prepare('UPDATE conversaciones SET externo_id = ? WHERE id = ?')
    .bind(String(psid), chat.id).run();
  chat.externo_id = String(psid);
}

/* `comentarioId`: la respuesta privada a un comentario, en Instagram y
   en Facebook. A alguien que nunca nos escribió no se le puede abrir un
   privado; la respuesta privada a su comentario es la única puerta,
   dura 7 días y se usa UNA sola vez. */
async function mandarUno(env, chat, texto, { comentarioId = null } = {}) {
  if (chat.canal === 'whatsapp') {
    /* `preview_url` es lo que hace que un link salga con su foto. */
    /* LA UBICACIÓN, COMO UBICACIÓN DE WHATSAPP: el pin en el mapa con el
       nombre y la dirección, que se toca y abre el mapa. Un link suelto
       salía sin vista previa (Maxi, 28/10). */
    const foto = fotoDelMensaje(texto);
    const video = videoDelMensaje(texto);
    const contenido = texto === UBICACION
      ? { type: 'location', location: UBICACION_WHATSAPP }
      : foto
      ? { type: 'image', image: { link: foto } }
      : video
      ? { type: 'video', video: { link: video } }
      : { type: 'text', text: { body: texto, preview_url: true } };
    const mandarA = (to) => graphMandar(env.WHATSAPP_TOKEN, 'WHATSAPP_TOKEN',
      `/${env.WHATSAPP_PHONE_ID}/messages`, {
        messaging_product: 'whatsapp',
        to,
        ...contenido,
      });
    /* LOS ULTIMOS CUATRO DIGITOS Y NADA MAS. Un telefono entero es un
       dato personal y no va al log, pero sin saber a quien se intento
       no hay forma de diagnosticar un rechazo. Cuatro digitos alcanzan
       para reconocerlo y no identifican a nadie. */
    const cola = (n) => "..." + String(n).slice(-4);

    const formas = [chat.externo_id, ...OTRAS_FORMAS(chat.externo_id)];
    let r = null;
    let rechazo = null;
    for (const forma of formas) {
      try {
        r = await mandarA(forma);
        rechazo = null;
        break;
      } catch (e) {
        /* Cualquier cosa que no sea "ese numero no esta en la lista"
           sube ya mismo: reintentar un token vencido o una ventana
           cerrada con otro formato no arregla nada y tapa el motivo. */
        if (e.codigo !== 131030) {
          e.message += " [a " + cola(forma) + ", desde " + env.WHATSAPP_PHONE_ID + "]";
          throw e;
        }
        rechazo = e;
      }
    }
    if (rechazo) {
      rechazo.message += " [a " + cola(chat.externo_id) + ", desde " + env.WHATSAPP_PHONE_ID
        + ": ninguna de las " + formas.length + " formas esta en la lista de destinatarios]";
      throw rechazo;
    }
    return r?.messages?.[0]?.id ?? null;
  }

  if (chat.canal === 'messenger') {
    /* A UN COMENTARIO SE LE CONTESTA CONTRA EL COMENTARIO, no contra la
       persona: `recipient` lleva el id del comentario y no el del chat.
       Va sin `messaging_type` porque no es la respuesta a un mensaje
       —no hay ninguno— sino la puerta que abre el propio comentario, y
       es la forma que documenta Meta para esto. */
    /* CON EL TOKEN DE LA PÁGINA Y NO CON EL DEL USUARIO DEL SISTEMA: el
       envío es una de las cosas que la página no acepta del otro (ver
       `fbComoPagina`). */
    const cuerpoFb = (conEtiqueta) => JSON.stringify(comentarioId
      ? { recipient: { comment_id: comentarioId }, message: { text: texto } }
      : conEtiqueta
      ? { recipient: { id: chat.externo_id }, messaging_type: 'MESSAGE_TAG', tag: 'HUMAN_AGENT', message: comoMensajeDeMeta(texto) }
      : { recipient: { id: chat.externo_id }, messaging_type: 'RESPONSE', message: comoMensajeDeMeta(texto) });
    let r;
    try {
      r = await (comentarioId ? fbComoPagina : fbPrivado)(env, `/${LA_PAGINA(env)}/messages`, { method: 'POST', body: cuerpoFb(false) });
    } catch (e) {
      /* PASADAS LAS 24 H, UNA PERSONA DEL EQUIPO PUEDE ESCRIBIR HASTA 7 DÍAS (etiqueta
         HUMAN_AGENT de Meta). Sólo para lo que manda el equipo desde el panel (Maxi, 19/11:
         la confirmación de la visita de Richard no salía). */
      if (!chat.etiquetaHumana || comentarioId || !/allowed window/i.test(String(e?.message))) throw e;
      r = await fbPrivado(env, `/${LA_PAGINA(env)}/messages`, { method: 'POST', body: cuerpoFb(true) });
    }
    if (comentarioId) {
      await emparejarConElPrivado(env, chat, r?.recipient_id)
        .catch((e) => console.error('No se pudo emparejar el comentario con el privado:', e?.message ?? e));
    }
    return r?.message_id ?? null;
  }

  if (chat.canal === 'instagram') {
    const cuerpoIg = (conEtiqueta) => JSON.stringify({
      recipient: comentarioId ? { comment_id: comentarioId } : { id: chat.externo_id },
      message: comentarioId ? { text: texto } : comoMensajeDeMeta(texto),
      ...(conEtiqueta ? { messaging_type: 'MESSAGE_TAG', tag: 'HUMAN_AGENT' } : {}),
    });
    let r;
    try {
      r = await igLlamar(env, '/me/messages', { method: 'POST', body: cuerpoIg(false) });
    } catch (e) {
      /* Igual que en Messenger: el equipo puede escribir hasta 7 días con HUMAN_AGENT. */
      if (!chat.etiquetaHumana || comentarioId || !/allowed window/i.test(String(e?.message))) throw e;
      r = await igLlamar(env, '/me/messages', { method: 'POST', body: cuerpoIg(true) });
    }
    return r?.message_id ?? null;
  }

  throw new Error('No sé mandar por ese canal');
}

/* EN PARTES Y CON PAUSAS, COMO ESCRIBE UNA PERSONA.
   ══════════════════════════════════════════════════════════════════

   Así lo pidió Maxi: una respuesta sale en varios mensajes, con diez
   segundos entre uno y otro. Si va el link de un auto, entra antes de la
   última parte, y después del link se espera un poco más para que el
   chat termine de mostrar la foto:

     Hola, cómo estás? Qué bueno que te interesó la GLA. Es una ...
        10 s
     Está impecable, sin un detalle por afuera ni adentro.
        10 s
     https://www.mannaselected.com.ar/auto/...

   EL LINK NO SE REPITE: si ya se mandó en esta conversación, no vuelve a
   salir. Repetirlo es justo lo que delata a un robot.

   LA PRIMERA PARTE SALE EN EL MOMENTO y el resto queda en la cola de
   envíos de esa conversación (la clase `Envios`, abajo). Así un error de
   Meta se ve enseguida en el panel, y las pausas no dependen de que
   nadie espere: Cloudflare no deja que una tarea suelta siga más de
   treinta segundos. */
/* MÁS PAUSA Y NUNCA LA MISMA (Maxi, 29/10: "manejá más pausas"). Una
   persona no escribe a intervalos exactos: entre 14 y 22 segundos entre
   mensajes, y más después del link (24 a 32 s): WhatsApp tarda en armar la
   vista previa con la foto, y lo que sigue no puede taparla (Maxi, 29/10). */
/* EL LINK DE LA FICHA SALE PRESENTADO, en el mismo mensaje, con la frase
   que usa Maxi (29/10). La vista previa con la foto se arma igual, abajo
   del texto. */
/* EN INSTAGRAM Y MESSENGER VA EL LINK SOLO (Maxi, 31/10): ahí la vista
   previa sale como una burbuja aparte y el texto con el link como otra, y
   se veía el link dos veces. Con el link solo queda la tarjeta con la foto. */
/* En Instagram y Messenger el link va solo, para que se vea la foto, y la frase
   en el mensaje anterior. En WhatsApp, juntos. */
/* PRIMERO EL LINK, SOLO, Y DESPUÉS LA FRASE EN OTRO MENSAJE (Maxi, 10/11:
   "Primero el link, después el mensaje. En un mensaje diferente"). Así la
   vista previa con la foto es lo primero que ve, en los tres canales. */
const FRASE_DEL_LINK = 'Te mando el link con más fotos y un poco más de info, para que lo vayas viendo.';
const conPresentacion = (link, _canal = 'whatsapp', idioma = 'es') => {
  if (!link) return [];
  return [link, enIdioma(idioma)?.link ?? FRASE_DEL_LINK];
};

/* SI PIDE FOTOS, VAN FOTOS (Maxi, 13/11: "si te preguntan si tenés fotos,
   no le digas solamente esto. Mandale fotos... 4 o 5 fotos y también el
   link"). Antes del link salen las primeras fotos del auto del panel web,
   cada una como imagen. En la base quedan como "[foto] dirección", que es
   lo que reconoce `mandarUno` para mandarla como imagen y no como texto. */
const FOTOS_A_MANDAR = 5;
const MARCA_DE_FOTO = '[foto] ';
const MARCA_DE_VIDEO = '[video] ';
const fotoDelMensaje = (texto) => {
  const m = String(texto ?? '').match(/^\[foto\] (https:\/\/\S+)$/);
  return m ? m[1] : null;
};
/* Un video se guarda como "[video] dirección" y sale como video (Maxi, 29/11:
   mandarle a un cliente el video producto del 325i). */
const videoDelMensaje = (texto) => {
  const m = String(texto ?? '').match(/^\[video\] (https:\/\/\S+)$/);
  return m ? m[1] : null;
};
const comoMensajeDeMeta = (texto) => {
  const foto = fotoDelMensaje(texto);
  const video = videoDelMensaje(texto);
  return foto ? { attachment: { type: 'image', payload: { url: foto } } }
    : video ? { attachment: { type: 'video', payload: { url: video } } }
    : { text: texto };
};
/* Sólo JPG: WhatsApp no acepta WebP como imagen. Las fotos que se suben
   desde el panel ya traen su JPG de 800 px (`-og.jpg`); las viejas que no
   lo tienen se saltean. */
/* Las fotos de la Ranger están en un auto en borrador del panel (marca Ford, modelo
   Ranger): no sale en el sitio, pero sus fotos se sirven igual. */
const RANGER_DISPONIBLE = false; /* Vendida el 28/11 (Maxi). */
async function fotosDeLaRanger(env, chat) {
  const c = await env.DB.prepare('SELECT humano, anuncio FROM conversaciones WHERE id = ?').bind(chat.id).first();
  if (!c || c.humano) return;
  const { results: ms } = await env.DB.prepare(
    `SELECT direccion, tipo, texto FROM mensajes WHERE conversacion_id = ? ORDER BY creado, id`
  ).bind(chat.id).all();
  const todo = (ms ?? []).map((m) => m.texto ?? '').join(' ');
  if (!/ranger/i.test(`${c.anuncio ?? ''} ${todo}`)) return;
  const ya = await leerEstado(env, 'ranger_fotos');
  const mandadas = ya?.valor ?? {};
  if (mandadas[chat.id]) return;
  const auto = await env.DB.prepare(
    `SELECT id FROM autos WHERE marca LIKE 'Ford%' AND modelo LIKE 'Ranger%' AND estado = 'borrador' ORDER BY id DESC LIMIT 1`
  ).first();
  if (!auto) return;
  /* Si ya le salieron (desde el panel o a mano), no se repiten. */
  if ((ms ?? []).some((m) => m.direccion === 'saliente' && String(m.texto ?? '').includes(`/fotos/autos/${auto.id}/`))) return;
  const { results: fs } = await env.DB.prepare(
    'SELECT clave FROM fotos WHERE auto_id = ? ORDER BY orden, id LIMIT 4').bind(auto.id).all();
  const fotos = [];
  for (const { clave } of fs ?? []) {
    const hay = await env.FOTOS.head(`${clave}-og.jpg`).catch(() => null);
    if (hay) fotos.push(`${MARCA_DE_FOTO}${SITIO}/fotos/${clave}-og.jpg`);
  }
  if (!fotos.length) return;
  mandadas[chat.id] = new Date().toISOString();
  await guardarEstado(env, 'ranger_fotos', Object.fromEntries(Object.entries(mandadas).slice(-500)));
  for (const f of fotos) {
    await new Promise((listo) => setTimeout(listo, PAUSA_ENTRE_FOTOS));
    const id = await mandarUno(env, chat, f);
    await guardarSaliente(env, chat.id, f, 'ia', id);
  }
  const dijo = (ms ?? []).filter((m) => m.direccion === 'entrante').map((m) => m.texto ?? '').join(' ');
  if (/permuta|entregar|tengo (un|una)|mi auto|mi camioneta|compra directa|contado|efectivo|en mano/i.test(dijo)) return;
  await new Promise((listo) => setTimeout(listo, PAUSA_ENTRE_FOTOS));
  const pregunta = 'La estás evaluando para compra directa o tenés un vehículo para entregar?';
  const id = await mandarUno(env, chat, pregunta);
  await guardarSaliente(env, chat.id, pregunta, 'ia', id);
}

/* De qué auto nuestro habla la charla, cuando el modelo no lo dijo: por el anuncio o
   por la marca o el modelo que escribió. Sólo si hay uno solo que encaje. */
function autoDeLaCharla(autos, mensajes, anuncio) {
  /* Sólo título y texto: los links de la imagen traen números que parecen modelos. */
  const dicho = `${anuncio?.titulo ?? ''} ${anuncio?.texto ?? ''} ${(mensajes ?? []).filter((m) => m.direccion === 'entrante')
    .map((m) => m.texto ?? '').join(' ')}`.toLowerCase();
  const enStock = (autos ?? []).filter((a) => a.estado === undefined || a.estado === 'publicado');
  const porModelo = enStock.filter((a) => String(a.modelo ?? '').toLowerCase().split(/\s+/)
    .some((w) => w.length >= 3 && /\d/.test(w) && dicho.includes(w)));
  if (porModelo.length === 1) return porModelo[0];
  const porMarca = enStock.filter((a) => a.marca && dicho.includes(String(a.marca).toLowerCase()));
  return porMarca.length === 1 ? porMarca[0] : null;
}

/* EL INTERIOR (4/12): en el panel las fotos van por fuera, adentro y al final motor y
   baúl, así que las del interior son las del medio (del 40% al 80% del orden). Salen
   repartidas en ese tramo, no las primeras cinco seguidas. */
async function fotosDelAuto(env, autoId, { interior = false } = {}) {
  const { results: todas } = await env.DB.prepare(
    `SELECT f.clave FROM fotos f JOIN autos a ON a.id = f.auto_id
      WHERE f.auto_id = ? AND a.estado = 'publicado' ORDER BY f.orden, f.id`
  ).bind(autoId).all();
  let results = (todas ?? []).slice(0, 12);
  if (interior && (todas ?? []).length >= 10) {
    const n = todas.length, desde = Math.floor(n * 0.4), hasta = Math.ceil(n * 0.8);
    const tramo = todas.slice(desde, hasta);
    const paso = Math.max(1, tramo.length / (FOTOS_A_MANDAR + 1));
    results = [...new Set(Array.from({ length: FOTOS_A_MANDAR + 3 }, (_, i) => tramo[Math.min(tramo.length - 1, Math.floor(i * paso))]))];
  }
  const fotos = [];
  for (const { clave } of results ?? []) {
    if (fotos.length >= FOTOS_A_MANDAR) break;
    const hay = await env.FOTOS.head(`${clave}-og.jpg`).catch(() => null);
    if (hay) fotos.push(`${MARCA_DE_FOTO}${SITIO}/fotos/${clave}-og.jpg`);
  }
  return fotos;
}

const PAUSA_ENTRE_PARTES = 14000;
const PAUSA_ENTRE_FOTOS = 2500;
const PAUSA_TRAS_EL_LINK = 24000;
const conVaivén = (ms) => ms + Math.floor(Math.random() * 8000);

/* LA UBICACIÓN ES UN MENSAJE FIJO, NO LO ESCRIBE EL BOT. Así la mandan en
   los chats: la dirección y el link, solos, que el chat muestra con su
   vista previa. El link es el de la ficha de Manna Selected en Google
   (con el nombre, las fotos y las reseñas), no el de la dirección suelta:
   lo pasó Maxi el 28/10. Escrita por el bot salía pegada a otra frase, y sin el
   mapa. El bot sólo dice que va (`ubicacion: true`). */
const UBICACION = 'Manna Selected · Pje. Lanín 154, Barracas\nhttps://www.google.com/maps?cid=11593578828243501902';

/* En WhatsApp no va el texto de arriba: va una ubicación de verdad (ver
   mandarUno). El texto queda igual en la base, que es lo que se mira para
   no mandarla dos veces. En Instagram y Messenger, que no tienen
   ubicación, va el texto: el link es la ficha de Manna Selected en Google
   Maps (el `cid` sale de la ficha de Google del negocio). */
const UBICACION_WHATSAPP = {
  latitude: -34.6405727,
  longitude: -58.3792391,
  name: 'Manna Selected',
  address: 'Pje. Lanín 154, Barracas, CABA',
};

/* A WHATSAPP, CUANDO SE PASA A UNA PERSONA DESDE INSTAGRAM O MESSENGER.
   Maxi sigue las charlas por WhatsApp (28/10). El bot le dice con
   amabilidad que sigan por ahí, y el link va fijo, en su propio mensaje:
   es el mismo número del botón del sitio (public/wa.js). */
const A_WHATSAPP = 'https://wa.me/5491176703813';

/* EL ORDEN DE LOS MENSAJES: lo que se cuenta, después lo fijo (el link
   del auto, la ubicación) y al final la pregunta, si la última parte es
   una. Lo fijo se espera un poco más, para que se vea la vista previa. */
function armarTextos(partes, fijos) {
  const textos = [...partes];
  /* Lo último que le pedimos queda al final, también si no termina en "?". */
  const termina = textos.length > 1 && textos[textos.length - 1].includes('?');
  textos.splice(termina ? textos.length - 1 : textos.length, 0, ...fijos);
  return textos;
}

async function linkSinRepetir(env, chatId, autoId) {
  const ficha = autoId ? await fichaDe(env, autoId) : null;
  if (!ficha) return null;
  /* `instr` Y NO `LIKE`. Con LIKE, D1 cortaba la consulta entera con
     "LIKE or GLOB pattern too complex" y el bot se quedaba mudo a mitad
     de una charla: contestaba el primer mensaje y el segundo no, sin
     que se viera nada raro del lado del cliente.

     Y aunque no fallara, LIKE es el metodo equivocado: lee el `%` y el
     `_` que haya dentro de la direccion como comodines, asi que un auto
     podria dar por repetido el link de otro. `instr` busca el texto tal
     cual, no interpreta nada y no tiene limite de patron. */
  const yaEsta = await env.DB.prepare(
    `SELECT 1 FROM mensajes WHERE conversacion_id = ? AND direccion = 'saliente'
        AND texto IS NOT NULL AND instr(texto, ?) > 0 LIMIT 1`
  ).bind(chatId, ficha.enlace).first();
  return yaEsta ? null : ficha.enlace;
}

/* LA UBICACIÓN SALE SIEMPRE QUE SE PIDE, aunque ya se haya mandado.
   Antes se bloqueaba la segunda vez y se le dejaba al bot decir "te la
   mandamos más arriba". El 28/10 lo dijo sin haberla mandado nunca, y el
   cliente —que además había borrado el chat— se enojó con razón. Si la
   pide, la necesita: va de nuevo. */
async function ubicacionSinRepetir(_env, _chatId, ubicacion) {
  return ubicacion ? UBICACION : null;
}

async function mandarRespuesta(env, chat, {
  partes, autoId = null, ubicacion = false, aWhatsapp = false, autor, idioma = 'es',
}) {
  /* NI "¿" NI "¡" DE APERTURA, EN NINGÚN CANAL (Maxi, 14/11: "no se
     utiliza acá para hablar por teléfono, se usa solo el que cierra").
     También lo que sale a mano desde el panel. */
  partes = (partes ?? []).map((t) => String(t).replace(/[¿¡]/g, '').replace(/[ \t]{2,}/g, ' ').trim()).filter(Boolean);
  /* EL BOT NO SE DESPIDE NUNCA (Maxi, 1/12, caso Nito: "Que tengas buenas noches!" a
     las 15:26). Ni buen día, ni buenas tardes, ni buenas noches, ni hasta mañana, ni
     buen fin de semana, ni nada de eso. Y sin dos puntos también en el primer mensaje
     (antes el filtro de la cola dejaba pasar el primero). */
  if (autor === 'ia') {
    partes = partes.map((t) => /^\[(foto|video)\] /.test(t) ? t : limpiarIA(t)
    ).filter((t) => t && !/^[,.!?\s]*$/.test(t));
    /* LAS FOTOS DE SU AUTO SE PIDEN UNA VEZ POR DÍA (Maxi, 4/12, Pablo …2214). Si en las
       últimas 20 horas ya se las pedimos, no se le vuelven a pedir: al otro día sale el
       recordatorio solo (recordarFotosAlOtroDia). */
    if (partes.some((t) => PIDE_FOTOS_DE_SU_AUTO.test(t) || /necesit\w+ fotos/i.test(t))) {
      const { results: antes } = await env.DB.prepare(
        `SELECT texto FROM mensajes WHERE conversacion_id = ? AND direccion = 'saliente'
            AND creado > datetime('now','-20 hours') ORDER BY id DESC LIMIT 30`
      ).bind(chat.id).all();
      if ((antes ?? []).some((m) => PIDE_FOTOS_DE_SU_AUTO.test(String(m.texto ?? '')))) {
        partes = partes.map((t) => t.replace(/[^.!?\n]*(ten[eé]s (alguna[s]? )?fotos|mand[aá](me|nos)? (unas |las |algunas )?fotos|pas[aá](me|nos) (unas |las |algunas )?fotos|necesit\w+ (unas |las |algunas )?fotos|las que tengas)[^.!?\n]*[.!?]?/gi, '').trim())
          .filter((t) => t && !/^[,.!?\s]*$/.test(t));
      }
    }
    /* "CON ESTO YA TENEMOS TODO." ES LO ÚLTIMO (Maxi, 3/12, Sergio …2339: después
       salió "Cuándo pensás viajar a Buenos Aires?" y sobraba, "la conversación
       terminaba perfecto antes de esa pregunta"). Nada después, ni en el mismo
       mensaje ni en los siguientes. */
    const cierra = partes.findIndex((t) => /con esto ya tenemos todo/i.test(t));
    if (cierra >= 0) {
      const t = partes[cierra];
      const fin = t.search(/con esto ya tenemos todo/i);
      partes = [...partes.slice(0, cierra), (t.slice(0, fin) + 'Con esto ya tenemos todo.').trim()];
    }
  }
  /* NUNCA DOS VECES LO MISMO A LA MISMA PERSONA (Maxi, 16/11: "es la
     última vez que respondés dos veces lo mismo... lo tenés prohibido").
     Una parte igual (sin mayúsculas, signos ni espacios) a algo que ya le
     mandamos en las últimas 12 horas no sale. Si no queda nada, no sale nada. */
  if (autor === 'ia') {
    const plano = (t) => String(t ?? '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, ' ').trim();
    const { results: dichos } = await env.DB.prepare(
      `SELECT texto FROM mensajes WHERE conversacion_id = ? AND direccion = 'saliente'
          AND creado > datetime('now','-12 hours') ORDER BY id DESC LIMIT 30`
    ).bind(chat.id).all();
    const ya = new Set((dichos ?? []).map((m) => plano(m.texto)).filter(Boolean));
    partes = partes.filter((t) => !ya.has(plano(t)));
    /* TAMPOCO LO MISMO CON OTRAS PALABRAS (Maxi, 17/11, fa.salgadoo en
       Instagram: "ese Fiat 500C ya se vendió, qué estás buscando" y al minuto
       "ese 500C ya se vendió, qué auto estás buscando"). Cada oración de 3
       palabras o más que se parece mucho (60% de las palabras en común) a una
       que ya le mandamos en las últimas 12 horas, se saca. */
    const oraciones = (t) => String(t ?? '').split(/(?<=[.!?])\s+|\n+/).map((o) => o.trim()).filter(Boolean);
    const palabras = (o) => new Set(plano(o).split(' ').filter(Boolean));
    const previas = (dichos ?? []).flatMap((m) => oraciones(m.texto)).map(palabras).filter((w) => w.size >= 3);
    const repetida = (o) => {
      const w = palabras(o);
      if (w.size < 3) return false;
      return previas.some((p) => {
        let comunes = 0;
        for (const x of w) if (p.has(x)) comunes++;
        return comunes / (w.size + p.size - comunes) >= 0.6;
      });
    };
    /* Sólo se tocan las partes que tienen algo repetido, y se saca la oración sin juntar los
       renglones (19/11: la lista del día le llegó a Maxi toda pegada en un renglón). */
    partes = partes.map((t) => {
      const sacar = oraciones(t).filter((o) => repetida(o));
      if (!sacar.length) return t;
      let queda = t;
      for (const o of sacar) queda = queda.replace(o, '');
      return queda.replace(/[ \t]{2,}/g, ' ').replace(/\n{3,}/g, '\n\n').trim();
    }).filter(Boolean);
    if (!partes.length && !autoId && !ubicacion) return { partes: 0 };
  }
  /* EN INSTAGRAM NO SE PREGUNTA EL NOMBRE (Maxi, 16/11: "tenés prohibido
     preguntar el nombre si su nombre está en su perfil"): el perfil siempre
     tiene un nombre o un usuario. Se saca la pregunta aunque el bot la escriba. */
  /* EN INSTAGRAM EL NOMBRE NO SE PREGUNTA NUNCA (Maxi 16/11 y 24/11, a los gritos:
     a Ana Bauer, que tiene el nombre en el perfil, el bot le preguntó "cómo es tu
     nombre?" al contestarle un comentario). Sin nombre real se saluda sin nombre. */
  if (autor === 'ia' && chat.canal === 'instagram') {
    const sinNombre = partes.map((t) => {
      const sin = t.replace(/[^.!?]*c[oó]mo (es tu nombre|te llam[aá]s)[^.!?]*\?\s*/gi, '').trim();
      return sin !== t.trim() && /^hola/i.test(t.trim()) && !/^hola/i.test(sin) ? `Hola! ${sin}`.trim() : sin;
    }).filter(Boolean);
    if (sinNombre.length) partes = sinNombre;
  }
  /* LA PREGUNTA DEL DÍA Y LA HORA NO SE REPITE ATRÁS DE OTRA (Maxi, 16/11:
     "le preguntás con distintas palabras lo mismo... queda mal"). Si en las
     últimas 2 horas ya le preguntamos qué día o a qué hora viene, esa
     pregunta se saca de esta respuesta (lo demás sale igual). */
  const preguntaDia = /qu[eé] d[ií]a|a qu[eé] hora/i;
  if (autor === 'ia' && partes.some((t) => preguntaDia.test(t))) {
    const { results: antes } = await env.DB.prepare(
      `SELECT texto FROM mensajes WHERE conversacion_id = ? AND direccion = 'saliente'
          AND creado > datetime('now','-2 hours') ORDER BY id DESC LIMIT 4`
    ).bind(chat.id).all();
    if ((antes ?? []).some((m) => preguntaDia.test(String(m.texto ?? '')))) {
      const sin = partes.map((t) => t.replace(/[^.!?]*(qu[eé] d[ií]a|a qu[eé] hora)[^.!?]*\?\s*(Así te esperamos\.?)?/gi, '').trim()).filter(Boolean);
      if (sin.length) partes = sin;
    }
  }
  /* Si pidió la dirección, primero va lo que pidió y después el link. */
  const link = await linkSinRepetir(env, chat.id, autoId);
  /* SI PIDE FOTOS (Maxi, 29/11): la primera vez, el link (que tiene todas). Si
     ya tiene el link, el video producto del auto con "Te mando un video!" y
     que en el link tiene muchas más fotos. Si el auto no tiene video o ya se
     lo mandamos, salen sus primeras fotos (que nunca quede un "Sí, claro!" sin
     nada, caso 7286). */
  let fotos = [];
  /* PIDE FOTOS, SE LE MANDAN FOTOS (Maxi, 4/12: "Te pide fotos del interior, le mandás
     fotos del interior"). Aunque el link salga en esta misma respuesta: primero las
     fotos y después el link. Si pide el interior, salen fotos del interior y no el video. */
  if (autoId) {
    /* También acá, todo lo que escribió de un tirón (caso Fernando, 9/12). */
    const { results: susUltimos } = await env.DB.prepare(
      `SELECT direccion, texto FROM mensajes WHERE conversacion_id = ? ORDER BY id DESC LIMIT 12`
    ).bind(chat.id).all();
    const hasta = (susUltimos ?? []).findIndex((m) => m.direccion === 'saliente');
    const ultimoDel = (susUltimos ?? []).slice(0, hasta < 0 ? undefined : hasta).map((m) => String(m.texto ?? '')).join(' ');
    const pidio = /foto|video|imagen|im[aá]gen/i.test(String(ultimoDel));
    const interior = /interior|adentro|tapizado|butaca|asiento|tablero|habit[aá]culo/i.test(String(ultimoDel));
    if (pidio && (interior || !link)) {
      const yaMandado = async (t) => Boolean(await env.DB.prepare(
        `SELECT 1 FROM mensajes WHERE conversacion_id = ? AND direccion = 'saliente'
            AND texto IS NOT NULL AND instr(texto, ?) > 0 LIMIT 1`
      ).bind(chat.id, t).first());
      const v = (await env.DB.prepare(
        `SELECT video_clave FROM rt_campanas WHERE auto_id = ? AND video_clave IS NOT NULL ORDER BY id DESC LIMIT 1`
      ).bind(autoId).first().catch(() => null))?.video_clave;
      const video = v ? `${MARCA_DE_VIDEO}${SITIO}/fotos/${v}` : null;
      if (video && !interior && !(await yaMandado(video))) {
        fotos = ['Te mando un video!', video, 'Y en el link que te pasé tenés muchas más fotos.'];
      } else {
        const fs = await fotosDelAuto(env, autoId, { interior });
        if (fs.length && !(await yaMandado(fs[0]))) fotos = fs;
      }
    }
  }
  const fijos = [
    await ubicacionSinRepetir(env, chat.id, ubicacion),
    ...fotos,
    ...conPresentacion(link, chat.canal, idioma),
    aWhatsapp && chat.canal !== 'whatsapp' ? A_WHATSAPP : null,
  ].filter(Boolean);

  /* SIN PREGUNTA AL FINAL (Maxi, 18/12: "esa pregunta ... no la hagas más"). Ya no se
     cierra con "Qué te pareció?". Si la respuesta trae el link, también se saca la
     pregunta de compra directa o entrega. Si el link sale más tarde (a los 4 minutos),
     la pregunta se saca de esta respuesta y no sale después. */
  const esLaPregunta = /[^.!?\n]*(compra directa[^?]*|qu[eé] te pare(ci[oó]|ce)\s*)\?/i;
  const esQueTePareci = /[^.!?\n]*qu[eé] te pare(ci[oó]|ce)\s*\?/i;
  if (autor === 'ia') {
    partes = partes.map((t) => t.replace(link ? esLaPregunta : esQueTePareci, '').trim()).filter(Boolean);
    if (!partes.length && !fijos.length) return { partes: 0 };
  }
  const autoDelLink = autor === 'ia' && !link && !autosDeLosLinks(partes).length
    ? await autoParaLinkYPregunta(env, chat, partes[0] ?? '') : null;
  if (autoDelLink) {
    const conPregunta = partes.findIndex((t) => esLaPregunta.test(t));
    if (conPregunta >= 0) {
      const sin = partes.map((t, n) => n === conPregunta ? t.replace(esLaPregunta, '').trim() : t).filter(Boolean);
      if (sin.length) partes = sin;
    }
  }
  /* El plan: qué sale y cuánto se espera ANTES de cada cosa. */
  const textos = armarTextos(partes, fijos);
  await anotarConsulta(env, chat, autosDeLosLinks(textos));
  const pasos = textos.map((texto, n) => ({
    texto,
    espera: n === 0 ? 0
      : fotoDelMensaje(texto) && fotoDelMensaje(textos[n - 1]) ? PAUSA_ENTRE_FOTOS
      : conVaivén(/https?:\/\//.test(textos[n - 1]) && !fotoDelMensaje(textos[n - 1]) ? PAUSA_TRAS_EL_LINK : PAUSA_ENTRE_PARTES),
  }));

  const [primero, ...resto] = pasos;
  const id = await mandarUno(env, chat, primero.texto);
  await guardarSaliente(env, chat.id, primero.texto, autor, id);

  if (resto.length) {
    /* Hasta qué mensaje del cliente se tuvo en cuenta: si después llega
       otro, lo que falta de esta respuesta ya no corresponde. */
    const visto = (await env.DB.prepare(
      `SELECT COALESCE(MAX(id), 0) AS n FROM mensajes
        WHERE conversacion_id = ? AND direccion = 'entrante'`
    ).bind(chat.id).first())?.n ?? 0;
    /* Si el chat ya estaba en manos de una persona al encolar —porque
       esta misma respuesta lo pasó—, lo que falta sale igual: es parte de
       lo que el bot decidió decir. Se corta sólo si alguien lo toma
       después. */
    const humanoAntes = (await env.DB.prepare('SELECT humano FROM conversaciones WHERE id = ?')
      .bind(chat.id).first())?.humano ? 1 : 0;
    const cola = env.ENVIOS.get(env.ENVIOS.idFromName(String(chat.id)));
    await cola.encolar({ id: chat.id, canal: chat.canal, externo_id: chat.externo_id },
      resto, autor, visto, humanoAntes);
  }
  if (autoDelLink) {
    try { await programarLinkYPregunta(env, chat, autoDelLink); }
    catch (e) { console.error('No se pudo programar el link:', e?.message ?? e); }
  }
  return { partes: pasos.length };
}

/* EL LINK A LOS 4 MINUTOS Y LA PREGUNTA (Maxi, 26/11: "vos le das la
   respuesta corta, a los 4 minutos le mandás el link"). Después del link no va
   ninguna pregunta (Maxi, 18/12). Va en su propia cola (`seguir-`),
   así una respuesta nueva del bot no la pisa; y si el cliente escribe en
   esos 4 minutos, no sale: lo que dijo lo contesta el bot. Una sola vez por
   chat, sólo si todavía no le mandamos el link de ningún auto y si lo que
   le contestamos nombra un solo auto publicado. */
const ESPERA_LINK_Y_PREGUNTA = 4 * 60 * 1000;
export function esQuejaDePrecio(texto) {
  const t = String(texto ?? '').toLowerCase();
  return /dubai|en pedo|re caro|muy caro|qué caro|que caro|carisimo|carísimo|no lo vale|una locura|un robo|chorros|flasharon|deliran|delirio/.test(t)
    || (/precio|usd|lucas|palos|mil/.test(t) && /🤣|😂|jaja|jsjs|caro/.test(t));
}

async function autoNombradoEnLaCharla(env, chatId, loQueVaASalir = '') {
  const { results: dichos } = await env.DB.prepare(
    `SELECT texto FROM mensajes WHERE conversacion_id = ? AND direccion = 'saliente' AND autor = 'ia'
      ORDER BY creado DESC, id DESC LIMIT 4`
  ).bind(chatId).all();
  const charla = [loQueVaASalir, ...(dichos ?? []).map((m) => String(m.texto ?? ''))].join(' ').toLowerCase();
  const { results: autos } = await env.DB.prepare(
    `SELECT id, marca, modelo, anio FROM autos WHERE estado = 'publicado'`
  ).all();
  const nombrados = (autos ?? []).filter((a) => {
    return nombraAuto(charla, a);
  });
  return nombrados.length === 1 ? nombrados[0] : null;
}

/* El auto cuyo link sale a los 4 minutos, o null si no va. No guarda nada. */
async function autoParaLinkYPregunta(env, chat, loQueVaASalir = '') {
  if (!['whatsapp', 'instagram'].includes(chat.canal)) return null;
  const conv = await env.DB.prepare('SELECT humano FROM conversaciones WHERE id = ?').bind(chat.id).first();
  if (!conv || conv.humano) return null;
  const yaLink = await env.DB.prepare(
    `SELECT 1 FROM mensajes WHERE conversacion_id = ? AND direccion = 'saliente'
        AND instr(COALESCE(texto,''), 'mannaselected.com.ar/auto/') > 0 LIMIT 1`
  ).bind(chat.id).first();
  if (yaLink) return null;
  const hechos = (await leerEstado(env, 'link_y_pregunta'))?.valor ?? {};
  if (hechos[chat.id]) return null;
  /* Si se burla o se queja del precio, no está consultando: ni link ni la
     pregunta de compra o entrega (Maxi, 28/11, caso Manu: "precio dubai 🤣"
     y le preguntamos si era compra directa, "como si estuviera consultando"). */
  const ultimos = (await env.DB.prepare(
    `SELECT texto FROM mensajes WHERE conversacion_id = ? AND direccion = 'entrante' ORDER BY id DESC LIMIT 3`
  ).bind(chat.id).all()).results ?? [];
  if (ultimos.some((m) => esQuejaDePrecio(m.texto))) return null;
  return await autoNombradoEnLaCharla(env, chat.id, loQueVaASalir);
}

/* POR QUÉ AUTO CONSULTÓ CADA UNO, para ponerlo en su lista de WhatsApp (ver etiquetasPendientes). */
async function anotarConsulta(env, chat, autoIds) {
  if (chat.canal !== 'whatsapp' || !autoIds.length) return;
  try {
    const todos = (await leerEstado(env, 'consulto_auto'))?.valor ?? {};
    const antes = todos[chat.id] ?? [];
    if (autoIds.every((id) => antes.includes(id))) return;
    delete todos[chat.id];
    todos[chat.id] = [...new Set([...antes, ...autoIds])];
    await guardarEstado(env, 'consulto_auto', Object.fromEntries(Object.entries(todos).slice(-400)));
  } catch (e) { console.error('No se pudo anotar la consulta:', e?.message ?? e); }
}

async function programarLinkYPregunta(env, chat, auto) {
  const hechos = (await leerEstado(env, 'link_y_pregunta'))?.valor ?? {};
  if (hechos[chat.id]) return;
  hechos[chat.id] = new Date().toISOString();
  await guardarEstado(env, 'link_y_pregunta', Object.fromEntries(Object.entries(hechos).slice(-500)));
  await anotarConsulta(env, chat, [auto.id]);
  const pasos = [{ texto: SITIO + enlaceDe(auto), espera: ESPERA_LINK_Y_PREGUNTA }];
  const visto = (await env.DB.prepare(
    `SELECT COALESCE(MAX(id), 0) AS n FROM mensajes WHERE conversacion_id = ? AND direccion = 'entrante'`
  ).bind(chat.id).first())?.n ?? 0;
  await env.ENVIOS.get(env.ENVIOS.idFromName(`seguir-${chat.id}`))
    .encolar({ id: chat.id, canal: chat.canal, externo_id: chat.externo_id }, pasos, 'ia', visto, 0);
}

/* LA COLA DE ENVÍOS DE UNA CONVERSACIÓN.
   Una por chat. Guarda las partes que faltan y se despierta sola a la
   hora de cada una (una alarma de Cloudflare). Manda una, programa la
   siguiente, y cuando no queda nada se vacía: lo que guarda dura lo que
   dura la respuesta, unos segundos.

   SI EL CLIENTE ESCRIBE EN EL MEDIO, SE CORTA. Meta no avisa cuándo
   alguien está escribiendo o grabando, así que no se puede esperar a que
   termine; pero si llega un mensaje suyo mientras salen las partes, las
   que faltan ya no corresponden y no salen.

   SI LO QUE MANDA LA IA YA LO SIGUE UNA PERSONA, SE CORTA. Si alguien
   apretó "Que siga una persona" en el medio, no sale una parte más.
   SI FALLA UNA PARTE, se cortan las que siguen: una respuesta a medias
   es mejor que una desordenada. */
export class Envios extends DurableObject {
  /* El resumen que pidió Maxi: se arma en la alarma, sin apuro. */
  /* Una tarea grande que no entra en la vuelta del reloj: el buen día o
     el repaso. Se arma en la alarma, sin apuro. */
  async tarea(cual) {
    await this.ctx.storage.put('cola', [{ tarea: cual, espera: 0 }]);
    await this.ctx.storage.setAlarm(Date.now() + 100);
  }

  async resumen(porPanel = false) {
    await this.ctx.storage.put('cola', [{ resumen: true, porPanel, espera: 0 }]);
    await this.ctx.storage.setAlarm(Date.now() + 100);
  }

  async encolar(chat, pasos, autor, visto, humanoAntes = 0) {
    /* Una respuesta nueva reemplaza a la que estaba saliendo. */
    /* SIN DOS PUNTOS, NUNCA (Maxi, 30/11: "sacá los dos puntos para siempre de tu
       vocabulario"). Lo que escribe el bot sale sin ": " (las direcciones y las
       horas no llevan espacio después de los dos puntos, así que no se tocan). */
    const sinDosPuntos = (t) => (autor === 'ia' && typeof t === 'string' && !/^\[(foto|video)\] /.test(t))
      ? t.replace(/\s*:\s+/g, ', ') : t;
    const cola = pasos.map((p) => ({ ...p, ...(typeof p.texto === 'string' ? { texto: sinDosPuntos(p.texto) } : {}), chat, autor, visto, humanoAntes }));
    await this.ctx.storage.put('cola', cola);
    await this.ctx.storage.setAlarm(Date.now() + cola[0].espera);
  }

  async alarm() {
    const cola = (await this.ctx.storage.get('cola')) ?? [];
    const paso = cola.shift();
    if (paso?.tarea) {
      try {
        if (paso.tarea === 'buenDia') {
          await buenDia(this.env);
        } else if (paso.tarea === 'lista') {
          await mandarListaDelDia(this.env);
        } else if (paso.tarea === 'repaso') {
          await agendaDeManana(this.env).catch(() => {});
          await repasarElDia(this.env);
        }
      } catch (e) {
        console.error('No salió la tarea', paso.tarea, e?.message ?? e);
        await anotarAviso(this.env, `No pude armar ${paso.tarea === 'buenDia' ? 'el resumen de la mañana' : paso.tarea === 'lista' ? 'la lista del día' : 'el repaso del día'}: ${String(e?.message ?? e).slice(0, 200)}`);
      }
      await this.ctx.storage.deleteAll();
      return;
    }
    /* Esperas de antes de sacar los 20 minutos: se descartan sin contestar. */
    if (paso?.equipo) {
      await this.ctx.storage.deleteAll();
      return;
    }
    if (paso?.resumen) {
      try { await buenDia(this.env, { aPedido: true, porPanel: paso.porPanel }); }
      catch (e) {
        console.error('No salió el resumen:', e?.message ?? e);
        /* El error queda SIEMPRE en el panel, además de intentar decírselo
           por WhatsApp: si el WhatsApp también falla, sin esto no queda
           rastro (30/10). */
        const motivo = `No pude armar el resumen: ${String(e?.message ?? e).slice(0, 300)}`;
        await anotarAviso(this.env, motivo);
        if (!paso.porPanel) await escribirleAlJefe(this.env, `${motivo}. Probá de nuevo en un rato.`, { respuesta: true });
      }
      await this.ctx.storage.deleteAll();
      return;
    }
    if (paso) {
      try {
        const escribio = await this.env.DB.prepare(
          `SELECT 1 FROM mensajes WHERE conversacion_id = ?
              AND direccion = 'entrante' AND id > ? LIMIT 1`
        ).bind(paso.chat.id, paso.visto).first();
        /* ANTES DE CADA MENSAJE DEL BOT EN INSTAGRAM O MESSENGER, SE MIRA SI ESCRIBIÓ
           ALGUIEN DEL EQUIPO (Maxi, 10/12, con Marcelo: él preguntó "Tenés fotos??" y
           3 segundos después el bot preguntó lo mismo). El eco de Meta tarda unos
           segundos en marcar el chat como del equipo; esto no espera al eco: le
           pregunta a Meta la charla. Si entró una persona, la cola se corta. */
        const entroElEquipo = !escribio && paso.autor === 'ia'
          && (paso.chat.canal === 'instagram' || paso.chat.canal === 'messenger')
          && await anotarAlEquipoDeMeta(this.env, paso.chat).catch((e) => {
            console.error('No se pudo mirar la charla en Meta antes de mandar:', e?.message ?? e);
            return false;
          });
        const humanoAhora = (await this.env.DB
          .prepare('SELECT humano FROM conversaciones WHERE id = ?')
          .bind(paso.chat.id).first())?.humano ? 1 : 0;
        /* Si apagaron el bot o ese canal, lo que quedó en cola no sale. */
        const cfgCola = await configDelBot(this.env);
        const frenado = paso.autor === 'ia' && !cfgCola.prueba
          && (!cfgCola.encendida || (paso.chat.canal === 'instagram' && !cfgCola.instagram));
        const sigue = !escribio && !frenado && !entroElEquipo &&
          (paso.autor !== 'ia' || humanoAhora <= (paso.humanoAntes ?? 0));
        if (sigue && paso.plantilla) {
          /* POSVENTA: texto libre si la persona escribió hace menos de 23
             horas (la ventana sigue abierta); si no, la plantilla aprobada,
             con el mismo texto. */
          const reciente = await this.env.DB.prepare(
            `SELECT 1 FROM mensajes WHERE conversacion_id = ? AND direccion = 'entrante'
                AND creado > datetime('now','-23 hours') LIMIT 1`
          ).bind(paso.chat.id).first();
          /* En la charla queda lo que salió de verdad: si fue la plantilla, su texto. */
          const texto = reciente ? paso.texto : textoDe(paso.plantilla, paso.valores ?? []);
          const id = reciente
            ? await mandarUno(this.env, paso.chat, texto)
            : await mandarPlantilla(this.env, paso.chat, paso.plantilla, paso.valores ?? []);
          await guardarSaliente(this.env, paso.chat.id, texto, paso.autor, id);
        } else if (sigue) {
          const id = await mandarUno(this.env, paso.chat, paso.texto);
          await guardarSaliente(this.env, paso.chat.id, paso.texto, paso.autor, id);
        } else {
          cola.length = 0;
        }
      } catch (e) {
        console.error('No salió una parte de la respuesta:', e?.message ?? e);
        cola.length = 0;
        if (paso.confirmacionDe) await avisarConfirmacionCaida(this.env, paso.confirmacionDe)
          .catch((x) => console.error('Aviso de confirmación caída:', x?.name ?? 'error'));
      }
    }
    if (cola.length) {
      await this.ctx.storage.put('cola', cola);
      await this.ctx.storage.setAlarm(Date.now() + cola[0].espera);
    } else {
      await this.ctx.storage.deleteAll();
    }
  }
}

/* ── CONTESTAR SOLO ──────────────────────────────────────────────
   ══════════════════════════════════════════════════════════════════

   DE ACÁ EN ADELANTE EL BOT MANDA SIN QUE NADIE MIRE. Eso no se
   deshace: un mensaje enviado ya está en el teléfono del cliente.

   EL INTERRUPTOR GENERAL ES UN BOTÓN DEL PANEL, no una línea de código.

   Antes era una constante acá, y prenderla o apagarla pedía editar el
   código y volver a publicar. Eso está mal para lo único que hay que
   poder apagar rápido: si el bot empieza a decir cualquier cosa, el que
   lo ve no es el que programa, y tiene que poder frenarlo él, desde el
   teléfono, en dos segundos.

   Ahora vive en la tabla `estado` y se prende desde el panel. Apagado de
   fábrica: si nunca nadie lo prendió, o si la lectura falla, no sale un
   solo mensaje solo. Lo que no manda nada sigue andando igual —el botón
   "Que escriba la IA" y el de probar sin mandar—, porque esos los
   dispara una persona. */

/* UN SOLO INTERRUPTOR, NO UNO POR CANAL.

   Antes esto guardaba un modo por canal —borrador o automático en
   WhatsApp, Instagram y Messenger por separado— y el bot sólo contestaba
   donde dijera "automatico". Tres decisiones para lo que en la práctica
   es una: el cliente es el mismo y pregunta lo mismo, lo único que
   cambia es por qué caño entró.

   Y ADEMÁS ERA UN AGUJERO. Cuando los selectores se sacaron del panel,
   nadie podía ya poner un canal en "automatico": la IA se prendía, el
   panel decía que estaba contestando sola, y esa condición la frenaba
   en silencio en los tres canales. Prendido y sin contestar es el peor
   estado posible, porque no se nota.

   Queda `encendida` y nada más. Si está prendida contesta los tres
   canales igual; si está apagada, ninguno.

   EL HORARIO SE QUEDA aunque hoy no haya control en el panel: lo lee el
   bot y vale lo que esté guardado. Sin horario elegido, contesta a toda
   hora, que es lo que hay ahora. */
async function configDelBot(env) {
  const g = (await leerEstado(env, 'bot'))?.valor ?? {};
  const hora = (v) => (Number.isInteger(v) && v >= 0 && v <= 23 ? v : null);

  /* `=== true` y no un valor que parezca verdadero: si lo guardado se
     corrompe o viene de una versión vieja, queda apagada. */
  const encendida = g.encendida === true;

  /* WHATSAPP DE DÍA. Sólo significa algo con la IA prendida: ver
     `canalActivo`. Mismo criterio que arriba, sólo `true` lo prende. */
  const whatsappDeDia = g.whatsappDeDia === true;

  return {
    desde: hora(g.desde), hasta: hora(g.hasta), encendida, apagado: !encendida,
    whatsappDeDia, deNoche: esDeNoche(),
    /* INSTAGRAM TIENE SU PROPIO INTERRUPTOR (Maxi, 5/11: "detenelos"). Sólo
       `true` lo prende. */
    instagram: g.instagram === true,
    /* MODO PRUEBA (Maxi, 5/11): desde esta fecha el bot trata a Maxi como a
       un cliente, aunque esté apagado para todos los demás. */
    prueba: typeof g.prueba === 'string' ? g.prueba : null,
  };
}

/* SI ES DE NOCHE O NO. NO DECIDE SI CONTESTA —eso lo decide el botón y
   nada más— sino CÓMO CONTESTA: de noche, cuando tiene que pasar una
   charla a una persona o no puede contestar algo, dice que a la mañana
   temprano lo contactan. De noche nadie va a seguir esa charla en un
   rato, y prometerlo sería mentirle. */
function esDeNoche(ahora = new Date()) {
  const min = ((ahora.getUTCHours() + 21) % 24) * 60 + ahora.getUTCMinutes();  // Buenos Aires, UTC-3
  return min >= 20 * 60 + 1 || min < 8 * 60;
}

function canalActivo(cfg, canal, ahora = new Date()) {
  if (!cfg.encendida) return false;
  if (canal === 'instagram') return cfg.instagram === true;
  if (canal !== 'whatsapp') return true;
  return esDeNoche(ahora) || cfg.whatsappDeDia;
}

/* DOS BOTONES, UNO ADENTRO DEL OTRO. NO SON DOS DECISIONES SUELTAS.

   El de arriba manda: APAGADO NO CONTESTA NADIE, NUNCA, por ningún
   canal. No hay nada abajo que pueda contradecirlo, y por eso el panel
   ni siquiera muestra el segundo mientras esté apagado: dos tarjetas
   diciendo cosas distintas es como alguien termina creyendo que la IA
   está contestando cuando no.

   Prendido el de arriba, recién ahí decide el de abajo, y sólo sobre
   WhatsApp:

     Instagram y Messenger   contestan siempre.
     WhatsApp de 20 a 8      contesta siempre: no hay nadie despierto.
     WhatsApp de 8 a 20      lo atienden ustedes, salvo que lo prendan
                             a propósito con "WhatsApp de día".

   WhatsApp tiene su propia regla porque es por donde se cierran las
   ventas: de día conviene que lo lea una persona. */

function enHorario(cfg, ahora = new Date()) {
  if (cfg.desde === null || cfg.hasta === null || cfg.desde === cfg.hasta) return true;
  const h = (ahora.getUTCHours() + 21) % 24;   // Buenos Aires, UTC-3 todo el año
  return cfg.desde < cfg.hasta
    ? h >= cfg.desde && h < cfg.hasta
    : h >= cfg.desde || h < cfg.hasta;
}

/* LOS FRENOS, y ninguno es decorativo.

   1. SI FALLA ALGO, NO MANDA. El error cae del lado de no escribir.
   2. NUNCA SE CONTESTA A SÍ MISMO, y espera a que la persona termine:
      contesta sólo si el último mensaje sigue siendo el que lo despertó.
   3. CUANDO PIDEN UNA PERSONA, SE CALLA EN ESE CHAT para siempre.
   4. NO LE ESCRIBE A TODO EL QUE COMENTA. Lo decide el bot, y ante la
      duda decide que no.
   5. LA RÁFAGA: cinco mensajes nuestros en diez minutos en un chat y se
      frena. Es el freno de que algo nuestro se vuelva loco —un bucle,
      un error que reintenta—, no el límite de Meta.
   6. UN PRIVADO POR PUBLICACIÓN, no uno por comentario: cinco
      comentarios abajo del mismo posteo no son cinco consultas.

   ESPERA UN POCO ANTES DE CONTESTAR. La gente escribe en tres mensajes
   seguidos: "hola", "vi la Hilux", "sigue disponible?". Cada mensaje
   arranca su propia espera, y al terminarla sólo contesta si nadie
   escribió algo después: responde el último, una vez, y lee los tres. */
const ESPERA_ANTES_DE_CONTESTAR = 8000;

/* Cómo empieza la nota de un chat "Para tasar". El panel la reconoce por
   esto, así no hace falta otra columna en la base. */
const PARA_TASAR = 'Para tasar';

/* ── MAXI, EL QUE ENSEÑA ─────────────────────────────────────────
   ══════════════════════════════════════════════════════════════════

   Pedido de Maxi (28/10): "quiero que vayas evolucionando, que te des
   cuenta de lo que hacés mal, y preguntame todo lo que necesites a mi
   WhatsApp". Son tres cosas:

   1. CONSULTAS. Cuando el bot no sabe algo, contesta lo que puede y le
      manda la pregunta a Maxi por WhatsApp ("consulta_a_maxi").
   2. SUS RESPUESTAS. Lo que Maxi le escribe al número del negocio no se
      contesta como a un cliente: si responde una consulta, el bot sigue
      la charla con ese cliente con lo que él dijo; si es una regla
      ("no digas X", "la GLA tiene techo"), se guarda en "aprendizajes" y
      entra en las instrucciones de todas las charlas desde ahí.
   3. EL REPASO. A las 21 el bot relee las charlas del día, ve qué hizo
      mal o dónde dudó, y le manda a Maxi lo que necesita preguntarle.

   EL NÚMERO DE MAXI va en SUPERVISOR_WHATSAPP (wrangler.jsonc). Sin él,
   nada de esto corre y el bot sigue como antes.

   LA VENTANA DE 24 HORAS DE META vale también para él: si Maxi no le
   escribió al número en el último día, WhatsApp no deja mandarle nada
   suelto. La consulta queda guardada igual y sale en el repaso. */

const soloDigitos = (n) => String(n ?? '').replace(/\D/g, '');

/* ⚠️ BUSCAR UN CHAT POR TELÉFONO: SIEMPRE CON ESTA FUNCIÓN. NO TOCAR (3/12/2026).
   Cloudflare avisó que D1 estaba por pasar el límite de uso, y una de las
   causas era esto: `externo_id LIKE '%1176774237'` no puede usar ningún
   índice (empieza con %) y lee TODA la tabla de conversaciones cada vez.
   El tablero del panel lo corre por cada aviso: ~470.000 filas por día.

   En WhatsApp el externo_id es siempre 549 + los 10 dígitos (13 en total,
   revisado en la base el 3/12). Con 10 dígitos se busca el número exacto,
   que usa el índice conversaciones_por_externo y lee una fila. Sólo si hay
   menos dígitos (los "últimos cuatro" que dicta Maxi) se usa el LIKE, que
   es raro y aceptable.

   NO volver a escribir `externo_id LIKE` suelto en el código: pasarlo por acá. */
async function chatsPorTelefono(env, telefono, columnas = 'id', extra = '') {
  const d = soloDigitos(telefono).slice(-10);
  const { results } = d.length === 10
    ? await env.DB.prepare(`SELECT ${columnas} FROM conversaciones WHERE externo_id IN (?, ?) ${extra}`)
      .bind(`549${d}`, `54${d}`).all()
    : await env.DB.prepare(`SELECT ${columnas} FROM conversaciones WHERE externo_id LIKE ? ${extra}`)
      .bind(`%${d}`).all();
  return results ?? [];
}

function esElJefe(env, chat) {
  const jefe = soloDigitos(env.SUPERVISOR_WHATSAPP);
  return Boolean(jefe && chat?.canal === 'whatsapp' && soloDigitos(chat.externo_id) === jefe);
}

async function chatDelJefe(env) {
  const jefe = soloDigitos(env.SUPERVISOR_WHATSAPP);
  if (!jefe) return null;
  return env.DB.prepare(
    `INSERT INTO conversaciones (canal, externo_id, nombre) VALUES ('whatsapp', ?, 'Maxi')
     ON CONFLICT (canal, externo_id) DO UPDATE SET ultimo = conversaciones.ultimo
     RETURNING id, canal, externo_id`
  ).bind(jefe).first();
}

/* Lo que Maxi le enseñó. Pocas y claras: entran en cada charla. */
async function loAprendido(env) {
  const lista = (await leerEstado(env, 'aprendizajes'))?.valor ?? [];
  return lista.map((a) => a.texto).filter(Boolean).slice(-60);
}

/* LOS AVISOS YA NO VAN POR WHATSAPP (Maxi, 29/10: "no me manden más
   mensajes de WhatsApp, avisame por acá"). Quedan guardados en el panel
   (`estado.avisos`) y los lee el asistente que lo acompaña, que se los
   pasa con una notificación. Por WhatsApp sólo sale lo que es RESPUESTA
   a algo que él escribió (resumen, números, "anotado"): `respuesta`.
   Los avisos dicen teléfonos y nombres de clientes: viven en la misma
   base y se van con la limpieza; no salen del sistema. */
async function anotarAviso(env, texto, { tipo = null } = {}) {
  const avisos = (await leerEstado(env, 'avisos'))?.valor ?? [];
  const n = (avisos.at(-1)?.n ?? 0) + 1;
  avisos.push({ n, cuando: new Date().toISOString(), texto: String(texto).slice(0, 3000), ...(tipo ? { tipo } : {}) });
  await guardarEstado(env, 'avisos', avisos.slice(-200));
  return true;
}

/* SI UN MENSAJE NO LLEGA, META LO AVISA DESPUÉS (28/12: una prueba a Maxi salió
   aceptada y no llegó). Se anota la falla, sin el texto del mensaje; de lo que se le
   manda a Maxi, también si se entregó. */
async function anotarEstadosDeEnvio(env, aviso) {
  const jefe = soloDigitos(env.SUPERVISOR_WHATSAPP).slice(-8);
  const nuevos = [];
  for (const e of aviso?.entry ?? []) for (const c of e.changes ?? []) for (const s of c.value?.statuses ?? []) {
    const suyo = Boolean(jefe) && soloDigitos(s.recipient_id).slice(-8) === jefe;
    if (s.status !== 'failed' && !suyo) continue;
    const falla = s.errors?.[0];
    nuevos.push({ cuando: new Date().toISOString(), para: soloDigitos(s.recipient_id).slice(-4), estado: s.status,
      id: s.id, codigo: falla?.code ?? null,
      motivo: String(falla?.error_data?.details || falla?.title || '').slice(0, 250) || null });
  }
  if (!nuevos.length) return;
  const antes = (await leerEstado(env, 'estados_de_envio'))?.valor ?? [];
  await guardarEstado(env, 'estados_de_envio', [...antes, ...nuevos].slice(-40));
  for (const f of nuevos.filter((x) => x.estado === 'failed')) {
    await anotarAviso(env, `No se entregó un WhatsApp al número terminado en ${f.para}: ${f.motivo ?? 'sin motivo'} (código ${f.codigo ?? '?'})`);
    const caido = f.id ? await env.DB.prepare('SELECT conversacion_id, texto FROM mensajes WHERE externo_id = ?')
      .bind(f.id).first() : null;
    if (caido && esTextoDeConfirmacion(caido.texto)) await avisarConfirmacionCaida(env, caido.conversacion_id)
      .catch((x) => console.error('Aviso de confirmación caída:', x?.name ?? 'error'));
  }
}

/* LO QUE VA A MAXI: si escribió en las últimas 23 h sale como texto común (gratis, y no
   lo frena un problema de pago de la cuenta); si no, como plantilla. */
async function mandarAlDueno(env, jefe, plantilla, valores) {
  const texto = textoDe(plantilla, valores);
  const suyo = await env.DB.prepare(
    `SELECT creado FROM mensajes WHERE conversacion_id = ? AND direccion = 'entrante'
      ORDER BY creado DESC LIMIT 1`).bind(jefe.id).first();
  const abierta = Boolean(suyo) && Date.now() - msUtc(suyo.creado) < 23 * HORAS;
  const id = abierta ? await mandarUno(env, jefe, texto) : await mandarPlantilla(env, jefe, plantilla, valores);
  return { id, texto };
}

async function escribirleAlJefe(env, texto, { respuesta = false } = {}) {
  if (!respuesta) return anotarAviso(env, texto);
  const jefe = await chatDelJefe(env);
  if (!jefe) return false;
  try {
    const id = await mandarUno(env, jefe, texto);
    await guardarSaliente(env, jefe.id, texto, 'ia', id);
    return true;
  } catch (e) {
    console.error('No se pudo escribirle a Maxi:', e?.message ?? e);
    return false;
  }
}

/* Cómo se nombra a un cliente frente a Maxi: el nombre y los últimos
   cuatro del teléfono, que es como lo encuentra en el celular. */
/* EL TELÉFONO COMO LO MUESTRA WHATSAPP, para que Maxi lo toque y le
   abra el chat: "+54 9 11 1234-5678", "+54 9 2345 67-8901". Lo pidió él
   (29/10): es su cliente y su teléfono, y lo ve en su propio WhatsApp. */
function telefono(n) {
  const d = soloDigitos(n);
  if (!/^549\d{10}$/.test(d)) return `+${d}`;
  const r = d.slice(3);
  return r.startsWith('11')
    ? `+54 9 11 ${r.slice(2, 6)}-${r.slice(6)}`
    : `+54 9 ${r.slice(0, 4)} ${r.slice(4, 6)}-${r.slice(6)}`;
}

/* Cómo se nombra a un cliente frente a Maxi, en su formato (29/10):
   "+54 9 11 1234-5678, Juan". En Instagram y Facebook, el usuario. */
const quienEs = (chat) => chat.canal === 'whatsapp'
  ? `${telefono(chat.externo_id)}${chat.nombre && chat.nombre !== '-' ? `, ${chat.nombre}` : ''}`
  : `${chat.canal === 'instagram' ? '@' : ''}${chat.nombre ?? 'sin nombre'} (${chat.canal === 'instagram' ? 'Instagram' : 'Facebook'})`;

/* LAS LISTAS DE WHATSAPP DE MAXI (las de la app, 29/10). El bot no puede
   poner un chat en una lista —Meta no lo deja desde el sistema—, así que
   le dice en cuál va, con el mismo nombre, y él lo mueve en un toque. */
const LISTAS = {
  permuta: 'Importante',
  consignacion: 'Consignaciones Posibles',
  visita: 'Visita posible',
  comprador: 'Posible Comprador',
  potencial: 'Cliente potencial',
  reservado: 'Reservado',
  tasado: 'Tasados por Claude',
};

/* Una línea por cliente, como las arma Maxi:
   "+54 9 11 1234-5678, Juan (Para tasar)  Peugeot 2008 2020, 99.000 km → Hilux GR" */
const lineaDe = (chat, estado, detalle) =>
  `${quienEs(chat)} (${estado})${detalle ? `  ${detalle}` : ''}`;

async function consultarAlJefe(env, chat, pregunta, loQueDijo, { porWhatsapp = false, auto = null, clave = null } = {}) {
  if (!soloDigitos(env.SUPERVISOR_WHATSAPP)) return;
  const consultas = (await leerEstado(env, 'consultas'))?.valor ?? [];
  /* Lo que no sabe se avisa cada pregunta distinta: con el bot callado, la segunda
     se perdía. El resto, una por chat. */
  if (consultas.some((c) => c.chat === chat.id
    && (!porWhatsapp || mismaPregunta(c.clave ?? c.pregunta, clave ?? pregunta)))) return;
  const n = (consultas.reduce((m, c) => Math.max(m, c.n ?? 0), 0) || 0) + 1;
  const consulta = { n, chat: chat.id, pregunta, clave, cuando: new Date().toISOString() };
  consultas.push(consulta);
  await guardarEstado(env, 'consultas', consultas.slice(-30));

  await escribirleAlJefe(env,
    `Consulta ${n}\n${lineaDe(chat, LISTAS.permuta, 'Esperando tu respuesta')}\n${pregunta}` +
    (loQueDijo ? `\n\nLo último que escribió: «${String(loQueDijo).slice(0, 200)}»` : '') +
    `\n\nContestame acá y sigo yo con el cliente.`);
  if (!porWhatsapp) return;
  const aviso = await avisarConsultaPorWhatsapp(env, chat, pregunta, auto);
  if (!aviso) return;
  const ahora = (await leerEstado(env, 'consultas'))?.valor ?? [];
  await guardarEstado(env, 'consultas', ahora.map((c) => (c.n === n ? { ...c, aviso } : c)));
}

/* EL AVISO, COMO EN MANNA MOTORS (28/12). Devuelve el id del mensaje: si Maxi lo
   contesta deslizando, se sabe a qué cliente va la respuesta. */
async function avisarConsultaPorWhatsapp(env, chat, pregunta, auto) {
  const jefe = await chatDelJefe(env);
  if (!jefe || chat.id === jefe.id || chat.id === COLO_CHAT) return null;
  const partes = partesDeLaConsulta({ chat, pregunta, auto });
  const { id, texto } = await mandarAlDueno(env, jefe, PLANTILLA_CONSULTA, partes);
  await guardarSaliente(env, jefe.id, texto, 'ia', id);
  return id;
}

/* LO QUE CLAUDIO NO SUPO CONTESTAR (Maxi, 16/12): la lista para cargar cada
   respuesta una sola vez. A diferencia de `consultas`, no se frena porque el
   cliente ya tenga una esperando ni porque el chat pase a una persona. La misma
   pregunta suma y no se repite. Sólo la pregunta y el id del chat: ni nombres ni
   teléfonos. Vive en `estado.no_supo`, sin consultas pesadas a la base. */
async function anotarNoSupo(env, chatId, pregunta) {
  const limpia = String(pregunta).replace(/\+?\d[\d\s.-]{8,}\d/g, '').replace(/\S+@\S+/g, '').trim().slice(0, 200);
  if (!limpia) return;
  const lista = (await leerEstado(env, 'no_supo'))?.valor ?? [];
  const ahora = new Date().toISOString();
  const igual = lista.find((x) => mismaPregunta(x.pregunta, limpia));
  if (igual) {
    igual.chats = [...new Set([...(igual.chats ?? []), chatId])].slice(-50);
    igual.cuando = ahora;
  } else {
    lista.push({ n: lista.reduce((m, x) => Math.max(m, x.n ?? 0), 0) + 1, pregunta: limpia, chats: [chatId], cuando: ahora });
  }
  lista.sort((a, b) => a.cuando.localeCompare(b.cuando));
  await guardarEstado(env, 'no_supo', lista.slice(-100));
}

/* POR QUÉ SE PERDIÓ UNA VENTA, DE UNA LISTA CERRADA. El embudo no lleva
   texto libre (ver esquema/009-embudo.sql): se anota el estado de la
   consulta, nunca una opinión sobre la persona. */
const MOTIVOS_PERDIDA = ['precio', 'km o estado', 'financiación', 'la permuta no cerró',
  'se enfrió', 'compró en otro lado', 'otro'];

const FORMA_DEL_JEFE = {
  type: 'object',
  properties: {
    consulta: { anyOf: [{ type: 'integer' }, { type: 'null' }] },
    al_cliente: { type: 'array', items: { type: 'string' } },
    aprendizaje: { anyOf: [{ type: 'string' }, { type: 'null' }] },
    olvidar: { type: 'array', items: { type: 'integer' } },
    quitar_visitas: { type: 'array', items: { type: 'integer' } },
    mover_visita: { anyOf: [{ type: 'object', properties: {
      n: { type: 'integer' }, visita: { type: 'string' } },
      required: ['n', 'visita'], additionalProperties: false }, { type: 'null' }] },
    ya_compraron: { type: 'array', items: { type: 'string' } },
    vendidos: { type: 'array', items: { type: 'integer' } },
    reservar: { type: 'array', items: { type: 'integer' } },
    se_cayo_reserva: { type: 'array', items: { type: 'integer' } },
    por_entrar: { type: 'array', items: { type: 'string' } },
    a_confirmar: { type: 'array', items: { type: 'object', properties: {
      quien: { type: 'string' }, visita: { type: 'string' }, auto: { anyOf: [{ type: 'string' }, { type: 'null' }] } },
      required: ['quien', 'visita', 'auto'], additionalProperties: false } },
    recordar: { type: 'array', items: { type: 'object', properties: {
      cuando: { type: 'string' }, texto: { type: 'string' } },
      required: ['cuando', 'texto'], additionalProperties: false } },
    ya_no_entran: { type: 'array', items: { type: 'integer' } },
    resumen: { type: 'boolean' },
    resultados: { type: 'array', items: { type: 'object', properties: {
      quien: { type: 'string' },
      resultado: { type: 'string', enum: ['vino', 'no_vino', 'compro', 'perdido'] },
      motivo: { anyOf: [{ type: 'string', enum: MOTIVOS_PERDIDA }, { type: 'null' }] },
    }, required: ['quien', 'resultado', 'motivo'], additionalProperties: false } },
    numeros: { type: 'boolean' },
    a_maxi: { type: 'string' },
  },
  required: ['consulta', 'al_cliente', 'aprendizaje', 'olvidar', 'quitar_visitas', 'mover_visita',
    'ya_compraron', 'vendidos', 'reservar', 'se_cayo_reserva', 'por_entrar', 'ya_no_entran', 'recordar', 'a_confirmar', 'resumen', 'resultados', 'numeros', 'a_maxi'],
  additionalProperties: false,
};

async function atenderAlJefe(env, conversacionId, mensajeId, { porPanel = false, cita = null } = {}) {
  if (!env.ANTHROPIC_API_KEY) return;
  /* Como con los clientes: si manda tres seguidos, se lee el último. Lo
     que llega por el panel ya viene entero. */
  if (!porPanel) await new Promise((listo) => setTimeout(listo, ESPERA_ANTES_DE_CONTESTAR));
  const { results: ultimos } = await env.DB.prepare(
    `SELECT id, direccion, texto FROM mensajes WHERE conversacion_id = ?
      ORDER BY creado DESC, id DESC LIMIT 6`
  ).bind(conversacionId).all();
  const consultas = (await leerEstado(env, 'consultas'))?.valor ?? [];
  const porCita = cita ? consultas.find((c) => c.aviso === cita) ?? null : null;
  /* Si deslizó un aviso, vale aunque después haya escrito otra cosa. */
  const dijo = porCita ? (ultimos ?? []).find((m) => m.id === mensajeId) : ultimos?.[0];
  if (!dijo || dijo.id !== mensajeId || dijo.direccion !== 'entrante' || !dijo.texto) return;

  const aprendizajes = (await leerEstado(env, 'aprendizajes'))?.valor ?? [];
  const porEntrar = (await leerEstado(env, 'por_entrar'))?.valor ?? [];
  const agenda = ((await leerEstado(env, 'agenda'))?.valor ?? [])
    .filter((v) => aMs(v.visita) > Date.now() - 12 * HORAS);
  const agendaFuera = new Set();
  const { results: stock } = await env.DB.prepare(
    `SELECT id, marca, modelo, anio, km FROM autos WHERE estado = 'publicado' ORDER BY id`
  ).all();

  /* Cada consulta con lo último de su charla, para que la respuesta al
     cliente siga el hilo. */
  const conHilo = [];
  const enEspera = consultas.slice(-8);
  if (porCita && !enEspera.includes(porCita)) enEspera.push(porCita);
  for (const c of enEspera) {
    const chat = await env.DB.prepare('SELECT id, canal, externo_id, nombre FROM conversaciones WHERE id = ?')
      .bind(c.chat).first();
    if (!chat) continue;
    const { results: hilo } = await env.DB.prepare(
      `SELECT direccion, texto FROM mensajes WHERE conversacion_id = ? AND texto IS NOT NULL
        ORDER BY creado DESC, id DESC LIMIT 8`
    ).bind(c.chat).all();
    conHilo.push(`CONSULTA ${c.n} · ${quienEs(chat)}: ${c.pregunta}\n` +
      (hilo ?? []).reverse().map((m) => `  ${m.direccion === 'entrante' ? 'Cliente' : 'Nosotros'}: ${m.texto.slice(0, 200)}`).join('\n'));
  }

  /* POR EL PANEL, SÓLO LO ÚLTIMO (1/11): las respuestas del panel van a
     los avisos y no quedan en el chat, así que los pedidos anteriores se
     veían sin contestar y se volvían a hacer (recordatorios duplicados). */
  const charla = (porCita ? [dijo] : porPanel ? (ultimos ?? []).slice(0, 1) : (ultimos ?? []).slice().reverse())
    .map((m) => `${m.direccion === 'entrante' ? 'Maxi' : 'Bot'}: ${m.texto ?? ''}`).join('\n');

  const client = clienteIA(env, 'Hablar con Maxi');
  const r = await client.messages.create({
    model: MODELO,
    max_tokens: 4000,
    output_config: { effort: 'low', format: { type: 'json_schema', schema: FORMA_DEL_JEFE } },
    system: `Sos el asistente de ventas de Manna Selected (autos seleccionados,
Barracas). Maxi es el dueño y te está escribiendo por WhatsApp: te contesta
consultas que le hiciste o te enseña cómo trabajar. No es un cliente.

CONSULTAS QUE ESTÁN ESPERANDO
${conHilo.join('\n\n') || '(ninguna)'}
${porCita ? `\nMAXI DESLIZÓ EL AVISO DE LA CONSULTA ${porCita.n}: lo que escribió es la respuesta para ese cliente. En "al_cliente" va lo que dijo, sin agregar datos.` : ''}

HOY ES ${hoyEnBsAs()}.

LA AGENDA (numerada)
${agenda.map((v, i) => `${i + 1}. ${v.visita} · ${v.quien} · ${v.auto ?? ''} · ${v.condiciones ?? v.motivo ?? ''}`).join('\n') || '(vacía)'}

EL STOCK PUBLICADO (número entre corchetes)
${(stock ?? []).map((a) => `[${a.id}] ${a.marca} ${a.modelo} ${a.anio} · ${a.km} km`).join('\n') || '(vacío)'}

LOS AUTOS QUE ESTÁN POR ENTRAR (numerados)
${porEntrar.map((a, i) => `${i + 1}. ${a.texto}`).join('\n') || '(ninguno)'}

LO QUE YA TE ENSEÑÓ (numerado)
${aprendizajes.map((a, i) => `${i + 1}. ${a.texto}`).join('\n') || '(nada todavía)'}

Qué hacer con lo que escribió:
- Si contesta una consulta, "consulta" es su número (si cita el número o
  si es obvio por el tema; si hay una sola esperando y habla de eso, es
  esa). En "al_cliente" escribí lo que le decís al cliente con lo que
  dijo Maxi: en partes cortas, rioplatense, de vos, sin signos de apertura,
  sin dos puntos ni emojis, sin saludar de nuevo, como venía la charla.
  Si Maxi dice que no le contestes o que lo sigue él, "al_cliente" va vacío.
  SI LE PASÁS UNA DIFERENCIA (Maxi, 2/11): cercano y como oportunidad, con
  respaldo ("Con el equipo revisamos los valores de los [su auto] como el
  tuyo, mismo año y kilometraje. Con tu [auto], pasarte a [el nuestro] te
  quedaría entre USD X e Y"), y ahí terminás: sin aclaraciones ni excusas,
  que responda él. Nunca cuánto vale su auto.
- Si dice algo que sirve para siempre (una regla, un dato de un auto, cómo
  hablar), ponelo en "aprendizaje": una línea clara, en segunda persona,
  para el bot ("No digas 'el dueño': hablale de vos"). Si sólo sirve para
  ese cliente, null.
- Si dice que algo de lo aprendido ya no va, poné sus números en "olvidar".
- LA AGENDA. Si pregunta qué tiene ("qué tengo mañana?", "agenda"),
  contestale en "a_maxi" con cada visita: día y hora, quién, qué auto y en
  qué condiciones. Si cancela una, sus números en "quitar_visitas". Si la
  cambia de día u hora, "mover_visita" con su número y la fecha nueva
  ("AAAA-MM-DD HH:MM"). Si no toca la agenda, [] y null.
- CÓMO TERMINÓ CADA CLIENTE (Maxi, 29/10). Si te cuenta que alguien vino,
  no vino, compró o se perdió ("Jorge vino", "Richi compró", "el del
  Cruze se perdió por precio", "6766 no vino"), poné una entrada por
  cliente en "resultados": en "quien" los dígitos del teléfono que dio
  (al menos los últimos 4) o, si no los dio, el nombre tal cual; en
  "resultado" vino, no_vino, compro o perdido; y si es perdido, el
  "motivo" de la lista (precio, km o estado, financiación, la permuta no
  cerró, se enfrió, compró en otro lado, otro). Si no dijo el motivo,
  "otro" y preguntáselo en "a_maxi". Si no, [].
- LOS NÚMEROS. Si pregunta cómo vamos ("cómo venimos?", "números",
  "cuántos vinieron?"), "numeros": true y en "a_maxi" sólo "Ya te los
  paso". Si no, false.
- EL RESUMEN. SÓLO si pide explícitamente el resumen o qué tiene hoy
  ("resumen", "qué tengo hoy?", "pasame todo"), "resumen": true y en
  "a_maxi" sólo "Ya te lo armo". Si te cuenta algo (una reserva, una
  venta, que alguien vino), eso NO es pedir el resumen: false, y
  contestale sobre lo que te contó.
- RESERVAS. Si dice que un auto se reservó o se señó ("el C300 se
  reservó con una seña"), su número del stock en "reservar". Si dice que
  se cayó la reserva, en "se_cayo_reserva". Si no queda claro cuál es,
  preguntale. Si no, [] y [].
- VISITAS A CONFIRMAR (Maxi, 1/11). Si dice que alguien viene un día pero
  sin confirmar ("Federico calcula el jueves, ponelo a confirmar"), poné en
  "a_confirmar" una entrada: en "quien" los dígitos de su teléfono (o el
  nombre si no los dio), en "visita" "AAAA-MM-DD" o "AAAA-MM-DD HH:MM", y
  en "auto" qué viene a ver o null. Si no, [].
- LOS RECORDATORIOS (Maxi, 31/10). Si pide que le recuerdes algo para un
  día ("el martes recordame escribirle a Federico"), poné en "recordar" una
  entrada con "cuando" ("AAAA-MM-DD HH:MM", sacado de la fecha de hoy; sin
  hora, 10:00) y en "texto" qué hay que hacer, con nombre, teléfono y lo
  que se habló, como para que lo haga sin abrir el chat. Si no, [].
- LO QUE ESTÁ POR ENTRAR (Maxi, 30/10). Si cuenta que está por entrar un
  auto (una permuta que estamos por tomar, una consignación, una compra:
  "está por entrar un Audi A4 2019"), ponelo en "por_entrar": una línea
  con marca, modelo, año, km y lo que sepa (precio, cuándo llega). Si dice
  que uno ya entró o que se cayó, su número en "ya_no_entran". Si no, [] y [].
- LO QUE SE VENDIÓ. Si dice que un auto se vendió ("se vendió el 500"),
  poné su número del stock en "vendidos" y confirmale cuál marcaste. Si
  no queda claro cuál es, preguntale y dejá []. Si no, [].
- LOS QUE YA COMPRARON. Si dice que alguien ya compró o que no le hables
  más ("Juan 1234 ya compró", "a 5678 no le escribas"), poné en
  "ya_compraron" los dígitos de cada teléfono que dio (al menos los
  últimos 4; sólo los dígitos). Si no los dio, preguntáselos en "a_maxi". Si no, [].
- "a_maxi": lo que le contestás a él. Corto y natural ("Anotado", "Dale,
  le escribo", "Listo, se lo dije"). Si no entendiste, preguntale.`,
    messages: [{ role: 'user', content: charla }],
  });
  let dato = null;
  try { dato = JSON.parse((r.content ?? []).find((b) => b.type === 'text')?.text ?? ''); }
  catch {
    /* Que no se pierda en silencio (1/11): si no se entendió, queda dicho. */
    await anotarAviso(env, `No pude procesar lo que me dijiste («${String(dijo.texto).slice(0, 120)}»). Probá de nuevo.`);
    return;
  }

  /* Lo aprendido, con lo que pidió olvidar afuera. */
  const olvidar = new Set((dato.olvidar ?? []).map((n) => n - 1));
  let lista = aprendizajes.filter((_, i) => !olvidar.has(i));
  if (dato.aprendizaje) {
    lista.push({ texto: String(dato.aprendizaje).slice(0, 300), cuando: new Date().toISOString() });
  }
  if (dato.aprendizaje || olvidar.size) await guardarEstado(env, 'aprendizajes', lista.slice(-60));

  /* LOS QUE YA COMPRARON: el bot no les vuelve a hablar. Se buscan por
     los últimos cuatro del teléfono, que es lo que Maxi ve en el celular.
     Si hay más de un chat que termina igual, no se toca ninguno y se le
     avisa: mejor preguntar que callar a quien no era. */
  for (const cuatro of (dato.ya_compraron ?? []).map((d) => soloDigitos(d).slice(-10)).filter((d) => d.length >= 4)) {
    const chats = await chatsPorTelefono(env, cuatro, 'id, canal, externo_id, nombre', "AND canal = 'whatsapp'");
    if (chats?.length === 1) {
      await env.DB.prepare(
        `UPDATE conversaciones SET humano = 1, nota = 'Ya compró: el bot no le habla' WHERE id = ?`
      ).bind(chats[0].id).run();
    } else {
      dato.a_maxi = `${dato.a_maxi}\n\n(${chats?.length ? `Hay ${chats.length} chats que terminan en ${cuatro}` : `No encontré ningún chat que termine en ${cuatro}`}: pasame el número completo.)`;
    }
  }

  /* LOS RECORDATORIOS: salen en los avisos, en verde, el día que dijo. */
  const recordar = (dato.recordar ?? []).filter((r) => /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/.test(r.cuando) && r.texto?.trim());
  if (recordar.length) {
    const ya = (await leerEstado(env, 'recordatorios'))?.valor ?? [];
    /* Uno por persona y momento: el mismo teléfono a la misma hora no se
       anota dos veces. */
    const clave = (r) => `${r.cuando}|${(soloDigitos(r.texto).match(/\d{10,13}/) ?? [r.texto.slice(0, 30)])[0]}`;
    const vistos = new Set(ya.map(clave));
    await guardarEstado(env, 'recordatorios', [...ya, ...recordar.filter((r) => !vistos.has(clave(r)))].slice(-50));
  }

  /* LO QUE ESTÁ POR ENTRAR: el bot lo ofrece cuando es más parecido a lo
     que busca el cliente que lo publicado. */
  if ((dato.por_entrar ?? []).length || (dato.ya_no_entran ?? []).length) {
    const fuera = new Set((dato.ya_no_entran ?? []).map((n) => n - 1));
    await guardarEstado(env, 'por_entrar', [
      ...porEntrar.filter((_, i) => !fuera.has(i)),
      ...(dato.por_entrar ?? []).filter((t) => t?.trim()).map((texto) => ({ texto: texto.trim(), desde: new Date().toISOString() })),
    ].slice(-20));
  }

  /* RESERVAS: se marca o se desmarca. Si se cae, se le pasa a Maxi la
     lista de los que preguntaron mientras tanto, para avisarles. */
  let reservados = (await leerEstado(env, 'reservados'))?.valor ?? [];
  const reservar = (dato.reservar ?? []).filter((n) => (stock ?? []).some((a) => a.id === n));
  const caidas = (dato.se_cayo_reserva ?? []).filter((n) => reservados.includes(n));
  if (reservar.length || caidas.length) {
    reservados = [...new Set([...reservados, ...reservar])].filter((n) => !caidas.includes(n));
    await guardarEstado(env, 'reservados', reservados);
  }
  if (caidas.length) {
    const esperan = (await leerEstado(env, 'esperan_reserva'))?.valor ?? {};
    for (const id of caidas) {
      const auto = (stock ?? []).find((a) => a.id === id);
      const lineas = [];
      for (const chatId of esperan[id] ?? []) {
        const c = await env.DB.prepare('SELECT id, canal, externo_id, nombre FROM conversaciones WHERE id = ?')
          .bind(chatId).first();
        if (c) lineas.push(lineaDe(c, 'Importante', `Preguntó por el ${auto?.modelo ?? 'auto'} mientras estaba reservado. Avisale que se liberó.`));
      }
      delete esperan[id];
      await anotarAviso(env, `Se cayó la reserva del ${auto ? `${auto.marca} ${auto.modelo}` : 'auto'}` +
        (lineas.length ? `. Avisales a los que preguntaron:\n${lineas.join('\n')}` : '. Nadie preguntó mientras estuvo reservado.'));
    }
    await guardarEstado(env, 'esperan_reserva', esperan);
  }

  /* LO VENDIDO SALE DEL STOCK AL INSTANTE (Maxi, 29/10: el bot le
     ofreció a un cliente el 500C, que ya se había vendido). Es el mismo
     cambio que el botón del panel: deja de verse en el sitio y el bot ya
     no lo ofrece. Sólo autos que estaban publicados. */
  const publicados = new Set((stock ?? []).map((a) => a.id));
  if ((dato.vendidos ?? []).some((n) => reservados.includes(n))) {
    reservados = reservados.filter((n) => !(dato.vendidos ?? []).includes(n));
    await guardarEstado(env, 'reservados', reservados);
  }
  for (const id of (dato.vendidos ?? []).filter((n) => publicados.has(n))) {
    await env.DB.prepare(
      `UPDATE autos SET estado = 'vendido', editado = datetime('now') WHERE id = ? AND estado = 'publicado'`
    ).bind(id).run();
  }

  /* CÓMO TERMINÓ CADA CLIENTE. Va al embudo que ya existe: la etapa más
     alta a la que llegó ('vino', 'cerrado') y la marca de perdido, con
     el motivo de la lista en la nota. Si no se encuentra uno solo, no se
     toca nada y se le pregunta. */
  const hechos = [];
  for (const r of dato.resultados ?? []) {
    const digitos = soloDigitos(r.quien).slice(-10);
    const { results: candidatos } = digitos.length >= 4
      ? { results: await chatsPorTelefono(env, digitos, 'id, canal, externo_id, nombre, etapa, nota', "AND canal = 'whatsapp'") }
      : await env.DB.prepare(
        `SELECT id, canal, externo_id, nombre, etapa, nota FROM conversaciones
          WHERE nombre LIKE ? AND ultimo > datetime('now','-60 days') AND id != ?`)
        .bind(`%${String(r.quien).trim()}%`, conversacionId).all();
    if (candidatos?.length !== 1) {
      hechos.push(`${r.quien}: ${candidatos?.length ? `hay ${candidatos.length} que coinciden` : 'no lo encontré'}, pasame el número`);
      continue;
    }
    const c = candidatos[0];
    const etapaNueva = r.resultado === 'compro' ? 'cerrado'
      : r.resultado === 'vino' && c.etapa !== 'cerrado' ? 'vino' : c.etapa;
    const nota = r.resultado === 'compro' ? 'Compró: el bot no le habla'
      : r.resultado === 'perdido' ? `Perdido: ${MOTIVOS_PERDIDA.includes(r.motivo) ? r.motivo : 'otro'}`
      : r.resultado === 'no_vino' ? 'No vino a la visita'
      : c.nota;
    await env.DB.prepare(
      `UPDATE conversaciones SET etapa = ?, perdido = ?, nota = ?, etapa_cambio = datetime('now'),
              humano = CASE WHEN ? THEN 1 ELSE humano END
        WHERE id = ?`
    ).bind(etapaNueva, r.resultado === 'perdido' ? 1 : 0, nota, r.resultado === 'compro' ? 1 : 0, c.id).run();
    agendaFuera.add(c.id);
    hechos.push(`${quienEs(c)}: ${{ vino: 'vino', no_vino: 'no vino', compro: 'compró', perdido: `perdido (${r.motivo ?? 'otro'})` }[r.resultado]}`);
  }
  if (hechos.length) dato.a_maxi = `${dato.a_maxi}\n\nAnotado:\n${hechos.join('\n')}`;
  if (agendaFuera.size) {
    await guardarEstado(env, 'agenda', agenda.filter((v) => !agendaFuera.has(v.chat)));
  }

  /* La agenda, como la dejó Maxi. */
  const quitar = new Set((dato.quitar_visitas ?? []).map((n) => n - 1));
  const mover = dato.mover_visita;
  if (quitar.size || mover) {
    const nueva = agenda
      .map((v, i) => (mover && i === mover.n - 1 && /^\d{4}-\d{2}-\d{2}( \d{2}:\d{2})?$/.test(mover.visita)
        ? { ...v, visita: mover.visita, recordada: false } : v))
      .filter((v, i) => !quitar.has(i) && !agendaFuera.has(v.chat))
      .sort((a, b) => aMs(a.visita) - aMs(b.visita));
    await guardarEstado(env, 'agenda', nueva);
  }

  /* VISITAS A CONFIRMAR: en el calendario en amarillo, sin confirmación
     automática a la mañana. */
  for (const v of dato.a_confirmar ?? []) {
    if (!/^\d{4}-\d{2}-\d{2}( \d{2}:\d{2})?$/.test(v.visita ?? '')) continue;
    const digitos = soloDigitos(v.quien).slice(-10);
    const { results: cs } = digitos.length >= 4
      ? { results: await chatsPorTelefono(env, digitos, 'id, canal, externo_id, nombre') }
      : await env.DB.prepare(`SELECT id, canal, externo_id, nombre FROM conversaciones WHERE nombre LIKE ? AND id != ?`)
        .bind(`%${String(v.quien).trim()}%`, conversacionId).all();
    if (cs?.length === 1) await agendarVisita(env, cs[0], { visita: v.visita, auto: v.auto, aConfirmar: true, avisar: false });
    else dato.a_maxi = `${dato.a_maxi}\n\n${v.quien}: ${cs?.length ? 'hay varios que coinciden' : 'no lo encontré'}, pasame el número.`;
  }

  /* La consulta contestada: se sigue con el cliente y sale de la lista. */
  const c = porCita ?? consultas.find((x) => x.n === dato.consulta);
  if (c) {
    await guardarEstado(env, 'consultas', ((await leerEstado(env, 'consultas'))?.valor ?? []).filter((x) => x.n !== c.n));
    const chat = await env.DB.prepare('SELECT id, canal, externo_id, humano FROM conversaciones WHERE id = ?')
      .bind(c.chat).first();
    const partes = (dato.al_cliente ?? []).map((t) => String(t).trim()).filter(Boolean);
    if (chat && (porCita || !chat.humano) && partes.length) {
      try { await mandarRespuesta(env, chat, { partes, autor: 'ia' }); }
      catch (e) {
        console.error('No se pudo seguir con el cliente:', e?.message ?? e);
        dato.a_maxi = `${dato.a_maxi}\n\n(No le pude escribir al cliente: ${String(e?.message ?? e).slice(0, 120)})`;
      }
    }
  }

  if (dato.a_maxi) await escribirleAlJefe(env, String(dato.a_maxi).slice(0, 1500), { respuesta: !porPanel });
  if (dato.numeros) await escribirleAlJefe(env, await numerosDelMes(env), { respuesta: !porPanel });

  /* EL RESUMEN NO SE ARMA ACÁ. Esto corre colgado del aviso de Meta, que
     tiene treinta segundos en total, y leer todas las charlas y pensar el
     resumen no entra: se cortaba en silencio después del "Ya te lo armo"
     (Maxi, 29/10). Lo arma la cola de envíos de su chat, que no tiene ese
     límite. */
  if (dato.resumen) {
    const cola = env.ENVIOS.get(env.ENVIOS.idFromName(`resumen-${conversacionId}`));
    await cola.resumen(porPanel);
  }
}

/* LOS NÚMEROS DEL MES, para Maxi: cuántos llegaron a cada paso. Cuenta
   las conversaciones que empezaron este mes (una camada por mes, como el
   embudo del panel). Sin las marcas de "vino", "compró" y "perdido" que
   carga Maxi, las últimas filas dan cero: por eso se le piden. */
async function numerosDelMes(env) {
  const mes = new Date(Date.now() - 3 * HORAS).toISOString().slice(0, 7);
  const f = await env.DB.prepare(
    `SELECT COUNT(*) AS nuevos,
            SUM(CASE WHEN etapa IN ('vino','cerrado') THEN 1 ELSE 0 END) AS vinieron,
            SUM(CASE WHEN etapa = 'cerrado' THEN 1 ELSE 0 END) AS cerrados,
            SUM(perdido) AS perdidos,
            SUM(CASE WHEN nota LIKE 'Para tasar%' THEN 1 ELSE 0 END) AS tasar
       FROM conversaciones
      WHERE substr(creado, 1, 7) = ? AND canal = 'whatsapp'`
  ).bind(mes).first();
  const { results: motivos } = await env.DB.prepare(
    `SELECT substr(nota, 10) AS motivo, COUNT(*) AS n FROM conversaciones
      WHERE substr(creado, 1, 7) = ? AND perdido = 1 AND nota LIKE 'Perdido: %'
      GROUP BY motivo ORDER BY n DESC`
  ).bind(mes).all();
  const agenda = (await leerEstado(env, 'agenda'))?.valor ?? [];
  return [
    `*NÚMEROS DE ${mes.slice(5)}/${mes.slice(0, 4)}* (WhatsApp)`,
    `Consultas nuevas: ${f?.nuevos ?? 0}`,
    `Para tasar: ${f?.tasar ?? 0}`,
    `Visitas en agenda: ${agenda.length}`,
    `Vinieron: ${f?.vinieron ?? 0}`,
    `Compraron: ${f?.cerrados ?? 0}`,
    `Perdidos: ${f?.perdidos ?? 0}${(motivos ?? []).length ? ` (${motivos.map((m) => `${m.motivo} ${m.n}`).join(', ')})` : ''}`,
    '',
    'Para que esto sirva, contame cómo termina cada uno: "Jorge vino", "Richi compró", "el del Cruze se perdió por precio".',
  ].join('\n');
}

/* EL REPASO DE LAS 21. Relee lo que el bot contestó hoy y le manda a
   Maxi sus dudas: dónde cree que se equivocó y qué necesita saber. Va
   sin teléfonos completos: nombre y últimos cuatro, como en las
   consultas. */
async function repasarElDia(env) {
  if (!env.ANTHROPIC_API_KEY || !soloDigitos(env.SUPERVISOR_WHATSAPP)) return;
  const jefe = await chatDelJefe(env);
  const { results: chats } = await env.DB.prepare(
    `SELECT DISTINCT c.id, c.canal, c.externo_id, c.nombre FROM conversaciones c
       JOIN mensajes m ON m.conversacion_id = c.id
      WHERE m.autor = 'ia' AND m.creado > datetime('now','-24 hours') AND c.id != ?
      LIMIT 25`
  ).bind(jefe?.id ?? 0).all();
  if (!chats?.length) return;

  const charlas = [];
  for (const c of chats) {
    const { results: ms } = await env.DB.prepare(
      `SELECT direccion, autor, texto FROM mensajes WHERE conversacion_id = ? AND texto IS NOT NULL
         AND creado > datetime('now','-24 hours') ORDER BY creado, id LIMIT 40`
    ).bind(c.id).all();
    charlas.push(`### ${quienEs(c)}\n` + (ms ?? []).map((m) =>
      `${m.direccion === 'entrante' ? 'Cliente' : m.autor === 'ia' ? 'Bot' : 'Equipo'}: ${m.texto ? m.texto.slice(0, 220) : `[${m.tipo ?? 'mensaje'}]`}`).join('\n'));
  }
  const pendientes = ((await leerEstado(env, 'consultas'))?.valor ?? [])
    .map((c) => `Consulta ${c.n}: ${c.pregunta}`).join('\n');

  const client = clienteIA(env, 'Repaso del día');
  const r = await client.messages.create({
    model: MODELO,
    max_tokens: 6000,
    /* SIN PENSAR: para resumir no hace falta y se comía todo el espacio. */
    thinking: { type: 'disabled' },
    output_config: { effort: 'low' },
    system: `Sos el bot de ventas de Manna Selected y estás repasando tus charlas
de hoy para mejorar. Las reglas con las que trabajás son éstas:

${instruccionesDelBot({ autos: [], posteo: null, canal: 'whatsapp', automatico: true,
  aprendizajes: await loAprendido(env) })}

Escribile a Maxi, el dueño, UN mensaje de WhatsApp corto (máximo 8
renglones), rioplatense y sin vueltas:
- hasta 3 cosas que hiciste mal o que no te salieron bien hoy, cada una
  con el cliente (nombre y …últimos 4) y qué vas a hacer distinto. Mirá
  sobre todo la venta: dónde perdiste las riendas, dónde el cliente se
  enfrió o no quedó un próximo paso, qué objeción no supiste responder;
- hasta 3 preguntas concretas que necesitás que te conteste para mejorar,
  numeradas, así te responde "1. …".
Si hoy no hubo nada que valga la pena, escribí sólo "Hoy sin dudas".
Esto es texto común: ignorá el formato JSON de las reglas de arriba.`,
    messages: [{ role: 'user', content:
      `CHARLAS DE HOY\n\n${charlas.join('\n\n')}` +
      (pendientes ? `\n\nCONSULTAS QUE MAXI TODAVÍA NO CONTESTÓ\n${pendientes}` : '') }],
  });
  const texto = (r.content ?? []).filter((b) => b.type === 'text').map((b) => b.text).join('').trim();
  /* El 3/11 contestó en el JSON de las charlas y le llegó eso a Maxi. */
  if (/```|"partes"|"respuestas"/.test(texto)) return;
  if (texto && texto !== 'Hoy sin dudas') await escribirleAlJefe(env, `Repaso del día\n\n${texto}`);
}

/* ── LA AGENDA Y EL SEGUIMIENTO ──────────────────────────────────
   ══════════════════════════════════════════════════════════════════

   Pedido de Maxi (28/10): "especialista en retargeting, no un pesado
   sino estratégico; organizame agenda, recordatorios, novedades, avisos,
   posibles negocios y oportunidades". Cuatro piezas:

   1. VISITAS. Cuando un cliente da un día, el bot lo anota ("visita") y
      le avisa a Maxi en el momento para que lo confirme.
   2. RECORDATORIO. Una hora y media antes de cada visita, aviso a Maxi.
   3. SEGUIMIENTO. Si un cliente con interés real dejó de contestar, a las
      20 horas el bot decide si le escribe UNA vez, con algo que aporte.
      Por qué ahí: WhatsApp sólo deja escribir libremente dentro de las 24
      horas desde el último mensaje del cliente. Pasado eso hace falta una
      plantilla aprobada por Meta, que además se paga. Uno solo por
      silencio: después del seguimiento la ventana se cierra sola.
   4. BUEN DÍA. A las 8:30, a Maxi: visitas del día, a quién llamar,
      autos para tasar, consultas sin contestar y oportunidades.

   La agenda vive en `estado` ('agenda'), con nombre y los últimos cuatro
   del teléfono, como todo lo que se le manda a Maxi. Se borra sola una
   vez pasada la visita. */

const HORAS = 3600 * 1000;

/* WHATSAPP EN CUARENTENA (Maxi, 30/10): Meta avisó "es posible que se
   restrinja tu cuenta pronto" por posible spam, después de una tanda de
   mensajes a clientes que no escribían hacía días. Hasta esta fecha el
   bot sólo contesta en WhatsApp: no manda posventa. Instagram y Messenger siguen igual. */
const WHATSAPP_SOLO_RESPONDE_HASTA = Date.parse('2026-11-07T03:00:00Z');
const whatsappEnCuarentena = (canal) => canal === 'whatsapp' && Date.now() < WHATSAPP_SOLO_RESPONDE_HASTA;

/* LO QUE ATENDIÓ EL EQUIPO NO LO TOCA EL BOT, NUNCA MÁS (Maxi, 29/10:
   "todo lo que atendimos nosotros, no les hables"). Alcanza con un
   mensaje de una persona —desde el celular o desde el panel— en
   cualquier momento de la charla. Sólo la posventa le escribe después,
   y eso es a propósito.
   SALVO QUE LE DEVUELVAN EL CHAT (Maxi, 6/11: "si continúa el chat,
   continúalo vos"): cuenta lo que escribió una persona después de eso. */
/* Y SÓLO SI EL EQUIPO ESCRIBIÓ EN LA ÚLTIMA SEMANA (Maxi, 11/11: "si lo
   último que escribió el equipo tiene más de 7 días, el bot vuelve a
   atender ese chat"). Un cliente que vuelve después de semanas no puede
   quedar sin respuesta porque alguien le habló una vez. */
const DIAS_DEL_EQUIPO = 7;
const haceUnaSemana = () => aSqlite(new Date(Date.now() - DIAS_DEL_EQUIPO * 24 * HORAS).toISOString());
async function loAtendioElEquipo(env, chatId) {
  const devuelto = ((await leerEstado(env, 'devueltos_al_bot'))?.valor ?? {})[chatId] ?? '';
  const desde = devuelto > haceUnaSemana() ? devuelto : haceUnaSemana();
  return Boolean(await env.DB.prepare(
    `SELECT 1 FROM mensajes WHERE conversacion_id = ? AND direccion = 'saliente'
        AND autor = 'persona' AND creado > ? LIMIT 1`
  ).bind(chatId, desde).first());
}

/* EL CHAT QUEDÓ DEL EQUIPO PERO HACE MÁS DE UNA SEMANA QUE NO ESCRIBE:
   vuelve al bot. Sólo si alguna vez escribió una persona: un chat que
   el bot pasó y nadie tocó (pidió una persona, pidió borrar sus datos)
   sigue como está. */
async function devolverSiElEquipoSeFue(env, chat) {
  if (!chat?.humano) return chat;
  const ultimo = await env.DB.prepare(
    `SELECT MAX(creado) AS c FROM mensajes WHERE conversacion_id = ? AND direccion = 'saliente' AND autor = 'persona'`
  ).bind(chat.id).first();
  if (!ultimo?.c || ultimo.c > haceUnaSemana()) return chat;
  await env.DB.prepare('UPDATE conversaciones SET humano = 0 WHERE id = ?').bind(chat.id).run();
  const devueltos = (await leerEstado(env, 'devueltos_al_bot'))?.valor ?? {};
  devueltos[chat.id] = aSqlite(new Date().toISOString());
  await guardarEstado(env, 'devueltos_al_bot', Object.fromEntries(Object.entries(devueltos).slice(-500)));
  console.log(JSON.stringify({ bot: 'vuelve a atender', chat: chat.id, equipo_hasta: ultimo.c }));
  return { ...chat, humano: 0 };
}

/* Un precio en lo que dijo el bot: "USD 23.900", "US$ 69.000". */

/* "martes 28 de octubre de 2026, 19:45" en Buenos Aires. */
function hoyEnBsAs(cuando = new Date()) {
  return new Intl.DateTimeFormat('es-AR', {
    timeZone: 'America/Argentina/Buenos_Aires', weekday: 'long', day: 'numeric',
    month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).format(cuando);
}

/* "2026-10-30 12:00" (hora de Buenos Aires) a milisegundos. Sin hora,
   se toma el mediodía para ordenar, y no se recuerda a una hora fija. */
const aMs = (visita) => new Date(
  `${visita.slice(0, 10)}T${visita.length > 10 ? visita.slice(11, 16) : '12:00'}:00-03:00`
).getTime();

/* Cómo se le muestra una visita a Maxi: día y hora, quién, qué auto y en
   qué condiciones. */
function fichaDeVisita(v) {
  const dia = new Intl.DateTimeFormat('es-AR', {
    timeZone: 'America/Argentina/Buenos_Aires', weekday: 'long', day: 'numeric', month: 'numeric',
    ...(v.visita.length > 10 ? { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' } : {}),
  }).format(new Date(aMs(v.visita)));
  return `${dia}${v.visita.length > 10 ? ' h' : ' (sin hora)'}${v.aConfirmar ? ' · A CONFIRMAR' : ''}\n` +
    `${v.quien} (${LISTAS.permuta})  ${[v.condiciones, v.auto && `→ ${v.auto}`].filter(Boolean).join(' ')}`;
}

/* LO QUE HAY QUE SABER DE LA CHARLA, para el calendario (Maxi, 2/11):
   hasta tres frases cortas, o ninguna. */
function clavesDeVisita(lista) {
  return (Array.isArray(lista) ? lista : [])
    .map((t) => String(t ?? '').trim().slice(0, 120)).filter(Boolean).slice(0, 3);
}

async function agendarVisita(env, chat, { visita, auto = null, condiciones = null, motivo = null, aConfirmar = false, avisar = true, claves = [], nombre = null, sinContestar = false }) {
  const agenda = (await leerEstado(env, 'agenda'))?.valor ?? [];
  /* LA MISMA VISITA NO SE AVISA DOS VECES (2/11: llegaron cuatro avisos
     iguales de un mismo cliente, uno por cada mensaje de la charla). Se
     actualizan los datos, pero el aviso sale sólo si cambió el día, la
     hora o si pasó de "a confirmar" a confirmada. */
  const antes = agenda.find((v) => v.chat === chat.id);
  if (antes && antes.visita === visita && Boolean(antes.aConfirmar) === Boolean(aConfirmar)) avisar = false;
  const resto = agenda.filter((v) => v.chat !== chat.id);
  /* Si esta vez no dijo nada nuevo, quedan las de antes. */
  const lasClaves = claves.length ? claves : antes?.claves ?? [];
  /* EL DÍA QUE QUEDÓ FIRME: ese día no le sale el recordatorio (Maxi, 6/11). */
  const mismaCita = antes && antes.visita === visita && !antes.aConfirmar;
  const confirmadaEl = aConfirmar ? null : (mismaCita && antes.confirmadaEl) || aSqlite(new Date().toISOString());
  const nueva = { chat: chat.id, quien: quienEs(nombre ? { ...chat, nombre } : chat), visita, auto, condiciones,
    motivo: auto || condiciones ? null : motivo, recordada: false, ...(aConfirmar ? { aConfirmar: true } : { confirmadaEl }),
    ...(lasClaves.length ? { claves: lasClaves } : {}) };
  /* Ya les va a llegar a Maxi y a Colo: esa noche no se repite. */
  if ((avisar && !aConfirmar) || (mismaCita && antes.avisadaEquipo)) nueva.avisadaEquipo = true;
  /* Mismo día: la confirmación ya salió, y la respuesta se sigue esperando. */
  if (antes?.confirmacion && antes.visita.slice(0, 10) === visita.slice(0, 10)) nueva.confirmacion = antes.confirmacion;
  /* El aviso de "confirmó que viene" no se repite para la misma cita. */
  if (antes?.avisoConfirmada && antes.visita === visita) nueva.avisoConfirmada = antes.avisoConfirmada;
  else if (avisar && esConfirmacion(visita, aConfirmar)) nueva.avisoConfirmada = diaDeBsAs();
  resto.push(nueva);
  resto.sort((a, b) => aMs(a.visita) - aMs(b.visita));
  await guardarEstado(env, 'agenda', resto.filter((v) => aMs(v.visita) > Date.now() - 12 * HORAS));

  if (!avisar) return;
  await escribirleAlJefe(env,
    `${aConfirmar ? 'Visita a confirmar' : 'Visita agendada'} · ${fichaDeVisita(nueva)}` +
    (nueva.motivo ? `\n${nueva.motivo}` : '') +
    (aConfirmar ? `\n\n${visita.slice(0, 10) === diaDeBsAs() ? 'QUIERE VENIR HOY: no le contesté nada y el chat queda para el equipo. Escribile vos.' : 'No lo cerró del todo: confirmásela vos.'} Queda en amarillo y no le sale la confirmación de las 17 del día anterior.`
      : `\n\nSe la confirmé yo. Ponelo en Visita posible.`));
  /* POR WHATSAPP, COMO EN MANNA MOTORS (Maxi, 28/12: "quiero hacer lo mismo en
     Manna Selected"). Sale cuando la visita queda firme, cuando dice que viene hoy, o
     si es para mañana y el aviso de las 14 ya salió. Cambia el "por WhatsApp no" del
     24/11 sólo para las visitas. */
  if (avisaAlMomento(visita, aConfirmar)) {
    await avisarVisitaPorWhatsapp(env, chat, nueva,
      { nombre, nota: sinContestar ? 'El bot no le contestó, escribile vos' : null,
        neutra: !esConfirmacion(visita, aConfirmar) }).catch((e) => anotarAviso(env,
      `No pude mandarte por WhatsApp el aviso de la visita: ${String(e?.message ?? e).slice(0, 150)}`));
  }
}

async function avisarVisitaPorWhatsapp(env, chat, v, { nombre = null, nota = null, neutra = false } = {}) {
  const jefe = await chatDelJefe(env);
  if (!jefe || chat.id === jefe.id || chat.id === COLO_CHAT) return;
  const { results = [] } = await env.DB.prepare(
    `SELECT direccion, texto, creado FROM mensajes WHERE conversacion_id = ? AND clase = 'mensaje'
        AND creado > datetime('now','-14 days') ORDER BY id DESC LIMIT 30`
  ).bind(chat.id).all();
  const resumen = await resumenParaElSalon(env, results.reverse())
    .catch((e) => { console.error('Aviso de visita, resumen:', e?.name ?? ''); return null; })
    || [v.condiciones, ...(v.claves ?? [])].filter(Boolean).join(', ');
  const partes = partesDelAviso({ chat, nombre, visita: v.visita, hoy: diaDeBsAs(), auto: v.auto,
    detalle: conNota(resumen, nota) });
  let fallo = null;
  for (const { plantilla, valores } of intentosDelAviso(partes, neutra)) {
    let id;
    try { ({ id } = await mandarAlDueno(env, jefe, plantilla, valores)); }
    catch (e) { fallo = e; console.error('Aviso de visita,', plantilla, e?.message ?? e); continue; }
    await guardarSaliente(env, jefe.id, textoDe(plantilla, valores), 'ia', id);
    return;
  }
  throw fallo;
}

/* Cómo viene el cliente, en una línea, para el que lo atiende en el salón. */
async function resumenParaElSalon(env, mensajes) {
  if (!env.ANTHROPIC_API_KEY || !mensajes.length) return null;
  const charla = mensajes.map((m) => `${m.direccion === 'entrante' ? 'CLIENTE' : 'NOSOTROS'}: `
    + String(m.texto ?? '').replace(/\s+/g, ' ').slice(0, 300)).join('\n');
  const r = await clienteIA(env, 'Aviso de visita').messages.create({
    model: MODELO, max_tokens: 500, thinking: { type: 'disabled' },
    output_config: { effort: 'low', format: { type: 'json_schema', schema: {
      type: 'object', additionalProperties: false,
      properties: {
        detalle: { type: 'string' },
        diferencia_usd: { anyOf: [{ type: 'integer' }, { type: 'null' }] },
      },
      required: ['detalle', 'diferencia_usd'] } } },
    messages: [{ role: 'user', content: `Concesionaria de autos en Buenos Aires. Un cliente viene al salón. Leé la charla y resumí en una línea corta, en español rioplatense, cómo viene, para el que lo atiende.
"detalle": empezá directo por lo que importa: "paga de contado", "entrega su Toyota Corolla 2015 con 90.000 km", "quiere financiar" o "todavía no dijo cómo paga". Podés sumar un dato útil para atenderlo (de dónde viene, con quién, qué quiere revisar). Sólo lo que está en la charla: no inventes ni supongas. Sin precios ni importes de dinero.
"diferencia_usd": si NOSOTROS le dijimos cuánta plata tiene que poner arriba de su auto, ese número en dólares. No es el precio de nuestro auto. Si no se la dijimos, null.

CHARLA:
${charla}` }],
  });
  const dato = JSON.parse((r.content ?? []).filter((b) => b.type === 'text').map((b) => b.text).join(''));
  return conDiferencia(dato.detalle, dato.diferencia_usd,
    mensajes.filter((m) => m.direccion !== 'entrante').map((m) => m.texto));
}

/* LA VISITA, BIEN CLARA PARA MAXI (23/11: "bien formulado y bien claro. Quiero
   saber quién viene, a qué hora, qué viene a ver, qué auto trae y detalles
   importantes de la conversación"). Un bloque por visita. */
async function fichaClara(env, v) {
  const c = await env.DB.prepare('SELECT canal, externo_id, nombre, nota FROM conversaciones WHERE id = ?')
    .bind(v.chat).first().catch(() => null);
  const hora = v.visita.length > 10 ? v.visita.slice(11, 16) + ' h' : 'Sin hora';
  const quien = c ? quienEs(c) : v.quien;
  const nota = String(c?.nota ?? '');
  const trae = /^Para tasar/.test(nota) ? nota.replace(/^Para tasar \([^)]*\):\s*/, '').split('→')[0].trim().replace(/[.,]\s*$/, '') : '';
  const detalles = [v.condiciones, ...(v.claves ?? []), v.motivo].filter(Boolean)
    .map((t) => String(t).trim()).filter(Boolean);
  return [`*${hora}${v.aConfirmar ? ' (a confirmar)' : ''}* · ${quien}`,
    `Viene a ver: ${v.auto || 'no lo dijo'}`,
    /* "Trae" sólo si dijo que trae su auto (Maxi, 23/11). */
    ...(trae ? [`Trae: ${trae}`] : []),
    ...(detalles.length ? [`Detalles: ${detalles.join('. ').replace(/\.\./g, '.')}`] : [])].join('\n');
}

/* LA CITA CONFIRMADA, POR WHATSAPP A MAXI Y A COLO (Maxi, 5/11). Texto libre
   si escribieron en las últimas 23 horas; si no, Meta sólo deja la plantilla.
   El número no va en el código: se busca por el chat. */
const COLO_CHAT = 5198;

/* LO QUE EL RETARGETING USA DE ACÁ (ver src/retargeting.js). Se le pasa
   armado para que ese archivo no dependa de cómo está escrito este. */
const fragmentosMarketing = PLANTILLAS.filter((p) => p.categoria === 'MARKETING')
  .flatMap((p) => p.texto.split(/\{\{\d+\}\}/).map((f) => f.trim()))
  .filter((f) => f.length >= 18);
function ayudasRetargeting() {
  return {
    json, error, SITIO, GRAPH, graphMandar, soloDigitos, enlaceDe, fragmentosMarketing,
    esDelEquipo: async (env, chat) => false,
  };
}
function ayudasRT(env) {
  const h = ayudasRetargeting();
  h.esDelEquipo = async (chat) => {
    const jefe = await chatDelJefe(env).catch(() => null);
    const d = soloDigitos(chat?.externo_id);
    return Boolean(chat && (chat.id === jefe?.id || chat.id === COLO_CHAT
      || (soloDigitos(env.SUPERVISOR_WHATSAPP) && d === soloDigitos(env.SUPERVISOR_WHATSAPP))
      || d.endsWith('1176703813') || d.endsWith('1176774237')));
  };
  h.mandarYGuardar = async (env2, chat, texto) => {
    const id = await mandarUno(env2, chat, texto);
    await guardarSaliente(env2, chat.id, texto, 'ia', id);
  };
  return h;
}

/* Un WhatsApp a Maxi para que mire Instagram. Si la ventana de 24 h con él está
   cerrada, queda en el panel. No se repite por la misma persona en el día. */
/* ── LOS CLIENTES ESPERADOS POR OTRO CANAL ─────────────────────────────
   estado 'esperados': [{origen: idChat, nombres: ['marcelo','toledo'],
   palabras: ['c250','c 250'], nota, hasta: 'AAAA-MM-DD', chat: idEncontrado}].
   Un chat nuevo (de otro canal que el origen) es el esperado si su nombre
   tiene alguno de los nombres o lo que escribió tiene alguna de las
   palabras. Una vez encontrado queda atado a ese chat. */
async function charlaPreviaDeEsperado(env, conversacionId, chat, todos) {
  try {
    const lista = (await leerEstado(env, 'esperados'))?.valor ?? [];
    if (!lista.length) return null;
    const hoy = diaDeBsAs();
    const nombre = String(chat.nombre ?? '').toLowerCase();
    const dicho = todos.filter((m) => m.direccion === 'entrante' && m.texto)
      .map((m) => m.texto.toLowerCase()).join(' ');
    let e = lista.find((x) => x.chat === conversacionId);
    if (!e) {
      e = lista.find((x) => !x.chat && x.origen !== conversacionId && (!x.hasta || x.hasta >= hoy)
        && ((x.nombres ?? []).some((n) => n && nombre.includes(String(n).toLowerCase()))
          || (x.palabras ?? []).some((w) => w && dicho.includes(String(w).toLowerCase()))));
      if (!e) return null;
      e.chat = conversacionId;
      await guardarEstado(env, 'esperados', lista);
      await avisarEsperadoAMaxi(env, chat, e);
    }
    const { results: viejos } = await env.DB.prepare(
      `SELECT direccion, autor, tipo, texto, creado FROM mensajes
        WHERE conversacion_id = ? AND (texto IS NOT NULL OR tipo != 'texto')
        ORDER BY creado DESC, id DESC LIMIT 40`
    ).bind(e.origen).all();
    const origen = await env.DB.prepare('SELECT canal, nombre FROM conversaciones WHERE id = ?')
      .bind(e.origen).first();
    const renglones = (viejos ?? []).reverse().map((m) => `[${String(m.creado).slice(5, 16)}] `
      + (m.direccion === 'entrante' ? 'CLIENTE' : m.autor === 'ia' ? 'NOSOTROS (bot)' : 'NOSOTROS (Maxi/equipo)')
      + `: ${String(m.texto || `[${m.tipo}]`).replace(/\s+/g, ' ').slice(0, 300)}`);
    return `\n\nESTE CLIENTE NO ES NUEVO, ES MUY IMPORTANTE (Maxi): ya viene hablando con nosotros por ${origen?.canal ?? 'otro canal'}`
      + `${origen?.nombre ? ` (@${origen.nombre})` : ''}${e.nota ? `. ${e.nota}` : ''}.\n`
      + 'No lo saludes como a alguien nuevo, no le preguntes qué auto tiene ni datos que ya dio, y no le repitas lo que ya se le dijo. '
      + 'Seguí la charla desde donde quedó, con calidez, y si quiere coordinar el día y la hora de la visita, coordinala. '
      + `Esto es lo que se habló antes:\n${renglones.join('\n')}`;
  } catch (e) {
    console.error('Esperados:', e?.message ?? e);
    return null;
  }
}

async function avisarEsperadoAMaxi(env, chat, e) {
  const quien = chat.canal === 'whatsapp' ? `+${chat.externo_id}${chat.nombre ? `, ${chat.nombre}` : ''}` : `@${chat.nombre ?? chat.externo_id}`;
  await anotarAviso(env, `ATENCIÓN: escribió ${e.nota ? e.nota.split('.')[0] : 'el cliente que esperabas'} por ${chat.canal}\n${quien}\nLo sigo con la charla de antes.`);
}

/* LAS ETIQUETAS DE WHATSAPP, SOLAS (Maxi, 3/12: "Importantes, visitas posibles,
   consignaciones posibles. Me lo tenés que etiquetar vos. Automático... no importa
   la hora que sea"). Meta no deja poner etiquetas desde el sistema, así que las pone
   la pestaña de WhatsApp Web de Maxi: la pestaña puente del panel (/admin/etiquetas)
   le pasa cada dos minutos a quién etiquetar y WhatsApp le devuelve lo que puso. Cada
   etiqueta sale UNA vez por chat: si Maxi la saca a mano, no vuelve. */
const ETIQUETA_IMPORTANTE = 'Importante';
const ETIQUETA_VISITA = 'Visita posible';
const ETIQUETA_CONSIGNACION = 'Consignaciones Posibles';
const PUENTE_ETIQUETAS = `<!doctype html><html lang="es"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>Etiquetas · arrancando</title>
<style>body{font:15px system-ui,sans-serif;background:#0b0c10;color:#eee;margin:24px}h1{font-size:18px}
#estado{margin:12px 0;font-weight:600}#log{font:12px ui-monospace,monospace;color:#aaa;white-space:pre-wrap}</style></head>
<body><h1>Etiquetas de WhatsApp, solas</h1>
<p>Dejá esta pestaña abierta. Cada dos minutos le pasa a tu WhatsApp a quién poner en Importante, Visita posible o Consignaciones Posibles.</p>
<div id="estado">Arrancando…</div><div id="log"></div>
<script>
const WA = 'https://web.whatsapp.com';
const estado = document.getElementById('estado'), log = document.getElementById('log');
let respondio = Date.now(), latido = 0;
const anotar = (t) => { log.textContent = new Date().toLocaleTimeString('es-AR') + '  ' + t + '\\n' + log.textContent.slice(0, 4000); };
const parado = (t) => { estado.textContent = t; document.title = '⚠ Etiquetas paradas'; };
async function vuelta() {
  const wa = window.opener;
  if (!wa || wa.closed) return parado('Esta pestaña tiene que abrirse desde WhatsApp Web. Avisale a Claude.');
  let items;
  try {
    const r = await fetch('/api/admin/etiquetas/pendientes', { cache: 'no-store' });
    if (!r.ok) return parado(r.status === 401 ? 'Se cerró la sesión del panel: entrá al panel de nuevo.' : 'El panel no respondió (' + r.status + ').');
    items = (await r.json()).items || [];
  } catch (e) { return parado('Sin conexión con el panel.'); }
  wa.postMessage({ tipo: 'manna-etiquetas-v2', items }, WA);
  if (Date.now() - respondio > 5 * 60 * 1000) parado('WhatsApp no contesta (se recargó la pestaña de WhatsApp). Avisale a Claude.');
}
window.addEventListener('message', async (e) => {
  if (e.origin !== WA || !e.data || e.data.tipo !== 'manna-etiquetas-ok') return;
  respondio = Date.now();
  const hechas = e.data.hechas || [], fallas = e.data.fallas || [];
  estado.textContent = 'Andando. Última vuelta ' + new Date().toLocaleTimeString('es-AR');
  document.title = 'Etiquetas · andando';
  for (const h of hechas) if (h.nueva) anotar((h.accion === 'sacar' ? 'Saqué ' : '') + h.etiqueta + '  ' + h.tel);
  for (const f of fallas) anotar('No pude: ' + f.etiqueta + '  ' + f.tel + ' (' + f.motivo + ')');
  if (hechas.length || fallas.length) {
    await fetch('/api/admin/etiquetas/puestas', { method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ hechas, fallas }) }).catch(() => {});
  } else if (Date.now() - latido > 15 * 60 * 1000) {
    latido = Date.now();
    await fetch('/api/admin/etiquetas/puestas', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' }).catch(() => {});
  }
});
vuelta();
setInterval(vuelta, 2 * 60 * 1000);
</script></body></html>`;
/* Las manos de `importantes.js`. */
const manosImportantes = (env) => ({
  leer: async (clave) => (await leerEstado(env, clave))?.valor ?? null,
  guardar: (clave, valor) => guardarEstado(env, clave, valor),
});
/* Las dos consultas entran por índice: la clave del chat y (conversacion_id, creado). */
const sacarImportantesSinRespuesta = (env) => sacarSinRespuesta(manosImportantes(env), async (id, desde) => {
  const c = await env.DB.prepare('SELECT ultimo FROM conversaciones WHERE id = ?').bind(id).first();
  if (!c) return null;
  const persona = await env.DB.prepare(
    `SELECT 1 FROM mensajes WHERE conversacion_id = ? AND creado >= datetime(?)
        AND direccion = 'saliente' AND autor = 'persona' LIMIT 1`
  ).bind(id, desde).first();
  return { ultimo: c.ultimo, respondio: Boolean(persona) };
});

async function etiquetasPendientes(env) {
  const puestas = new Set((await leerEstado(env, 'etiquetas_puestas'))?.valor ?? []);
  const jefe = await chatDelJefe(env);
  const fuera = new Set([COLO_CHAT, jefe?.id].filter(Boolean));
  /* Sólo charlas con movimiento en los últimos 3 días (las viejas ya las vio Maxi);
     las visitas que vienen, siempre. */
  const { results: recientes } = await env.DB.prepare(
    `SELECT id, externo_id, tipo FROM conversaciones
      WHERE canal = 'whatsapp' AND ultimo >= datetime('now', '-3 days')`
  ).all();
  const porId = new Map((recientes ?? []).map((c) => [c.id, c]));
  const quiero = [];
  for (const id of (await leerEstado(env, 'importantes'))?.valor ?? []) {
    if (porId.has(id)) quiero.push([id, ETIQUETA_IMPORTANTE]);
  }
  for (const c of recientes ?? []) if (c.tipo === 'vendedor') quiero.push([c.id, ETIQUETA_CONSIGNACION]);
  const hoy = diaDeBsAs();
  for (const v of (await leerEstado(env, 'agenda'))?.valor ?? []) {
    if (!v?.chat || String(v.visita ?? '').slice(0, 10) < hoy) continue;
    if (!porId.has(v.chat)) {
      const c = await env.DB.prepare(
        `SELECT id, externo_id, tipo FROM conversaciones WHERE id = ? AND canal = 'whatsapp'`
      ).bind(v.chat).first();
      if (!c) continue;
      porId.set(c.id, c);
    }
    quiero.push([v.chat, ETIQUETA_VISITA]);
  }
  /* SI DICE QUE NO, SALE DE IMPORTANTE (Maxi, 3/12, caso 3462 66-0434: "no le
     interesa nada de lo que tenemos"). Si lo último que escribió es un "no, gracias"
     o "no me interesa", se saca de la lista del panel y de la etiqueta. */
  const lista = (await leerEstado(env, 'importantes'))?.valor ?? [];
  const sacar = [];
  const enLista = lista.filter((id) => porId.has(id)).slice(0, 90);
  if (enLista.length) {
    /* ⚠️ NO TOCAR ESTA CONSULTA NI SACAR SU ÍNDICE (3/12/2026). Corre sola cada
       pocos minutos y, sin el índice mensajes_ultimo_por_direccion
       (esquema/014-indice-ultimo-mensaje.sql), leía ~25.000 filas por vez:
       más de 4 millones por día, casi todo el uso de D1, y Cloudflare avisó
       que estábamos por pasar el límite. Con el índice lee ~600.
       Si se cambia el WHERE (otra columna, otro orden, sacar direccion), el
       índice deja de servir y vuelve el problema. Antes de cambiarla, mirar
       el plan con: npx wrangler d1 execute manna-autos --remote --command
       "EXPLAIN QUERY PLAN <la consulta>" y que diga USING INDEX. */
    const { results: ultimos } = await env.DB.prepare(
      `SELECT m.conversacion_id AS id, m.texto FROM mensajes m
        WHERE m.conversacion_id IN (${enLista.map(() => '?').join(',')}) AND m.direccion = 'entrante'
          AND m.id = (SELECT MAX(id) FROM mensajes WHERE conversacion_id = m.conversacion_id AND direccion = 'entrante')`
    ).bind(...enLista).all();
    for (const u of ultimos ?? []) if (diceQueNo(u.texto)) sacar.push(u.id);
  }
  if (sacar.length) {
    const sacados = (await leerEstado(env, 'importantes_sacados'))?.valor ?? [];
    await guardarEstado(env, 'importantes_sacados', [...new Set([...sacados, ...sacar])].slice(-2000));
    await guardarImportantes(manosImportantes(env), lista.filter((id) => !sacar.includes(id)));
  }
  const fueraDeImportante = new Set([
    ...sacar, ...((await leerEstado(env, 'importantes_sacados'))?.valor ?? [])]);
  /* Los que salieron por 7 días sin respuesta están quietos: no vienen entre los
     recientes y hay que traerlos aparte para sacarles la etiqueta. */
  const vencidos = ((await leerEstado(env, 'importantes_vencidos'))?.valor ?? [])
    .filter((id) => fueraDeImportante.has(id) && !porId.has(id) && !puestas.has(`${id}|-${ETIQUETA_IMPORTANTE}`));
  if (vencidos.length) {
    const { results } = await env.DB.prepare(
      `SELECT id, externo_id, tipo FROM conversaciones
        WHERE id IN (${vencidos.map(() => '?').join(',')}) AND canal = 'whatsapp'`
    ).bind(...vencidos).all();
    for (const c of results ?? []) porId.set(c.id, c);
  }
  /* LAS LISTAS POR TIPO DE AUTO (Maxi, 26/12: "tampoco segmentaste a nadie"). La primera vez se
     siembra con los links de los últimos mensajes (recorrido por id, acotado). */
  let consultas = (await leerEstado(env, 'consulto_auto'))?.valor ?? {};
  if (!(await leerEstado(env, 'consulto_sembrado'))?.valor) {
    const { results } = await env.DB.prepare(
      `SELECT conversacion_id AS id, texto FROM mensajes
        WHERE id > (SELECT COALESCE(MAX(id), 0) - 4000 FROM mensajes)
          AND direccion = 'saliente' AND instr(COALESCE(texto, ''), '/auto/') > 0`
    ).all();
    for (const m of results ?? []) {
      consultas[m.id] = [...new Set([...(consultas[m.id] ?? []), ...autosDeLosLinks([m.texto])])];
    }
    await guardarEstado(env, 'consulto_auto', Object.fromEntries(Object.entries(consultas).slice(-400)));
    await guardarEstado(env, 'consulto_sembrado', true);
  }
  const deLista = Object.entries(consultas).map(([id, ids]) => [Number(id), [...new Set(ids.flatMap((a) => LISTAS_DEL_AUTO[a] ?? []))]])
    .filter(([id, listas]) => listas.some((l) => !puestas.has(`${id}|${l}`)));
  const faltan = deLista.map(([id]) => id).filter((id) => !porId.has(id)).slice(-80);
  if (faltan.length) {
    const { results } = await env.DB.prepare(
      `SELECT id, externo_id, tipo FROM conversaciones
        WHERE id IN (${faltan.map(() => '?').join(',')}) AND canal = 'whatsapp'`
    ).bind(...faltan).all();
    for (const c of results ?? []) porId.set(c.id, c);
  }
  for (const [id, listas] of deLista) if (porId.has(id)) for (const l of listas) quiero.push([id, l]);
  const vistos = new Set();
  const quitar = [...fueraDeImportante]
    .filter((id) => porId.has(id) && !fuera.has(id) && !puestas.has(`${id}|-${ETIQUETA_IMPORTANTE}`))
    .map((id) => ({ id, tel: soloDigitos(porId.get(id).externo_id), etiqueta: ETIQUETA_IMPORTANTE, accion: 'sacar' }));
  return quitar.concat(quiero.filter(([id, e]) => !(e === ETIQUETA_IMPORTANTE && fueraDeImportante.has(id))).filter(([id, e]) => {
    const clave = `${id}|${e}`;
    if (fuera.has(id) || puestas.has(clave) || vistos.has(clave)) return false;
    vistos.add(clave);
    return true;
  }).map(([id, etiqueta]) => ({ id, tel: soloDigitos(porId.get(id).externo_id), etiqueta })));
}
export function diceQueNo(texto) {
  const t = String(texto ?? '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  if (/\?/.test(t) || /\b(paso a|voy a|vamos|manana|te mando|mando|fotos|despues te|te aviso|cuando)\b/.test(t)) return false;
  return /\bno,?\s*(,\s*)?(gracias|me interesa|no me interesa)|no (estoy|ando) interesad|nada,?\s*gracias|no busco nada|no,? por ahora no|paso,? gracias/.test(t);
}

/* UNA OFERTA VA A IMPORTANTE EN EL MOMENTO (Maxi, 30/11: "Gracias por la oferta,
   Carlos. Dejame que se lo paso al equipo y lo charlamos. Lo ponés en importante").
   Sin fotos de por medio. Si Maxi lo sacó a mano, no vuelve a entrar. */
async function sumarAImportantes(env, chatId) {
  if (chatId === COLO_CHAT) return;
  const jefe = await chatDelJefe(env);
  if (jefe && jefe.id === chatId) return;
  const lista = (await leerEstado(env, 'importantes'))?.valor ?? [];
  if (lista.includes(chatId)) return;
  const sacados = (await leerEstado(env, 'importantes_sacados'))?.valor ?? [];
  if (sacados.includes(chatId)) return;
  await guardarImportantes(manosImportantes(env), [...lista, chatId]);
}

async function sumarAImportantesSiHayFotos(env, chatId, { siempre = false } = {}) {
  /* Los chats del equipo (Maxi y Colo) nunca son Importante (22/11: entró el de Maxi). */
  if (chatId === COLO_CHAT) return;
  const jefe = await chatDelJefe(env);
  if (jefe && jefe.id === chatId) return;
  const lista = (await leerEstado(env, 'importantes'))?.valor ?? [];
  if (lista.includes(chatId)) return;
  const sacados = (await leerEstado(env, 'importantes_sacados'))?.valor ?? [];
  /* Con `siempre` (la foto que llega acaba de entrar), no cuenta que se haya sacado a mano. */
  if (!siempre && sacados.includes(chatId)) return;
  const fotos = await env.DB.prepare(
    `SELECT 1 FROM mensajes WHERE conversacion_id = ? AND direccion = 'entrante'
        AND tipo IN ('imagen', 'video') LIMIT 1`
  ).bind(chatId).first();
  if (!fotos) return;
  /* REGLA NÚMERO UNO (Maxi 18/11): sólo autos y camionetas. Ni motos, ni
     lanchas o yates, ni terrenos, casas o departamentos. */
  const otro = await env.DB.prepare(
    `SELECT 1 FROM mensajes WHERE conversacion_id = ? AND direccion = 'entrante'
        AND (lower(COALESCE(texto,'')) LIKE '%yate%' OR lower(COALESCE(texto,'')) LIKE '%lancha%'
          OR lower(COALESCE(texto,'')) LIKE '%moto %' OR lower(COALESCE(texto,'')) LIKE '%terreno%'
          OR lower(COALESCE(texto,'')) LIKE '%departamento%' OR lower(COALESCE(texto,'')) LIKE '%no es un auto%')
      LIMIT 1`
  ).bind(chatId).first();
  if (otro) return;
  if (await esConsignacion(env, chatId)) return;
  await guardarImportantes(manosImportantes(env), [...lista, chatId]);
}

/* Consignación: el chat marcado 'vendedor' o, si todavía no tiene marca, el que vino del
   anuncio de consignaciones, que queda marcado para que la etiqueta le llegue sola. */
async function esConsignacion(env, chatId) {
  const anuncio = (await hayColumnaAnuncio(env)) ? ', anuncio' : '';
  const c = await env.DB.prepare(`SELECT tipo${anuncio} FROM conversaciones WHERE id = ?`).bind(chatId).first();
  if (c?.tipo) return c.tipo === 'vendedor';
  if (!vinoDelAnuncioDeConsignacion(c?.anuncio)) return false;
  await env.DB.prepare("UPDATE conversaciones SET tipo = 'vendedor' WHERE id = ? AND tipo IS NULL").bind(chatId).run();
  return true;
}

/* Sale de Importante y se le saca la etiqueta. Si después resulta permuta, vuelve a entrar. */
async function sacarDeImportantes(env, chatId) {
  const lista = (await leerEstado(env, 'importantes'))?.valor ?? [];
  if (!lista.includes(chatId)) return;
  const sacados = (await leerEstado(env, 'importantes_sacados'))?.valor ?? [];
  await guardarEstado(env, 'importantes_sacados', [...new Set([...sacados, chatId])].slice(-2000));
  await guardarImportantes(manosImportantes(env), lista.filter((id) => id !== chatId));
}

/* Lo que él escribió o dijo en la charla (sin las fotos). Entra por el índice de la charla. */
async function loQueEscribio(env, chatId) {
  const m = await env.DB.prepare(
    `SELECT group_concat(COALESCE(texto,''), ' ') AS t FROM mensajes
      WHERE conversacion_id = ? AND direccion = 'entrante' AND tipo NOT IN ('imagen','video')`
  ).bind(chatId).first();
  return m?.t ?? '';
}

/* Cliente que deja su auto (permuta o consignación) y todavía no mandó fotos (regla del 21/12:
   "este tipo de conversaciones no van a importante hasta que no pasen fotos"). Sólo frena
   la entrada por "pasar a persona": una oferta de precio por nuestro auto sigue entrando
   en el momento. Con fotos ya cargadas, no frena nada (lo decide sumarAImportantesSiHayFotos). */
async function ofreceSuAutoSinFotos(env, chatId) {
  const fotos = await env.DB.prepare(
    `SELECT 1 FROM mensajes WHERE conversacion_id = ? AND direccion = 'entrante'
        AND tipo IN ('imagen', 'video') LIMIT 1`
  ).bind(chatId).first();
  if (fotos) return false;
  const habla = await env.DB.prepare(
    `SELECT group_concat(lower(COALESCE(texto,'')), ' ') AS t FROM mensajes
      WHERE conversacion_id = ? AND direccion = 'entrante' AND tipo = 'texto'`
  ).bind(chatId).first();
  return /permut|parte de pago|consign|vender (mi|el m[ií]o|la m[ií]a)|me (lo|la) tom|toman? (mi|el|la|un|una|usad)|mi (auto|camioneta|coche|veh[ií]culo)/.test(habla?.t ?? '');
}

/* Sólo al panel, una por persona cada 24 h (Maxi, 24/11: nada por WhatsApp). */
async function avisarInstagramAMaxi(env, chat, motivo) {
  const quien = `@${chat.nombre ?? 'sin nombre'}`;
  const inicio = `ATENCIÓN INSTAGRAM\n${quien} `;
  const avisos = (await leerEstado(env, 'avisos'))?.valor ?? [];
  if (avisos.some((a) => String(a.texto).startsWith(inicio) && Date.now() - Date.parse(a.cuando) < 24 * HORAS)) return;
  await anotarAviso(env, `${inicio}${String(motivo).replace(/\s+/g, ' ').trim()}`);
}

/* ── LA NOCHE ANTES DE LA VISITA (Maxi, 6/11, antes era a la mañana) ──
   El día anterior a las 14 (antes 17 y 20) se le confirma la visita del día siguiente: si
   sigue en pie, confirmás día y hora, que los estamos esperando. Y a
   nosotros, la agenda al día. Clientes tibios, sin ser pesados: UN mensaje.
   - Al cliente: texto libre si la ventana de 24 h está abierta; si no,
     la plantilla aprobada del día con el modelo (`visita_manana` o `visita_lunes`), y la
     hora con `visita_hora` (ver src/confirmaciones.js).
   - A Maxi: "Confirmaciones de mañana" a las 20, "Mañana" a las 21 y
     "Hoy en el salón" a las 7:30.
   - Si el cliente contesta, aviso a Maxi con lo que dijo: el chat ya
     es del equipo y el bot no le responde.
   Una sola confirmación por visita. */
/* LA VISITA SIGUE EN PIE? Lee los últimos mensajes de la charla y decide si
   la visita de la agenda sigue firme. Ante la duda (o si falla la lectura),
   NO se confirma: REGLA 1 de Maxi, cero errores. */
async function laVisitaSigueEnPie(env, chatId, v) {
  try {
    if (!env.ANTHROPIC_API_KEY) return { sigue: false, motivo: 'no pude leer la charla, confirmale vos.' };
    const { results = [] } = await env.DB.prepare(
      `SELECT direccion, autor, texto, creado FROM mensajes WHERE conversacion_id = ?
          ORDER BY id DESC LIMIT 25`
    ).bind(chatId).all();
    const charla = results.reverse().map((m) => `[${m.creado}] ${m.direccion === 'entrante' ? 'CLIENTE'
      : m.autor === 'persona' ? 'EQUIPO' : 'BOT'}: ${String(m.texto ?? '').replace(/\s+/g, ' ').slice(0, 400)}`).join('\n');
    /* SIN RAZONAMIENTO Y CON EFFORT BAJO (22/12): con 300 tokens y el razonamiento
       prendido, la respuesta se cortaba antes del JSON; la lectura fallaba y el aviso
       decía "no pude leer la charla". Las demás llamadas del bot ya lo tienen. */
    const r = await clienteIA(env, 'Visita en pie').messages.create({
      model: MODELO,
      max_tokens: 800,
      thinking: { type: 'disabled' },
      output_config: { effort: 'low', format: { type: 'json_schema', schema: {
        type: 'object', additionalProperties: false,
        properties: { sigue: { type: 'boolean' }, motivo: { type: 'string' } },
        required: ['sigue', 'motivo'] } } },
      messages: [{ role: 'user', content: `Una concesionaria tiene agendada esta visita: ${v.visita}${v.auto ? `, para ver el ${v.auto}` : ''}. El día anterior a la visita le va a escribir al cliente para confirmarla. Leé los últimos mensajes de la charla y decidí si la visita SIGUE EN PIE tal como está agendada.\n\n"sigue": false si el cliente la canceló, dijo que no puede o no va, pidió pasarla a otro día u hora, si el equipo o el bot le dijeron que no venga o la reprogramaron, si ya vino, o si no queda claro. Sólo true si nada en la charla contradice la visita.\n"motivo": una frase corta en castellano para el dueño (ej. "canceló el jueves: 'al final no puedo ir'"; "sigue en pie").\n\nCHARLA:\n${charla}` }],
    });
    const dato = JSON.parse((r.content ?? []).filter((b) => b.type === 'text').map((b) => b.text).join(''));
    return { sigue: dato.sigue === true, motivo: String(dato.motivo ?? '').slice(0, 200) || 'no queda claro, confirmale vos.' };
  } catch (e) {
    /* Sólo el tipo de error: el mensaje puede traer pedazos de la charla. */
    console.error('No pude leer la charla de la visita:', e?.name ?? 'error');
    return { sigue: false, motivo: 'no pude leer la charla, confirmale vos.' };
  }
}

/* LA HORA COMO SE DICE (Maxi, 17/12: "mañana te espero a las 4 de la tarde"). */
function horaDicha(hhmm) {
  const [h, m] = String(hhmm).split(':').map(Number);
  if (!Number.isFinite(h)) return `a las ${hhmm}`;
  const h12 = h % 12 || 12;
  const min = !m ? '' : m === 30 ? ' y media' : m === 15 ? ' y cuarto' : `:${String(m).padStart(2, '0')}`;
  const parte = h < 12 ? 'de la mañana' : h === 12 ? 'del mediodía' : h < 20 ? 'de la tarde' : 'de la noche';
  return `${h12 === 1 ? 'a la' : 'a las'} ${h12}${min} ${parte}`;
}

/* Los nombres de las plantillas que Meta ya aprobó. Si Meta no responde, ninguna:
   fuera de las 24 h no se manda nada que no esté aprobado. */
async function plantillasAprobadas(env) {
  try {
    const r = await fetch(`${GRAPH}/${env.WHATSAPP_CUENTA_ID}/message_templates?fields=name,status&limit=200`,
      { headers: { authorization: `Bearer ${env.WHATSAPP_TOKEN}` } });
    if (!r.ok) return new Set();
    const d = await r.json();
    return new Set((d.data ?? []).filter((t) => t.status === 'APPROVED').map((t) => t.name));
  } catch (e) {
    console.error('No pude leer las plantillas de Meta:', e?.name ?? 'error');
    return new Set();
  }
}

async function confirmarVisitasDeManana(env) {
  /* APAGADA NO LE ESCRIBE A NADIE (Maxi, 5/11). */
  const cfgVisitas = await configDelBot(env);
  if (!cfgVisitas.encendida) return;
  const agenda = (await leerEstado(env, 'agenda'))?.valor ?? [];
  /* LUNES A VIERNES, LAS DE MAÑANA. SÁBADO, LAS DEL DOMINGO Y EL LUNES.
     DOMINGO, NADA: las del lunes ya salieron (Maxi, 6/11). */
  const diaDeHoy = new Date(Date.now() - 3 * HORAS).getUTCDay();
  const saltos = diaDeHoy === 0 ? [] : diaDeHoy === 6 ? [1, 2] : [1];
  const fechaEn = (n) => diaDeBsAs(new Date(Date.now() + n * 24 * HORAS).toISOString().replace('T', ' ').slice(0, 19));
  const fechas = Object.fromEntries(saltos.map((n) => [fechaEn(n), n === 1 ? 'mañana' : 'el lunes']));
  const aRecordar = agenda.filter((v) => fechas[v.visita.slice(0, 10)]);
  if (!aRecordar.length) return;
  const aprobadas = await plantillasAprobadas(env);
  const lineas = [];
  /* Y A MAXI, LO QUE VA A PASAR (Maxi, 28/12: "el día anterior le mandás al cliente
     la confirmación y me mandás a mí el mensaje de lo que va a pasar mañana"). Va
     cada visita de la agenda, aunque al cliente no le haya salido nada. */
  const paraElEquipo = [];
  for (const v of aRecordar) {
    const cuandoEs = fechas[v.visita.slice(0, 10)];
    const c = await env.DB.prepare('SELECT id, canal, externo_id, nombre FROM conversaciones WHERE id = ?')
      .bind(v.chat).first();
    if (!c) continue;
    /* SI CONFIRMÓ HOY NO HACE FALTA (Maxi, 6/11): el recordatorio es para los que
       quedaron de antes y por ahí se olvidaron. */
    if (v.confirmadaEl && diaDeBsAs(v.confirmadaEl) === diaDeBsAs()) {
      lineas.push(`${fichaDeVisita(v)}\nConfirmó hoy: no le mandé el recordatorio.`);
      if (!v.avisoConfirmada) {
        v.avisoConfirmada = diaDeBsAs();
        paraElEquipo.push({ c, v, nota: 'Confirmó hoy', neutra: false });
      }
      continue;
    }
    /* A TODOS LOS QUE VIENEN, AUNQUE LOS HAYA ATENDIDO EL EQUIPO (Maxi, 14/12:
       "le mandás confirmación a todos los que vienen el jueves. Sea por
       WhatsApp, Instagram o Messenger"). Lo del 27/11 ("si yo hablé con un
       cliente para que no venga no le escribas") lo cubre la lectura de la
       charla de abajo: si el equipo le dijo que no venga o la movió, no sale. */
    /* ANTES DE CONFIRMAR, LEER LA CHARLA (Maxi, 27/11: "antes de confirmar una
       visita mirá los últimos mensajes con el cliente. Quizás cancelamos o
       canceló él"). Si se canceló, se movió o no queda claro, no sale nada. */
    if (!v.confirmacion) {
      const enPie = await laVisitaSigueEnPie(env, c.id, v);
      if (!enPie.sigue) {
        lineas.push(`${fichaDeVisita(v)}\nNo le mandé la confirmación: ${enPie.motivo}`);
        paraElEquipo.push({ c, v, nota: `No le mandé la confirmación: ${enPie.motivo}`, neutra: true });
        continue;
      }
    }
    let enviada = Boolean(v.confirmacion);
    let enviadaAhora = false;
    let preguntoHora = false;
    /* INSTAGRAM Y MESSENGER TAMBIÉN (Maxi, 31/10: "lo que agendás por
       Instagram o Facebook, es todo lo mismo"). Ahí no hay plantillas:
       sólo se puede escribir si la persona habló en las últimas 23 horas.
       Si no, se lo confirma el equipo. */
    /* Escribió en las últimas 23 horas: va el texto libre. Si no, por WhatsApp va la
       plantilla "Hola, cómo estás? Todo bien?" (Maxi, 17/12), que abre la charla y
       no pide hora. Sin la ventana, por Instagram o Facebook no se escribe. */
    const escribioHace23h = Boolean(await env.DB.prepare(
      `SELECT 1 FROM mensajes WHERE conversacion_id = ? AND direccion = 'entrante'
          AND creado > datetime('now','-23 hours') LIMIT 1`
    ).bind(c.id).first());
    const hora = v.visita.length > 10 ? v.visita.slice(11, 16) : null;
    if (!enviada && (c.canal === 'whatsapp' || escribioHace23h) && canalActivo(cfgVisitas, c.canal)) {
      /* EL TEXTO LO ELIGIÓ MAXI (17/12): siempre sin hora, "Mañana te esperamos con el
         [modelo] listo!". Si no tiene la hora confirmada, un segundo mensaje, con la
         pausa normal entre partes, le pregunta a qué hora puede venir. Si contesta antes,
         la cola corta ese segundo mensaje (ver `Envios.alarm`). */
      /* FUERA DE LAS 24 H TAMBIÉN (Maxi, 22/12): la plantilla aprobada con el modelo, y la
         pregunta de la hora como plantilla. Antes salía sólo el saludo "Hola, cómo estás?
         Todo bien?" y la confirmación se perdía. Ver src/confirmaciones.js. */
      const pasos = pasosDeConfirmacion({ canal: c.canal, cuandoEs, auto: v.auto,
        pideHora: !hora || v.aConfirmar, escribioHace23h, pausa: PAUSA_ENTRE_PARTES });
      /* SI META TODAVÍA NO APROBÓ LA PLANTILLA, NO SE MANDA NADA Y SE AVISA. Con la ventana
         abierta el texto libre no la necesita. */
      const falta = !escribioHace23h && pasos.find((p) => p.plantilla && !aprobadas.has(p.plantilla));
      if (falta) {
        lineas.push(`${fichaDeVisita(v)}\nNo le mandé la confirmación: Meta todavía no aprobó la plantilla ${falta.plantilla}.`);
        paraElEquipo.push({ c, v, neutra: true,
          nota: 'No le salió la confirmación porque Meta no aprobó el texto, escribile vos' });
        continue;
      }
      const visto = (await env.DB.prepare(
        `SELECT COALESCE(MAX(id), 0) AS n FROM mensajes WHERE conversacion_id = ? AND direccion = 'entrante'`
      ).bind(c.id).first())?.n ?? 0;
      /* Si el primer mensaje no sale, que a Maxi no le parezca que no contestó. */
      pasos[0].confirmacionDe = c.id;
      await env.ENVIOS.get(env.ENVIOS.idFromName(`visita-${c.id}`)).encolar(
        { id: c.id, canal: c.canal, externo_id: c.externo_id },
        pasos,
        'ia', visto, 1);
      v.confirmacion = new Date().toISOString();
      enviada = true;
      enviadaAhora = true;
      preguntoHora = (!hora || v.aConfirmar) && (c.canal === 'whatsapp' || escribioHace23h);
    }
    /* Fuera de las 24 h sale la plantilla aprobada, con el modelo (y la hora, si falta). Se lo decimos a Maxi. */
    const fueraDeVentana = enviadaAhora && !escribioHace23h;
    /* Si salió la confirmación, a Maxi no le va nada hasta que el cliente conteste. */
    if (!enviada) paraElEquipo.push({ c, v, neutra: true, nota: 'No le mandé la confirmación, confirmale vos' });
    lineas.push(`${fichaDeVisita(v)}${v.aConfirmar && !enviada ? '\nEs a confirmar: no le mandé nada.' : enviada ? (fueraDeVentana ? (preguntoHora ? '\nHace más de 24 horas que no escribe: le mandé la confirmación con la plantilla, y la pregunta de la hora con otra.' : '\nHace más de 24 horas que no escribe: le mandé la confirmación con la plantilla.') : preguntoHora ? '\nLe mandé la confirmación. Después le pregunto a qué hora viene.' : '\nLe mandé la confirmación.') : '\nConfirmale vos: no escribió en las últimas 23 horas y por Instagram o Facebook no se le puede mandar.'}`);
  }
  await guardarEstado(env, 'agenda', agenda);
  if (lineas.length) await anotarAviso(env, `*RECORDATORIOS DE VISITA*\n\n${lineas.join('\n\n')}`);
  for (const { c, v, nota, neutra } of paraElEquipo) {
    await avisarVisitaPorWhatsapp(env, c, v, { nota, neutra }).catch((e) => anotarAviso(env,
      `No pude mandarte por WhatsApp la visita del ${v.visita.slice(0, 10)}: ${String(e?.message ?? e).slice(0, 150)}`));
  }
}

/* RECORDATORIOS PARA MAXI (31/10): "el martes escribile a Federico".
   Corren en el reloj del Worker, así que salen aunque nadie tenga la
   compu prendida. En el panel se ven en verde: es algo para hacer. */
async function recordatoriosDeHoy(env) {
  await programadosDeHoy(env);
  const todos = (await leerEstado(env, 'recordatorios'))?.valor ?? [];
  const toca = (r) => aMs(r.cuando) <= Date.now();
  const ahora = todos.filter(toca);
  if (!ahora.length) return;
  await guardarEstado(env, 'recordatorios', todos.filter((r) => !toca(r)));
  for (const r of ahora) await anotarAviso(env, `*PARA HACER HOY*\n${r.texto}`, { tipo: 'hacer' });
}

/* QUIÉN BUSCA QUÉ (Maxi, 2/11: "deciles que los mantenemos al tanto").
   Lo que alguien pidió y no tenemos queda anotado. Cuando se publica un
   auto, Claude mira la lista y avisa en Para hacer a quién le sirve. */
async function anotarBuscado(env, chatId, busca) {
  const ya = (await leerEstado(env, 'buscados'))?.valor ?? [];
  const resto = ya.filter((b) => b.chat !== chatId);
  await guardarEstado(env, 'buscados', [...resto, { chat: chatId, busca, desde: new Date().toISOString() }].slice(-150));
}

async function aQuienLeSirve(env, autoId) {
  const buscados = (await leerEstado(env, 'buscados'))?.valor ?? [];
  if (!buscados.length || !env.ANTHROPIC_API_KEY) return;
  const a = await env.DB.prepare('SELECT id, marca, modelo, anio, km, precio, moneda, transmision, combustible FROM autos WHERE id = ?')
    .bind(autoId).first();
  if (!a) return;
  const client = clienteIA(env, 'Buscados');
  const r = await client.messages.create({
    model: MODELO, max_tokens: 600,
    output_config: { effort: 'low', format: { type: 'json_schema', schema: {
      type: 'object', properties: { sirve: { type: 'array', items: { type: 'integer' } } },
      required: ['sirve'], additionalProperties: false } } },
    messages: [{ role: 'user', content: `Entró este auto: ${a.marca} ${a.modelo} ${a.anio ?? ''}, ${a.km ?? '?'} km, ${a.transmision ?? ''} ${a.combustible ?? ''}, ${a.moneda ?? ''} ${a.precio ?? ''}.
Esto busca cada cliente (número: lo que busca):
${buscados.map((b, i) => `${i}: ${b.busca}`).join('\n')}
Devolvé en "sirve" los números de los clientes a los que este auto les sirve de verdad (tipo de auto, presupuesto, caja, lo que pidieron). Ante la duda, no.` }],
  });
  let sirve = [];
  try { sirve = JSON.parse((r.content ?? []).find((b) => b.type === 'text')?.text ?? '{}').sirve ?? []; } catch { return; }
  for (const i of sirve) {
    const b = buscados[i];
    const chat = b && await env.DB.prepare('SELECT id, canal, externo_id, nombre FROM conversaciones WHERE id = ?').bind(b.chat).first();
    if (chat) await anotarAviso(env, `*PARA HACER HOY*\nEntró ${a.marca} ${a.modelo} ${a.anio ?? ''} y le puede servir a ${lineaDe(chat, LISTAS.permuta, `buscaba: ${b.busca}`)}`, { tipo: 'hacer' });
  }
}

/* RESPUESTAS PROGRAMADAS (Maxi, 31/10: "respondé esto mañana a las 11").
   A la hora, si la ventana de 24 h está abierta, salen solas, en partes.
   Si se cerró, Meta no deja escribir sin plantilla: quedan en la Agenda,
   en verde, con el texto listo para que Maxi lo mande desde el teléfono. */
const aSqlite = (iso) => new Date(iso).toISOString().slice(0, 19).replace('T', ' ');

async function programadosDeHoy(env) {
  if (!(await configDelBot(env)).encendida) return;
  const todos = (await leerEstado(env, 'programados'))?.valor ?? [];
  const toca = (p) => aMs(p.cuando) <= Date.now();
  const ahora = todos.filter(toca);
  if (!ahora.length) return;
  await guardarEstado(env, 'programados', todos.filter((p) => !toca(p)));
  for (const p of ahora) {
    const chat = await env.DB.prepare('SELECT id, canal, externo_id, nombre FROM conversaciones WHERE id = ?')
      .bind(p.chat).first();
    if (!chat) continue;
    const abierta = await env.DB.prepare(
      `SELECT 1 FROM mensajes WHERE conversacion_id = ? AND direccion = 'entrante'
          AND creado > datetime('now','-23 hours') LIMIT 1`
    ).bind(chat.id).first();
    try {
      if (!abierta) {
        /* SI LA CHARLA SIGUIÓ DESPUÉS DE PROGRAMARLO, YA NO ES UNA TAREA
           (Maxi, 4/11: le cargaba pedirle fotos a uno con el que ya había
           hablado y quedó en nada). */
        const siguio = p.creado && await env.DB.prepare(
          `SELECT 1 FROM mensajes WHERE conversacion_id = ? AND creado > ? LIMIT 1`
        ).bind(chat.id, aSqlite(p.creado)).first();
        if (siguio) continue;
        throw new Error('ventana cerrada');
      }
      await mandarRespuesta(env, chat, { partes: p.partes, autor: 'persona' });
    } catch (e) {
      await anotarAviso(env, `*PARA HACER HOY*\nMandale esto a ${lineaDe(chat, LISTAS.permuta, '')}`
        + `(${String(e?.message ?? e).includes('ventana') ? 'WhatsApp no deja que lo mande el sistema: pasaron más de 24 h' : 'no salió'}):\n\n${p.partes.join('\n\n')}`, { tipo: 'hacer' });
    }
  }
}

async function hoyEnElSalon(env) {
  const agenda = (await leerEstado(env, 'agenda'))?.valor ?? [];
  const deHoy = agenda.filter((v) => v.visita.slice(0, 10) === diaDeBsAs());
  if (deHoy.length) {
    await anotarAviso(env, `*HOY EN EL SALÓN*\n\n${deHoy.map(fichaDeVisita).join('\n\n')}`);
  }
}

async function agendaDeManana(env) {
  const agenda = (await leerEstado(env, 'agenda'))?.valor ?? [];
  const manana = diaDeBsAs(new Date(Date.now() + 24 * HORAS).toISOString().replace('T', ' ').slice(0, 19));
  const deManana = agenda.filter((v) => v.visita.slice(0, 10) === manana);
  if (deManana.length) {
    await anotarAviso(env, `*MAÑANA*\n\n${deManana.map(fichaDeVisita).join('\n\n')}`);
  }
}

/* EL RESUMEN DE LAS 23 PARA MAXI (Maxi, 6/11): las visitas, en orden, con el auto,
   los datos útiles y si quedaron a menos de 45 minutos. De lunes a viernes, las de
   mañana. El sábado, las del domingo y el lunes. El domingo no sale. Lo arma el
   código: es la agenda tal cual, sin inventar nada. */
async function textoVisitasDe(env, agenda, enDias) {
  const manana = diaDeBsAs(new Date(Date.now() + enDias * 24 * HORAS).toISOString().replace('T', ' ').slice(0, 19));
  const citas = agenda.filter((v) => v.visita.slice(0, 10) === manana)
    .sort((a, b) => (a.visita.slice(11) || '99').localeCompare(b.visita.slice(11) || '99'));
  if (!citas.length) return null;
  const dia = new Date(`${manana}T12:00:00-03:00`).toLocaleDateString('es-AR', {
    weekday: 'long', day: 'numeric', month: 'numeric', timeZone: 'America/Argentina/Buenos_Aires' });
  const aMin = (v) => (v.visita.length > 10 ? Number(v.visita.slice(11, 13)) * 60 + Number(v.visita.slice(14, 16)) : null);
  const lineas = [];
  for (const [i, v] of citas.entries()) {
    const antes = i ? aMin(citas[i - 1]) : null;
    const ahora = aMin(v);
    const cerca = antes !== null && ahora !== null && ahora - antes < 45 ? `\nOjo: ${ahora - antes} minutos después de la anterior.` : '';
    lineas.push(`${i + 1}. ${await fichaClara(env, v)}${cerca}`);
  }
  return `*VISITAS DE MAÑANA* · ${dia}\n\n${lineas.join('\n\n')}`;
}

async function textoVisitasDeLaNoche(env, agenda) {
  const hoy = new Date(Date.now() - 3 * HORAS).getUTCDay();
  const dias = hoy === 0 ? [] : hoy === 6 ? [1, 2] : [1];
  return (await Promise.all(dias.map((n) => textoVisitasDe(env, agenda, n)))).filter(Boolean).join('\n\n') || null;
}

async function resumenDeLaNoche(env) {
  const texto = await textoVisitasDeLaNoche(env, (await leerEstado(env, 'agenda'))?.valor ?? []);
  if (!texto) return;
  await anotarAviso(env, texto);
  const jefe = await chatDelJefe(env);
  if (!jefe) return;
  const abierta = await env.DB.prepare(
    `SELECT 1 FROM mensajes WHERE conversacion_id = ? AND direccion = 'entrante'
        AND creado > datetime('now','-23 hours') LIMIT 1`
  ).bind(jefe.id).first();
  if (!abierta) {
    await anotarAviso(env, 'El resumen de las 23 no te llegó por WhatsApp: no escribiste al número en las últimas 23 horas. Está acá en el panel.');
    return;
  }
  const id = await mandarUno(env, jefe, texto);
  await guardarSaliente(env, jefe.id, texto, 'ia', id);
}

async function recordarVisitas(env) {
  const agenda = (await leerEstado(env, 'agenda'))?.valor ?? [];
  const ahora = Date.now();
  let cambio = false;
  for (const v of agenda) {
    if (v.recordada || v.visita.length <= 10) continue;
    const falta = aMs(v.visita) - ahora;
    if (falta > 0 && falta <= 1.5 * HORAS) {
      await escribirleAlJefe(env, `En un rato tenés visita\n${fichaDeVisita(v)}` + (v.motivo ? `\n${v.motivo}` : ''));
      v.recordada = true;
      cambio = true;
    }
  }
  if (cambio) await guardarEstado(env, 'agenda', agenda);
}

async function buenDia(env, { aPedido = false, porPanel = false, devolver = false } = {}) {
  if (!env.ANTHROPIC_API_KEY || !soloDigitos(env.SUPERVISOR_WHATSAPP)) return;
  const jefe = await chatDelJefe(env);

  const hoy = diaDeBsAs();
  const agenda = ((await leerEstado(env, 'agenda'))?.valor ?? [])
    .filter((v) => v.visita.slice(0, 10) >= hoy);
  const consultas = (await leerEstado(env, 'consultas'))?.valor ?? [];
  /* LO QUE MAXI SACÓ, LO DEL EQUIPO Y LO MARCADO "NO VA" NO ENTRA (24/11: el resumen
     traía a gente que había sacado esa mañana, su propio chat y el número de Manna). */
  const sacadosRes = new Set((await leerEstado(env, 'importantes_sacados'))?.valor ?? []);
  const cancRes = (await leerEstado(env, 'visitas_canceladas'))?.valor ?? {};
  const fueraRes = (c) => !c || (cancRes[c.id] && Date.now() - Date.parse(cancRes[c.id]) < 4 * 24 * HORAS) || c.id === jefe?.id || c.id === COLO_CHAT || sacadosRes.has(c.id)
    || String(c.nota ?? '').startsWith('NO VA')
    || soloDigitos(c.externo_id) === soloDigitos(env.SUPERVISOR_WHATSAPP) || soloDigitos(c.externo_id).endsWith('1176703813') || soloDigitos(c.externo_id).endsWith('1176774237');
  const { results: tasar0 } = await env.DB.prepare(
    `SELECT id, canal, externo_id, nombre, nota FROM conversaciones
      WHERE nota LIKE ? AND ultimo > datetime('now','-14 days') LIMIT 25`
  ).bind(`${PARA_TASAR}%`).all();
  const tasar = (tasar0 ?? []).filter((c) => !fueraRes(c)).slice(0, 15);

  /* Las charlas de los últimos tres días, para leer quién está caliente
     y qué oportunidades hay. Los últimos mensajes de cada una alcanzan. */
  const { results: chats } = await env.DB.prepare(
    `SELECT id, canal, externo_id, nombre, humano, nota FROM conversaciones
      WHERE ultimo > datetime('now','-36 hours') AND id != ?
      ORDER BY (nota IS NULL), (canal != 'whatsapp'), ultimo DESC LIMIT 40`
  ).bind(jefe?.id ?? 0).all();
  const charlas = [];
  for (const c of (chats ?? []).filter((x) => !fueraRes(x))) {
    const { results: ms } = await env.DB.prepare(
      `SELECT direccion, autor, texto, creado FROM mensajes WHERE conversacion_id = ? AND texto IS NOT NULL
        ORDER BY creado DESC, id DESC LIMIT 10`
    ).bind(c.id).all();
    charlas.push(`### ${quienEs(c)}${c.humano ? ' (lo atiende el equipo)' : ''}${c.nota ? ` · ${c.nota}` : ''}\n` +
      (ms ?? []).reverse().map((m) =>
        `[${String(m.creado).slice(5, 16)}] ${m.direccion === 'entrante' ? 'Cliente' : m.autor === 'ia' ? 'Bot' : 'Equipo'}: ${m.texto.slice(0, 180)}`).join('\n'));
  }
  const { results: autos } = await env.DB.prepare(
    `SELECT marca, modelo, anio, km, precio, moneda FROM autos WHERE estado = 'publicado'`
  ).all().catch(() => ({ results: [] }));

  const client = clienteIA(env, 'Resumen');
  const r = await client.messages.create({
    model: MODELO,
    max_tokens: 8000,
    /* SIN PENSAR: para resumir no hace falta y se comía todo el espacio. */
    thinking: { type: 'disabled' },
    output_config: { effort: 'low' },
    system: `Sos la mano derecha comercial de Maxi, dueño de Manna Selected (autos
seleccionados, Barracas). ${aPedido ? 'Te pidió el resumen del día' : 'Son las 8:30 y le mandás el resumen para arrancar el día'} por
WhatsApp. Pensá como el mejor gerente de ventas: qué hay que hacer hoy
para vender más.

EL FORMATO ES EL DE MAXI. Cada cliente en UNA línea, exactamente así, sin
viñetas ni guiones al principio:
+54 9 11 1234-5678, Juan (Para tasar)  Peugeot 2008 2020, 99.000 km → Hilux GR
Primero el teléfono y el nombre tal como vienen. Entre paréntesis, LA LISTA
DE WHATSAPP DE MAXI donde va ese chat, con estos nombres exactos:
- Importante: TODO lo que necesita que intervenga una persona hoy: para
  tasar (permuta o consignación con datos o fotos), chats pasados al
  equipo, consultas sin contestar, negociaciones, visitas por confirmar,
  y cualquier cliente caliente para cerrar
- Visita posible: quiere venir o ya tiene día
- Consignaciones Posibles: quiere que le vendamos su auto, pero todavía
  no pasó datos ni fotos
- Posible Comprador: pregunta por un auto, sin auto para entregar
- Cliente potencial: interés todavía tibio
- Reservado: ya reservó
Después, su auto con año y km → el auto que le interesa, o en pocas
palabras qué hay que hacer. Los títulos de cada parte, solos en su línea.
NO DEJES AFUERA A NADIE que esté para tasar, con visita o esperando
respuesta: cada uno aparece en alguna parte.

Hoy es ${hoyEnBsAs()}.

ARMÁ EL MENSAJE IGUAL A ESTE MODELO (es el que Maxi aprobó, 29/10): los
mismos títulos en negrita con asteriscos, en este orden, y sólo las
partes que tengan algo. Los datos del modelo son inventados; usá los
reales.

*RESUMEN JUEVES 29/10*

*HOY EN EL SALÓN*
+54 9 11 1234-5678, Carla (Visita posible)  Quiere ver el C300 hoy a la tarde o mañana a la mañana. Confirmale horario.

*DOMINGO 1/11*
+54 9 2345 67-8901 (Importante)  10:00 h  Chevrolet Cruze 2020, 105.000 km → Ranger LTD. Quiere un rango por su auto antes de venir.

*RESPONDER PRIMERO*
+54 9 11 2222-3333, Enrique (Importante)  Mercedes-Benz C 400 2018, 85.000 km → C300. Fotos pendientes.
+54 9 11 4444-5555 (Importante)  BMW 330i 2008, 158.000 km → C300. Ojo: más de 150.000 km.

*PARA AGENDAR*
+54 9 11 6666-7777 (Posible Comprador)  GLA 200, compra directa de contado. Falta día de visita.

*SIN RESPUESTA DEL CLIENTE*
+54 9 11 8888-9999 (Cliente potencial)  C300 Cabrio.

*INSTAGRAM*
@usuario (Cliente potencial)  Comentó "Info?" en el C300. Sin respuesta.

*TENER EN CUENTA*
+54 9 11 1111-2222, Gonzalo (Lo atiende el equipo)  Ofrece un lote en Ezeiza como parte de pago.

*OPORTUNIDADES*
Ranger LTD: 3 consultas hoy. Hay demanda.

Cómo llenar cada parte:
- El título lleva el día de hoy. Las visitas de hoy en "HOY EN EL
  SALÓN"; las de otros días, cada día con su propio título.
- "RESPONDER PRIMERO": los que esperan respuesta nuestra, el más caliente
  arriba, con qué hay que contestarle.
- "PARA AGENDAR": los que quieren venir y no tienen día.
- "SIN RESPUESTA DEL CLIENTE": los que dejaron de contestar.
- "INSTAGRAM": lo de Instagram y Facebook que quedó pendiente.
- "TENER EN CUENTA": lo que no es urgente pero no hay que olvidar.
- "OPORTUNIDADES": lo que puede ser plata (demanda de un auto, un auto
  que nos ofrecen que encaja con lo que otro busca, una consignación
  posible, una permuta que cierra con el stock).
- Si un auto que ofrecen tiene más de 150.000 km, agregá "Ojo: más de
  150.000 km". Si un cliente pidió un horario para que lo llamen,
  ponelo.
- SÓLO LO VIGENTE. Mirá la fecha de cada mensaje: una visita "de hoy" que
  era de ayer ya pasó, alguien que "está en la puerta" ayer ya vino, y lo
  que el equipo ya resolvió no va. Nunca repitas a un cliente en dos
  partes ni pongas líneas de "ya figura arriba". Los teléfonos, tal cual
  vienen: nunca inventes ni completes uno.
- LAS VISITAS SALEN SÓLO DE "VISITAS" (la agenda). Una visita que aparece en una charla
  pero no está en la agenda se canceló o ya pasó: no va (24/11, Claudio).
- "SIN RESPUESTA" SÓLO SI EL ÚLTIMO MENSAJE ES DEL CLIENTE. Si lo último lo dijo el Bot o
  el Equipo, ya le contestamos: nunca pongas "sin respuesta" (24/11, Christian Sayar).
- Nunca pongas como cliente a Maxi, a Colo ni al número de Manna.
Si no hay nada en una parte, no la pongas. Si no hay nada en ninguna,
escribí sólo "${aPedido ? 'Hoy no hay nada pendiente' : 'Buen día. Hoy sin novedades'}".`,
    messages: [{ role: 'user', content:
      `VISITAS\n${agenda.map((v) => `${v.visita} · ${v.quien} · ${v.auto ?? ''} · ${v.condiciones ?? v.motivo ?? ''}`).join('\n') || '(ninguna)'}\n\n` +
      `PARA TASAR\n${(tasar ?? []).map((c) => `${quienEs(c)}: ${c.nota}`).join('\n') || '(ninguno)'}\n\n` +
      `CONSULTAS SIN CONTESTAR\n${consultas
        /* Sin las de gente que Maxi sacó o canceló, y sin las de más de 7 días (24/11: volvió una vieja de Santiago). */
        .filter((c) => !sacadosRes.has(c.chat) && !cancRes[c.chat] && (!c.cuando || Date.now() - Date.parse(c.cuando) < 7 * 24 * HORAS))
        .map((c) => `${c.n}. ${c.pregunta}`).join('\n') || '(ninguna)'}\n\n` +
      `STOCK\n${(autos ?? []).map((a) => `${a.marca} ${a.modelo} ${a.anio} · ${a.km} km · ${a.moneda} ${a.precio}`).join('\n')}\n\n` +
      `CHARLAS DE LAS ÚLTIMAS 36 HORAS (cada mensaje con su fecha y hora UTC; Buenos Aires es UTC-3)\n\n${charlas.join('\n\n')}` }],
  });
  const texto = (r.content ?? []).filter((b) => b.type === 'text').map((b) => b.text).join('').trim();
  /* VACÍO NO ES "NADA QUE CONTAR": es que se cortó (30/10: se gastaba el
     espacio pensando y no escribía nada). Que se note. */
  if (!texto) throw new Error(`Claude no escribió el resumen (corte: ${r.stop_reason})`);
  if (texto) await escribirleAlJefe(env, texto, { respuesta: aPedido && !porPanel });
  if (devolver) return texto;
}

/* LA LISTA DEL DÍA, SÓLO PARA MAXI (Maxi, 17/11: "me lo tenés que mandar al
   2494, más resumido, con los importantes y las visitas posibles solamente").
   De lunes a viernes a las 8. A Colo ya no le va. */
async function armarListaDelDia(env) {
  const jefe = await chatDelJefe(env);
  const hoy = diaDeBsAs();
  const agenda = ((await leerEstado(env, 'agenda'))?.valor ?? []).filter((v) => v.visita.slice(0, 10) >= hoy);
  const fila = (id) => env.DB.prepare(
    'SELECT id, canal, externo_id, nombre, nota, tipo FROM conversaciones WHERE id = ?').bind(id).first();
  const diaDe = (v) => `${new Date(`${v.visita.slice(0, 10)}T12:00:00-03:00`).toLocaleDateString('es-AR',
    { weekday: 'long', day: 'numeric', month: 'numeric', timeZone: 'America/Argentina/Buenos_Aires' })}${
    v.visita.length > 10 ? ` a las ${v.visita.slice(11, 16)}` : ', falta confirmar la hora'}`;

  /* IMPORTANTE = LA LISTA QUE LLEVA MAXI (18/11: "al único que le pegaste es a la Hilux").
     No la adivina nadie: son los chats guardados en 'importantes' (los que tienen la
     etiqueta Importante en su WhatsApp y esperan la tasación). Se cargan y se sacan por
     /api/admin/importantes. Si además tienen visita, va en el mismo renglón. */
  const ids = (await leerEstado(env, 'importantes'))?.valor ?? [];
  const yaEstan = new Set();
  const fichas = [];
  for (const id of ids) {
    const c = await fila(id);
    if (!c) continue;
    const fotos = await env.DB.prepare(
      `SELECT COUNT(*) AS n FROM mensajes WHERE conversacion_id = ? AND direccion = 'entrante'
          AND tipo IN ('imagen', 'video')`).bind(c.id).first();
    const { results: ms } = await env.DB.prepare(
      `SELECT direccion, autor, tipo, texto, creado FROM mensajes WHERE conversacion_id = ?
        ORDER BY creado DESC, id DESC LIMIT 16`).bind(c.id).all();
    const visita = agenda.find((v) => v.chat === c.id);
    fichas.push({ id: c.id, quien: quienEs(c), conFotos: fotos?.n > 0, nota: c.nota,
      texto: `### id ${c.id} · ${quienEs(c)} · ${c.nota ?? ''}${visita ? ` · VISITA: ${diaDe(visita)}` : ''}\n` +
        (ms ?? []).reverse().map((m) => `[${String(m.creado).slice(5, 16)}] ${m.direccion === 'entrante' ? 'Cliente'
          : m.autor === 'ia' ? 'Bot' : 'Equipo'}: ${m.texto ? m.texto.slice(0, 200) : `[${m.tipo ?? 'mensaje'}]`}`).join('\n') });
    yaEstan.add(c.id);
  }
  /* EL RENGLÓN DE CADA IMPORTANTE DICE EN QUÉ QUEDÓ LA CHARLA (Maxi, 18/11: "leé la
     conversación: quedó en que lo piensa"). Quiénes van lo decide la lista fija; el
     grupo (Tasar o Esperando fotos) lo deciden las fotos; el modelo sólo escribe el renglón. */
  const renglon = new Map();
  if (fichas.length) {
    const client = clienteIA(env, 'Lista del día');
    const r = await client.messages.create({
      model: MODELO,
      /* 24/11: con 25 clientes el JSON se cortaba a los 3000 tokens, no se podía leer y
         a Maxi le llegó "ofrece su auto" en cada renglón. */
      max_tokens: 12000,
      thinking: { type: 'disabled' },
      output_config: { effort: 'medium' },
      system: `Para cada cliente de abajo (gente que ofrece su auto en permuta o consignación a Manna
Selected), escribí UN renglón corto y claro: su auto (marca, modelo, año, km), si es permuta (por
cuál auto) o consignación, y EN QUÉ QUEDÓ LA CHARLA leyendo los últimos mensajes: por ejemplo
"quedó en que lo piensa", "ya le escribimos, esperamos que responda", "el valor se lo damos cuando
venga el sábado 28", "avisa cuando pasa por acá y ahí le damos la diferencia", "no contestó más,
hay que insistirle". Si tiene VISITA, poné el día. Sólo lo que dicen los mensajes, sin inventar.
Y TERMINÁ CADA RENGLÓN CON LA TAREA DEL EQUIPO, para organizar el día (Maxi, 18/11: "que me pongas
la tarea"): "Tarea: ...". Ejemplos: "Tarea: insistirle para que lo deje en consignación" (si
pidió que le recomendemos precio o dejó de contestar), "Tarea: tasar y pasarle la diferencia",
"Tarea: esperar que responda", "Tarea: darle el valor cuando venga el sábado 28", "Tarea: pedirle
las fotos". Sin "sin visita" ni datos de relleno.
EN CONSIGNACIÓN, SI PIDIÓ QUE LE RECOMENDEMOS UN PRECIO O NO DEFINIÓ CUÁNTO PIDE, la tarea es
"Tarea: insistirle para que lo deje en consignación" (Maxi, 18/11, caso Yair). Nunca "pasarle un precio".
Respondé SÓLO un JSON: {"<id>": "renglón", ...} con todos los ids.`,
      messages: [{ role: 'user', content: fichas.map((f) => f.texto).join('\n\n') }],
    });
    const crudo = (r.content ?? []).filter((b) => b.type === 'text').map((b) => b.text).join('');
    try {
      const j = JSON.parse(crudo.slice(crudo.indexOf('{'), crudo.lastIndexOf('}') + 1));
      for (const [k, v] of Object.entries(j)) renglon.set(Number(k), String(v).replace(/\s+/g, ' ').trim());
    } catch {
      /* SI EL JSON VINO CORTADO, se rescata renglón por renglón lo que llegó entero. */
      for (const m of crudo.matchAll(/"(\d+)"\s*:\s*"((?:[^"\\]|\\.)*)"/g)) {
        renglon.set(Number(m[1]), m[2].replace(/\\"/g, '"').replace(/\s+/g, ' ').trim());
      }
    }
  }
  /* SIN RENGLÓN, LA NOTA DEL CHAT (auto, km, por cuál); nunca "ofrece su auto" solo. */
  const deNota = (f) => String(f.nota ?? '').replace(/^Para (tasar|cotizar) \([^)]*\):\s*/, '').replace(/\s+/g, ' ').trim().slice(0, 220);
  const linea = (f) => `${f.quien}: ${renglon.get(f.id) || deNota(f) || 'ofrece su auto (abrí el chat).'}`;
  const tasar = fichas.filter((f) => f.conFotos).map(linea);
  const sinFotos = fichas.filter((f) => !f.conFotos).map(linea);
  const importantes = [
    tasar.length ? `Tasar:\n${tasar.join('\n')}` : '',
    sinFotos.length ? `Esperando fotos:\n${sinFotos.join('\n')}` : '',
  ].filter(Boolean);

  /* VISITAS POSIBLES = LA AGENDA DEL PANEL, y nada más (Maxi, 18/11: "visita posible es
     visita posible" y "las visitas posibles van a la agenda del panel"). */
  const visitas = [];
  /* TODAS LAS VISITAS, aunque ya estén arriba en Importante (24/11: faltó la del
     sábado de Jorge y Maxi lo marcó: "te falta el del sábado"). */
  for (const v of agenda) {
    const c = v.chat ? await fila(v.chat) : null;
    visitas.push(`${c ? quienEs(c) : v.quien}: viene el ${diaDe(v)}${v.auto ? `, ${v.auto}` : ''}.`);
    if (c) yaEstan.add(c.id);
  }

  /* INSTAGRAM: consignaciones y ventas posibles de los últimos 4 días, las escribe el modelo. */
  const { results: chats } = await env.DB.prepare(
    `SELECT id, canal, externo_id, nombre, humano, nota, tipo FROM conversaciones
      WHERE canal = 'instagram' AND id NOT IN (?, ?) AND ultimo > datetime('now', '-4 days')
        AND COALESCE(nota, '') NOT LIKE 'NO VA%'
      ORDER BY (nota IS NULL), ultimo DESC LIMIT 50`
  ).bind(jefe?.id ?? 0, COLO_CHAT).all();
  const charlas = [];
  const activos = new Set();
  for (const c of chats ?? []) {
    if (yaEstan.has(c.id)) continue;
    const { results: ms } = await env.DB.prepare(
      `SELECT direccion, autor, tipo, texto, creado FROM mensajes WHERE conversacion_id = ?
        ORDER BY creado DESC, id DESC LIMIT 14`
    ).bind(c.id).all();
    /* Charla viva: lo último lo escribió el cliente. Si lo último es nuestro, dejó de
       contestar (un franela, Maxi 18/11) y no puede ser venta posible. */
    const vivo = ms?.[0]?.direccion === 'entrante';
    if (vivo) activos.add(`@${c.nombre ?? ''}`.trim());
    charlas.push(`### ${quienEs(c)}${vivo ? ' [CHARLA VIVA]' : ' [DEJÓ DE CONTESTAR]'}${c.humano ? ' (lo atiende el equipo)' : ''}${c.nota ? ` · ${c.nota}` : ''}\n` +
      (ms ?? []).reverse().map((m) =>
        `[${String(m.creado).slice(5, 16)}] ${m.direccion === 'entrante' ? 'Cliente' : m.autor === 'ia' ? 'Bot' : 'Equipo'}: ${m.texto ? m.texto.slice(0, 220) : `[${m.tipo ?? 'mensaje'}]`}`).join('\n'));
  }
  let instagram = '';
  if (charlas.length) {
    const client = clienteIA(env, 'Lista del día');
    const r = await client.messages.create({
      model: MODELO,
      max_tokens: 3000,
      thinking: { type: 'disabled' },
      output_config: { effort: 'medium' },
      system: `Armás dos secciones de la lista del día de Manna Selected (autos, Barracas), sólo con
estas charlas de Instagram (mensajes privados). Hoy es ${hoyEnBsAs()}.

CONSIGNACIONES POSIBLES (INSTAGRAM): los que ofrecen su auto para que se lo vendamos o para
entregar en permuta y todavía no tienen un valor del equipo.
@usuario: Marca Modelo Año, km, para consignar (o en permuta por cuál), y si mandó fotos.

VENTAS POSIBLES (INSTAGRAM): SÓLO conversaciones de venta en curso: hubo ida y vuelta sobre
comprar uno de nuestros autos y el cliente todavía no se despidió ni dejó de contestar. El que
consultó, recibió la info o el link y no contestó más es un franela: NO va. Una consulta suelta
tampoco. Las marcadas [DEJÓ DE CONTESTAR] NUNCA van en VENTAS POSIBLES.
@usuario: auto que le interesa y en qué quedó.

Formato exacto, sin asteriscos ni puntos suspensivos, cada renglón completo:
CONSIGNACIONES POSIBLES (INSTAGRAM)
(líneas)

VENTAS POSIBLES (INSTAGRAM)
(líneas)

Sólo datos que estén en las charlas; nunca inventes. Cada usuario una sola vez. Sin notas al
final. Si una sección queda vacía, no la pongas. Si no hay nadie, escribí sólo: NADIE`,
      messages: [{ role: 'user', content: `CHARLAS DE INSTAGRAM (hora UTC)\n\n${charlas.join('\n\n')}` }],
    });
    instagram = (r.content ?? []).filter((b) => b.type === 'text').map((b) => b.text).join('').trim();
    if (/^NADIE/i.test(instagram)) instagram = '';
    /* En VENTAS POSIBLES quedan sólo las charlas vivas, lo diga o no el modelo. */
    instagram = instagram.split(/\n\s*\n/).map((b) => {
      const [titulo, ...rs] = b.trim().split('\n');
      if (!/^VENTAS POSIBLES/i.test(titulo)) return b.trim();
      const quedan = rs.filter((l) => activos.has((l.match(/^@\S+/) ?? [''])[0].replace(/:$/, '')));
      return quedan.length ? [titulo, ...quedan].join('\n') : '';
    }).filter(Boolean).join('\n\n');
  }

  const texto = [
    importantes.length ? `IMPORTANTE\n${importantes.join('\n\n')}` : '',
    visitas.length ? `VISITAS POSIBLES\n${visitas.join('\n')}` : '',
    instagram,
  ].filter(Boolean).join('\n\n');
  return texto || 'SIN PENDIENTES';
}

/* De a tramos que entren en un WhatsApp, sin cortar a un cliente por la mitad. */
function enTramos(texto, tope = 3500) {
  const tramos = [];
  let actual = '';
  /* UN PÁRRAFO MÁS LARGO QUE EL TOPE SE CORTA POR RENGLONES (23/11: la lista del
     día no le llegó a Maxi porque IMPORTANTE era un solo párrafo de más de 4096
     caracteres y Meta lo rechazó). */
  const partes = [];
  for (const p of texto.split(/\n\s*\n/)) {
    if (p.length <= tope) { partes.push([p, '\n\n']); continue; }
    let trozo = '';
    for (const r of p.split('\n')) {
      for (let i = 0; i < Math.max(r.length, 1); i += tope) {
        const pedazo = r.slice(i, i + tope);
        if (trozo && trozo.length + pedazo.length + 1 > tope) { partes.push([trozo, '\n']); trozo = ''; }
        trozo = trozo ? `${trozo}\n${pedazo}` : pedazo;
      }
    }
    if (trozo) partes.push([trozo, '\n']);
  }
  for (const [p, sep] of partes) {
    if (actual && actual.length + p.length + 2 > tope) { tramos.push(actual); actual = ''; }
    actual = actual ? `${actual}${sep}${p}` : p;
  }
  if (actual) tramos.push(actual);
  return tramos;
}

/* SIN PLANTILLAS (Maxi, 6/11). Meta sólo deja texto libre si escribieron en las
   últimas 23 horas: si no, queda en el panel. Si no hay nada, no sale nada. */

/* LO QUE NO LE PUDO LLEGAR A MAXI (ventana de 24 h cerrada): se guarda, sale la plantilla
   aprobada `pendientes_para_maxi` (una por día y por tema) y, cuando él contesta, le llega
   todo junto. También queda en el panel, como siempre. */
async function guardarParaMaxi(env, texto, tema) {
  await anotarAviso(env, `${texto}\n(Te avisé por WhatsApp con la plantilla: cuando contestes, te llega completo.)`);
  const pend = (await leerEstado(env, 'para_maxi'))?.valor ?? { textos: [], avisados: {} };
  /* SIN REPETIDOS NI VIEJOS (Maxi, 22/11: "me estás mandando este mensaje varias
     veces"; le llegaron juntos tres ATENCIÓN INSTAGRAM del mismo cliente y una
     lista de otro día). Cada pendiente tiene una clave: si llega otro con la
     misma clave, reemplaza al anterior. */
  const nuevo = { t: texto, dia: diaDeBsAs(), clave: claveDePendiente(texto) };
  pend.textos = [...(pend.textos ?? []).filter((x) => (typeof x === 'string' ? claveDePendiente(x) : x.clave) !== nuevo.clave), nuevo].slice(-10);
  const hoy = diaDeBsAs();
  const clave = `${hoy} ${tema}`;
  const yaAvisado = pend.avisados?.[clave];
  pend.avisados = Object.fromEntries(Object.entries({ ...(pend.avisados ?? {}), [clave]: true }).slice(-30));
  await guardarEstado(env, 'para_maxi', pend);
  if (yaAvisado) return;
  const jefe = await chatDelJefe(env);
  if (!jefe) return;
  try {
    const id = await mandarPlantilla(env, jefe, 'pendientes_para_maxi', [tema]);
    await guardarSaliente(env, jefe.id, `Hola Maxi! Tenés novedades del negocio: ${tema}. Respondé este mensaje y te mando el detalle completo.`, 'ia', id);
  } catch (e) {
    await anotarAviso(env, `No pude mandarte la plantilla de aviso por WhatsApp: ${String(e?.message ?? e).slice(0, 150)}`);
  }
}

function claveDePendiente(t) {
  const s = String(t ?? '');
  const ig = s.match(/^ATENCIÓN INSTAGRAM\s+(@\S+)/);
  if (ig) return `ig ${ig[1].toLowerCase()}`;
  if (/LISTA DEL DÍA|^\*RESUMEN|VISITAS POSIBLES|CONSIGNACIONES POSIBLES/.test(s)) return 'lista';
  return s.split('\n')[0].slice(0, 80);
}

async function entregarPendientesAMaxi(env) {
  const pend = (await leerEstado(env, 'para_maxi'))?.valor;
  if (!pend?.textos?.length) return;
  const jefe = await chatDelJefe(env);
  if (!jefe) return;
  await guardarEstado(env, 'para_maxi', { ...pend, textos: [] });
  /* Sólo lo de hoy y ayer, uno por clave (el último). */
  const ayer = diaDeBsAs(new Date(Date.now() - 24 * 3600 * 1000).toISOString().replace('T', ' ').slice(0, 19));
  const porClave = new Map();
  for (const x of pend.textos) {
    const e = typeof x === 'string' ? { t: x, dia: diaDeBsAs(), clave: claveDePendiente(x) } : x;
    if (e.dia < ayer) continue;
    porClave.delete(e.clave);
    porClave.set(e.clave, e);
  }
  const deHoy = [...porClave.values()];
  /* La lista va sólo si es la de hoy: una de otro día ya no sirve. */
  const lista = deHoy.filter((e) => e.clave === 'lista' && e.dia === diaDeBsAs()).pop();
  const textos = deHoy.filter((e) => e.clave !== 'lista').map((e) => e.t);
  if (lista) textos.unshift(lista.t);
  for (const t of textos) {
    for (const tramo of enTramos(t)) {
      const id = await mandarUno(env, jefe, tramo);
      await guardarSaliente(env, jefe.id, tramo, 'ia', id);
    }
  }
}

async function mandarListaDelDia(env) {
  const texto = await armarListaDelDia(env);
  if (/^SIN PENDIENTES/i.test(texto)) return;
  await anotarAviso(env, `*LISTA DEL DÍA*\n\n${texto}`);
  const jefe = await chatDelJefe(env);
  for (const [quien, d] of [['Maxi', jefe]]) {
    if (!d) continue;
    try {
      const abierta = await env.DB.prepare(
        `SELECT 1 FROM mensajes WHERE conversacion_id = ? AND direccion = 'entrante'
            AND creado > datetime('now','-23 hours') LIMIT 1`
      ).bind(d.id).first();
      if (!abierta) {
        /* LA VENTANA ESTÁ CERRADA (Maxi, 19/11: "no me mandaste el mensaje"): queda guardada
           y le sale la plantilla aprobada. Cuando conteste, le llega completa. */
        await guardarParaMaxi(env, `*LISTA DEL DÍA*\n\n${texto}`, 'la lista del día');
        continue;
      }
      for (const tramo of enTramos(texto)) {
        const id = await mandarUno(env, d, tramo);
        await guardarSaliente(env, d.id, tramo, 'ia', id);
      }
    } catch (e) {
      await anotarAviso(env, `No le pude mandar la lista del día a ${quien}: ${String(e?.message ?? e).slice(0, 150)}`);
    }
  }
}

/* MANDAR UNA PLANTILLA APROBADA (ver src/plantillas.js). Es lo único que
   se puede escribir pasadas las 24 horas del último mensaje de la persona. */
async function mandarPlantilla(env, chat, nombre, valores = []) {
  const r = await graphMandar(env.WHATSAPP_TOKEN, 'WHATSAPP_TOKEN',
    `/${env.WHATSAPP_PHONE_ID}/messages`, {
      messaging_product: 'whatsapp',
      to: chat.externo_id,
      type: 'template',
      template: {
        name: nombre,
        language: { code: IDIOMA },
        ...(valores.length ? { components: [{ type: 'body',
          parameters: valores.map((t) => ({ type: 'text', text: String(t) })) }] } : {}),
      },
    });
  return r?.messages?.[0]?.id ?? null;
}

/* ── POSVENTA (Maxi, 29/10) ──────────────────────────────────────
   "Que vean que estamos presentes, que no nos borramos". Cuenta desde
   que el cliente queda como "compró" (etapa 'cerrado': Maxi lo dice por
   WhatsApp o desde el panel).
   - A las 48 horas: un gracias corto y "acá estamos", con palabras que
     varían si la ventana está abierta, o la plantilla si no.
   - A las 72 horas: el pedido de reseña de Google, en los tres mensajes
     que escribió Maxi, con 5 y 2 segundos entre uno y otro.
   SI CONTESTA EN EL MEDIO, LO QUE FALTA NO SALE (la cola se corta sola)
   y le llega un aviso a Maxi: a un cliente que ya compró le contesta una
   persona. WhatsApp no avisa cuando alguien está escribiendo o grabando,
   así que no se puede esperar a eso; lo que sí se respeta es si escribió.
   Sólo de 10 a 20, y una sola vez cada cosa por cliente. */
const GRACIAS_POSVENTA = [
  (n) => `Hola ${n}! Cómo va todo con el auto? Te escribo para agradecerte de nuevo por confiar en nosotros. Cualquier cosa que necesites, acá estamos.`,
  (n) => `${n}, cómo andás? Pasaba a saludarte y a darte las gracias otra vez por elegirnos. Si necesitás algo del auto, escribime cuando quieras.`,
  (n) => `Hola ${n}! Qué tal los primeros días con el auto? Gracias de nuevo por la confianza. Acá estamos para lo que haga falta.`,
];

async function hacerPosventa(env) {
  if (!(await configDelBot(env)).encendida) return;
  if (whatsappEnCuarentena('whatsapp')) return;
  const horaBsAs = new Date(Date.now() - 3 * HORAS).getUTCHours();
  if (horaBsAs < 10 || horaBsAs >= 20) return;
  const { results } = await env.DB.prepare(
    `SELECT id, canal, externo_id, nombre, etapa_cambio,
            (julianday('now') - julianday(etapa_cambio)) * 24 AS horas
       FROM conversaciones
      WHERE etapa = 'cerrado' AND canal = 'whatsapp'
        AND etapa_cambio > datetime('now','-6 days')`
  ).all();
  if (!results?.length) return;

  const hechos = (await leerEstado(env, 'posventa'))?.valor ?? {};
  for (const c of results) {
    const h = hechos[c.id] ?? {};
    const chat = { id: c.id, canal: c.canal, externo_id: c.externo_id };
    let pasos = null;
    if (!h.gracias && c.horas >= 48 && c.horas < 96) {
      const libre = GRACIAS_POSVENTA[Math.floor(Math.random() * GRACIAS_POSVENTA.length)]('qué tal')
        .replace(/^qué tal, /, 'Qué tal, ');
      pasos = [{ plantilla: 'posventa_gracias', valores: ['qué tal'], texto: libre, espera: 0 }];
      h.gracias = new Date().toISOString();
    } else if (h.gracias && !h.resena && c.horas >= 72 && c.horas < 120) {
      const valores = ['qué tal'];
      pasos = [
        { plantilla: 'posventa_resena_1', valores, texto: textoDe('posventa_resena_1', valores), espera: 0 },
        { plantilla: 'posventa_resena_2', valores: [], texto: textoDe('posventa_resena_2'), espera: 5000 },
        { plantilla: 'posventa_resena_3', valores: [], texto: textoDe('posventa_resena_3'), espera: 2000 },
      ];
      h.resena = new Date().toISOString();
    }
    if (!pasos) continue;
    hechos[c.id] = h;
    await guardarEstado(env, 'posventa', hechos);
    const visto = (await env.DB.prepare(
      `SELECT COALESCE(MAX(id), 0) AS n FROM mensajes WHERE conversacion_id = ? AND direccion = 'entrante'`
    ).bind(c.id).first())?.n ?? 0;
    /* humanoAntes = 1: el chat ya es del equipo y eso no lo corta. */
    await env.ENVIOS.get(env.ENVIOS.idFromName(`posventa-${c.id}`))
      .encolar(chat, pasos, 'ia', visto, 1);
  }
}

/* ACERCAMIENTO A LOS 48 HORAS (Maxi, 22/12: "la idea es no perder esas conversaciones,
   que esos clientes no se enfríen... a las 48 horas le hacemos un acercamiento").
   Una sola vez por charla importante que quedó sin respuesta. A quién: src/acercamientos.js.
   Sale por la cola de la posventa, así que si la persona contesta antes o entra alguien
   del equipo, no sale. Y sale sólo con la plantilla aprobada por Meta: mientras no esté
   aprobada, no manda nada y no deja aviso. */
const PLANTILLAS_ACERCAMIENTO = ['retomar_charla', 'retomar_charla_sn'];

async function plantillasAprobadas(env, nombres) {
  if (!env.WHATSAPP_CUENTA_ID || !env.WHATSAPP_TOKEN) return new Set();
  try {
    const r = await fetch(`${GRAPH}/${env.WHATSAPP_CUENTA_ID}/message_templates?fields=name,status&limit=100`, {
      headers: { authorization: `Bearer ${env.WHATSAPP_TOKEN}` },
    });
    const d = await r.json().catch(() => ({}));
    return new Set((d?.data ?? [])
      .filter((t) => t.status === 'APPROVED' && nombres.includes(t.name))
      .map((t) => t.name));
  } catch {
    return new Set();
  }
}

async function hacerAcercamientos(env) {
  if (!(await configDelBot(env)).encendida) return;
  if (whatsappEnCuarentena('whatsapp')) return;
  const ahora = new Date();
  if (!enHorarioDeCharla(ahora)) return;

  /* Sólo las que quedaron entre 48 y 96 horas sin movimiento (índice conversaciones_recientes). */
  const { results } = await env.DB.prepare(
    `SELECT id, canal, externo_id, nombre, humano, nota, tipo FROM conversaciones
      WHERE canal = 'whatsapp' AND perdido = 0 AND COALESCE(etapa, '') <> 'cerrado'
        AND ultimo > datetime('now','-96 hours') AND ultimo <= datetime('now','-48 hours')
      ORDER BY ultimo DESC LIMIT 150`
  ).all();
  if (!results?.length) return;

  const importantes = new Set((await leerEstado(env, 'importantes'))?.valor ?? []);
  const agenda = (await leerEstado(env, 'agenda'))?.valor ?? [];
  const conVisita = new Set(agenda
    .filter((v) => v.visita && aMs(v.visita) > Date.now() - 12 * HORAS)
    .map((v) => v.chat));
  const hechos = (await leerEstado(env, 'acercamientos'))?.valor ?? {};
  for (const [id, cuando] of Object.entries(hechos)) {
    if (Date.parse(cuando) < Date.now() - 30 * 24 * HORAS) delete hechos[id];
  }

  const charlas = [];
  for (const c of results) {
    /* Importante: está en Importantes, o es una permuta o consignación (para tasar),
       aunque todavía no haya mandado fotos. */
    const importante = importantes.has(c.id) || c.tipo === 'permuta' || c.tipo === 'vendedor'
      || String(c.nota ?? '').startsWith(PARA_TASAR);
    if (!importante) continue;
    const { results: msgs } = await env.DB.prepare(
      `SELECT direccion, tipo, texto, creado FROM mensajes WHERE conversacion_id = ?
        ORDER BY creado DESC, id DESC LIMIT 12`
    ).bind(c.id).all();
    charlas.push({ ...c, importante, perdido: 0, tieneVisitaFutura: conVisita.has(c.id), mensajes: msgs ?? [] });
  }

  const elegidos = elegirAcercamientos({ ahora, conversaciones: charlas, ya: Object.keys(hechos).map(Number) });
  if (!elegidos.length) return;
  const aprobadas = await plantillasAprobadas(env, PLANTILLAS_ACERCAMIENTO);
  for (const e of elegidos) {
    if (!aprobadas.has(e.plantilla)) continue;
    /* El último mensaje de la persona al momento de encolar: si escribe después, no sale. */
    const visto = (await env.DB.prepare(
      `SELECT COALESCE(MAX(id), 0) AS n FROM mensajes WHERE conversacion_id = ? AND direccion = 'entrante'`
    ).bind(e.id).first())?.n ?? 0;
    /* Se marca antes de encolar, como la posventa: no se repite aunque la vuelta se corte. */
    hechos[e.id] = ahora.toISOString();
    await guardarEstado(env, 'acercamientos', hechos);
    await env.ENVIOS.get(env.ENVIOS.idFromName(`acercamiento-${e.id}`)).encolar(
      { id: e.id, canal: e.canal, externo_id: e.externo_id },
      [{ plantilla: e.plantilla, valores: e.valores, texto: textoDe(e.plantilla, e.valores), espera: 0 }],
      'ia', visto, e.humano ? 1 : 0);
  }
}

/* SI SE QUEDÓ CALLADO DESPUÉS DEL LINK, UNA PREGUNTA PARA AGENDAR (Maxi,
   10/11: "si no contesta, tratemos de sacarle un día... sin ser pesado".
   El texto lo eligió él).

   UNA SOLA VEZ POR CHAT y nada más: si tampoco contesta, queda ahí.
   Sólo si el bot le mandó el link de un auto, el último mensaje es
   nuestro, pasaron entre 2 y 20 horas (adentro de las 24 en que se le
   puede escribir), NO TIENE NI TUVO VISITA (ni en la agenda ni hablada en
   la charla), no es para tasar y no lo sigue una persona. De 10 a 20 en Buenos Aires. Sale por la cola, que no manda
   nada si en el medio escribió el cliente o lo tomó alguien. */
/* PRIMERO SE SALUDA (Maxi, 20/11: "tenés que saludar primero. Buen día,
   nombre, cómo estás? Si te interesa verlo en persona, podemos agendar un
   día sin compromiso... ni siquiera saludaste"). El nombre va sólo si es
   un nombre de verdad (no un usuario de Instagram ni un número). */
function preguntaDia(nombre) {
  const hora = new Date(Date.now() - 3 * HORAS).getUTCHours();
  const saludo = hora < 13 ? 'Buen día' : 'Buenas tardes';
  /* Sólo si el perfil parece un nombre de persona: una o dos palabras con
     mayúscula (22/11: a "Cosecha Lo Que Siembra" le salió "Buen día Cosecha"). */
  const palabras = String(nombre ?? '').trim().split(/\s+/).filter(Boolean);
  const pareceNombre = palabras.length >= 1 && palabras.length <= 2
    && palabras.every((p) => /^[A-ZÁÉÍÓÚÑ][a-záéíóúñ]+$/.test(p));
  const primero = pareceNombre ? palabras[0] : '';
  const n = /^[A-Za-zÁÉÍÓÚÑáéíóúñ]{2,15}$/.test(primero)
    ? primero[0].toUpperCase() + primero.slice(1).toLowerCase() : '';
  return `${saludo}${n ? ` ${n}` : ''}, cómo estás? Si te interesa verlo en persona, podemos agendar un día sin compromiso.`;
}
async function pedirDiaACallados(env) {
  if (!(await configDelBot(env)).encendida) return;
  const horaBsAs = new Date(Date.now() - 3 * HORAS).getUTCHours();
  if (horaBsAs < 10 || horaBsAs >= 20) return;
  const { results } = await env.DB.prepare(
    `SELECT c.id, c.canal, c.externo_id, c.nota, c.nombre FROM conversaciones c
      WHERE c.humano = 0 AND c.canal IN ('whatsapp','instagram')
        AND COALESCE(c.etapa, '') <> 'cerrado'
        AND c.ultimo BETWEEN datetime('now','-20 hours') AND datetime('now','-2 hours')
        AND (SELECT direccion FROM mensajes m WHERE m.conversacion_id = c.id
              ORDER BY m.creado DESC, m.id DESC LIMIT 1) = 'saliente'
        AND (SELECT MAX(creado) FROM mensajes m WHERE m.conversacion_id = c.id
              AND m.direccion = 'entrante') > datetime('now','-23 hours')
        AND EXISTS (SELECT 1 FROM mensajes m WHERE m.conversacion_id = c.id
              AND m.direccion = 'saliente' AND instr(COALESCE(m.texto,''), 'mannaselected.com.ar/auto/') > 0)
        AND EXISTS (SELECT 1 FROM mensajes m WHERE m.conversacion_id = c.id
              AND m.direccion = 'saliente' AND (instr(COALESCE(m.texto,''), 'Te mando el link') > 0
                OR instr(COALESCE(m.texto,''), 'Acá te dejo un link') > 0))
        /* SI YA HABLARON DE UNA VISITA, NO (Maxi, 10/11: "si ya agendó
           visita y el link lo mandás después, esa pregunta no la mandes").
           La agenda se borra sola cuando pasa la visita, así que además
           de mirarla se mira la charla: si le confirmamos, le dijimos que
           lo chequeábamos con la agenda o le recordamos la visita, ya
           tiene día. */
        AND NOT EXISTS (SELECT 1 FROM mensajes m WHERE m.conversacion_id = c.id
              AND m.direccion = 'saliente' AND (
                instr(lower(COALESCE(m.texto,'')), 'te esperamos') > 0
                OR instr(lower(COALESCE(m.texto,'')), 'con la agenda') > 0
                OR instr(lower(COALESCE(m.texto,'')), 'agendad') > 0
                OR instr(lower(COALESCE(m.texto,'')), 'tu visita') > 0
                OR instr(lower(COALESCE(m.texto,'')), 'confirmar la visita') > 0))
        AND instr(lower(COALESCE(c.nota,'')), 'visita') = 0
        /* SI YA SE LE PREGUNTÓ EL DÍA, NO SE REPITE (Maxi, 20/11: a un
           cliente del 325i el bot le preguntó "Qué día y a qué hora te
           queda bien para pasar?", él dijo "Tengo q ver en la semana", el
           bot cerró "Cuando sepas qué día te queda cómodo, avisame" y a la
           mañana igual le salió esta pregunta: lo mismo dos veces, con una
           charla ya cerrada). Si ya le pedimos el día o quedamos en que
           avisa él, esta pregunta no va. */
        AND NOT EXISTS (SELECT 1 FROM mensajes m WHERE m.conversacion_id = c.id
              AND m.direccion = 'saliente' AND (
                instr(lower(COALESCE(m.texto,'')), 'qué día') > 0
                OR instr(lower(COALESCE(m.texto,'')), 'que dia') > 0
                OR instr(lower(COALESCE(m.texto,'')), 'qué días') > 0
                OR instr(lower(COALESCE(m.texto,'')), 'cuando sepas') > 0
                OR instr(lower(COALESCE(m.texto,'')), 'quedamos así') > 0
                OR instr(lower(COALESCE(m.texto,'')), 'avisame') > 0
                OR instr(lower(COALESCE(m.texto,'')), 'coordinamos el día') > 0
                OR instr(lower(COALESCE(m.texto,'')), 'cuando quieras') > 0
                /* NI A QUIEN OFRECE SU AUTO (21/11: a uno que quiere vendernos su
                   Mercedes C250 le salió "si te interesa verlo en persona"). */
                OR instr(lower(COALESCE(m.texto,'')), 'de qué zona') > 0
                OR instr(lower(COALESCE(m.texto,'')), 'lo traigas') > 0
                OR instr(lower(COALESCE(m.texto,'')), 'la traigas') > 0
                OR instr(lower(COALESCE(m.texto,'')), 'vender tu auto') > 0
                OR instr(lower(COALESCE(m.texto,'')), 'como permuta') > 0))
        AND COALESCE(c.tipo,'') NOT IN ('permuta','vendedor')
        AND instr(COALESCE(c.nota,''), 'Para tasar') = 0
      LIMIT 20`
  ).all();
  if (!results?.length) return;
  const hechos = (await leerEstado(env, 'pedir_dia'))?.valor ?? {};
  const agenda = (await leerEstado(env, 'agenda'))?.valor ?? [];
  for (const c of results) {
    if (hechos[c.id] || String(c.nota ?? '').startsWith('Para tasar')) continue;
    if (agenda.some((v) => Number(v.chat) === c.id)) continue;
    hechos[c.id] = new Date().toISOString();
    await guardarEstado(env, 'pedir_dia', Object.fromEntries(Object.entries(hechos).slice(-500)));
    const visto = (await env.DB.prepare(
      `SELECT COALESCE(MAX(id), 0) AS n FROM mensajes WHERE conversacion_id = ? AND direccion = 'entrante'`
    ).bind(c.id).first())?.n ?? 0;
    await env.ENVIOS.get(env.ENVIOS.idFromName(`dia-${c.id}`))
      .encolar({ id: c.id, canal: c.canal, externo_id: c.externo_id },
        [{ texto: preguntaDia(c.nombre), espera: 0 }], 'ia', visto, 0);
  }
}

/* SI PIDIÓ INFO, SE LA DIMOS Y SE QUEDÓ CALLADO, VA EL LINK (Maxi, 14/11:
   "después de 30, 40 minutos que el tilde se puso azul y nadie contestó...
   ahí va el link con más fotos. Y después va el mensaje... aparte").

   UNA SOLA VEZ POR CHAT. Sólo si el último mensaje es del bot y salió
   hace entre 30 minutos y 2 horas, el cliente escribió en las últimas 23
   horas, todavía no se le mandó el link de ningún auto, no es para tasar
   y no lo sigue una persona. El auto sale de lo que le contestó el bot:
   tiene que nombrar uno solo de los publicados. Primero el link solo
   (para que se vea la foto) y después la frase, en otro mensaje. De 9 a
   22 en Buenos Aires. */
const FRASE_LINK_A_CALLADOS = 'Te mando acá algunas fotos y un poco más de info.';
async function linkACallados(env) {
  if (!(await configDelBot(env)).encendida) return;
  const horaBsAs = new Date(Date.now() - 3 * HORAS).getUTCHours();
  if (horaBsAs < 9 || horaBsAs >= 22) return;
  const { results } = await env.DB.prepare(
    `SELECT c.id, c.canal, c.externo_id, c.nota FROM conversaciones c
      WHERE c.ultimo > datetime('now','-14 hours')
        AND c.humano = 0 AND c.canal IN ('whatsapp','instagram')
        AND COALESCE(c.etapa, '') <> 'cerrado'
        AND (SELECT direccion || '|' || COALESCE(autor,'') FROM mensajes m WHERE m.conversacion_id = c.id
              ORDER BY m.creado DESC, m.id DESC LIMIT 1) = 'saliente|ia'
        AND (SELECT MAX(creado) FROM mensajes m WHERE m.conversacion_id = c.id AND m.direccion = 'saliente')
              BETWEEN datetime('now','-14 hours') AND datetime('now','-30 minutes')
        AND (SELECT MAX(creado) FROM mensajes m WHERE m.conversacion_id = c.id
              AND m.direccion = 'entrante') > datetime('now','-23 hours')
        AND NOT EXISTS (SELECT 1 FROM mensajes m WHERE m.conversacion_id = c.id
              AND m.direccion = 'saliente' AND instr(COALESCE(m.texto,''), 'mannaselected.com.ar/auto/') > 0)
      LIMIT 20`
  ).all();
  if (!results?.length) return;
  const { results: autos } = await env.DB.prepare(
    `SELECT id, marca, modelo, anio FROM autos WHERE estado = 'publicado'`
  ).all();
  const hechos = (await leerEstado(env, 'link_a_callados'))?.valor ?? {};
  for (const c of results) {
    if (hechos[c.id] || String(c.nota ?? '').startsWith('Para tasar')) continue;
    const { results: dichos } = await env.DB.prepare(
      `SELECT texto FROM mensajes WHERE conversacion_id = ? AND direccion = 'saliente' AND autor = 'ia'
        ORDER BY creado DESC, id DESC LIMIT 4`
    ).bind(c.id).all();
    const charla = (dichos ?? []).map((m) => String(m.texto ?? '')).join(' ').toLowerCase();
    /* El mismo criterio para reconocer el auto que el resto (ver speeches.js). */
    const nombrados = (autos ?? []).filter((a) => nombraAuto(charla, a));
    if (nombrados.length !== 1) continue;
    await anotarConsulta(env, c, [nombrados[0].id]);
    hechos[c.id] = new Date().toISOString();
    await guardarEstado(env, 'link_a_callados', Object.fromEntries(Object.entries(hechos).slice(-500)));
    const visto = (await env.DB.prepare(
      `SELECT COALESCE(MAX(id), 0) AS n FROM mensajes WHERE conversacion_id = ? AND direccion = 'entrante'`
    ).bind(c.id).first())?.n ?? 0;
    /* El link solo y después la frase (Maxi, 27/11: "si no, es una cagada,
       porque la dejás ahí medio muerto al flaco"). Desde el 18/12 no se
       pregunta nada más después del link. */
    const pasos = [{ texto: SITIO + enlaceDe(nombrados[0]), espera: 0 },
      { texto: FRASE_LINK_A_CALLADOS, espera: PAUSA_TRAS_EL_LINK }];
    await env.ENVIOS.get(env.ENVIOS.idFromName(`link-${c.id}`))
      .encolar({ id: c.id, canal: c.canal, externo_id: c.externo_id }, pasos, 'ia', visto, 0);
  }
}

/* LAS FOTOS SE PIDEN UNA VEZ; AL OTRO DÍA, EL RECORDATORIO (Maxi, 4/12, Pablo …2214:
   ya le habíamos dicho "Tenés fotos? Las que tengas.", mandó una foto de una etiqueta y el
   bot le contestó "Con la cédula alcanza para los datos, pero necesitamos fotos de la
   camioneta". "Él ya sabe que tiene que mandar fotos. Se lo decís al otro día, si ese día
   no te mandó fotos. Pablo, no te olvides de las fotos, porfa. Las que tengas.").
   UNA VEZ POR CHAT, de 10 a 20 en Buenos Aires, si el pedido salió AYER (otro día en Buenos
   Aires), después no mandó ninguna foto de su auto (una cédula, un papel o una etiqueta no
   cuentan), el cliente escribió en las últimas 23 horas (la ventana de WhatsApp) y no lo
   sigue una persona. Consultas acotadas por fecha (cuota de D1). */
const PIDE_FOTOS_DE_SU_AUTO = /ten[eé]s (alguna[s]? )?fotos|mand[aá](me|nos)? (unas |las |algunas )?fotos|pas[aá](me|nos) (unas |las |algunas )?fotos|necesit\w+ (unas |las |algunas )?fotos|las que tengas/i;
const FOTO_QUE_NO_ES_EL_AUTO = /c[eé]dula|t[ií]tulo|documento|papel|etiqueta|oblea|patente sola|captura|texto/i;
async function recordarFotosAlOtroDia(env) {
  if (!(await configDelBot(env)).encendida) return;
  const ahoraBsAs = new Date(Date.now() - 3 * HORAS);
  const horaBsAs = ahoraBsAs.getUTCHours();
  if (horaBsAs < 10 || horaBsAs >= 20) return;
  const hoyBsAs = ahoraBsAs.toISOString().slice(0, 10);
  const { results } = await env.DB.prepare(
    `SELECT c.id, c.canal, c.externo_id, c.nombre FROM conversaciones c
      WHERE c.ultimo > datetime('now','-2 days')
        AND c.humano = 0 AND c.canal IN ('whatsapp','instagram','messenger')
        AND COALESCE(c.etapa, '') <> 'cerrado'
        AND (SELECT MAX(creado) FROM mensajes m WHERE m.conversacion_id = c.id
              AND m.direccion = 'entrante') > datetime('now','-23 hours')
        AND EXISTS (SELECT 1 FROM mensajes m WHERE m.conversacion_id = c.id AND m.direccion = 'saliente'
              AND m.creado > datetime('now','-2 days') AND instr(lower(COALESCE(m.texto,'')), 'fotos') > 0)
      LIMIT 30`
  ).all();
  if (!results?.length) return;
  const hechos = (await leerEstado(env, 'fotos_al_otro_dia'))?.valor ?? {};
  for (const c of results) {
    if (hechos[c.id]) continue;
    const { results: ms } = await env.DB.prepare(
      `SELECT direccion, tipo, texto, creado FROM mensajes WHERE conversacion_id = ?
          AND creado > datetime('now','-2 days') ORDER BY creado, id`
    ).bind(c.id).all();
    const pedidos = (ms ?? []).filter((m) => m.direccion === 'saliente' && PIDE_FOTOS_DE_SU_AUTO.test(String(m.texto ?? '')));
    if (!pedidos.length) continue;
    const pedido = pedidos[pedidos.length - 1];
    /* El pedido tiene que ser de AYER o antes, en hora de Buenos Aires. */
    const diaPedido = new Date(Date.parse(String(pedido.creado).replace(' ', 'T') + 'Z') - 3 * HORAS).toISOString().slice(0, 10);
    if (diaPedido >= hoyBsAs) continue;
    if (Date.now() - Date.parse(String(pedido.creado).replace(' ', 'T') + 'Z') < 20 * HORAS) continue;
    const despues = (ms ?? []).filter((m) => m.creado > pedido.creado);
    const mandoFotos = despues.some((m) => m.direccion === 'entrante' && ['imagen', 'video'].includes(m.tipo)
      && !FOTO_QUE_NO_ES_EL_AUTO.test(String(m.texto ?? '')));
    if (mandoFotos) continue;
    /* Si ya se lo recordamos (el bot o el equipo), no va otra vez. */
    if (despues.some((m) => m.direccion === 'saliente' && /no te olvides de las fotos/i.test(String(m.texto ?? '')))) continue;
    hechos[c.id] = new Date().toISOString();
    await guardarEstado(env, 'fotos_al_otro_dia', Object.fromEntries(Object.entries(hechos).slice(-500)));
    const nombre = String(c.nombre ?? '').trim().split(/\s+/)[0];
    const quien = /^[A-Za-zÁÉÍÓÚÑáéíóúñ]{2,}$/.test(nombre) ? nombre.charAt(0).toUpperCase() + nombre.slice(1).toLowerCase() : '';
    const texto = quien ? `${quien}, no te olvides de las fotos, porfa. Las que tengas!` : 'No te olvides de las fotos, porfa. Las que tengas!';
    const visto = (await env.DB.prepare(
      `SELECT COALESCE(MAX(id), 0) AS n FROM mensajes WHERE conversacion_id = ? AND direccion = 'entrante'`
    ).bind(c.id).first())?.n ?? 0;
    await env.ENVIOS.get(env.ENVIOS.idFromName(`fotos-${c.id}`))
      .encolar({ id: c.id, canal: c.canal, externo_id: c.externo_id }, [{ texto, espera: 0 }], 'ia', visto, 0);
  }
}

/* ── LA VISITA VA A LA AGENDA AUNQUE LA IA NO CONTESTE (Maxi, 17/12) ──
   "El tipo que te dice voy a la tarde, voy mañana, voy el viernes, ya va directamente
   a la agenda y a la lista de Visita posible". Con la IA apagada, de día o con el chat
   en manos del equipo, el bot no lee la charla y la visita no quedaba en ningún lado.
   Ahora, si el cliente nombra un día o dice que viene, se lee la charla (una llamada
   corta, sólo cuando aparecen esas palabras) y se agenda. La etiqueta sale de la
   agenda (`etiquetasPendientes`). Si la IA va a contestar, ya agenda ella. */
const HABLA_DE_VENIR = /\b(hoy|ma[nñ]ana|tarde|noche|lunes|martes|mi[eé]rcoles|jueves|viernes|s[aá]bado|domingo|finde|fin de semana|semana|paso|pasar|voy|vamos|vengo|venir|me acerco|acercarme|ir[eé]|llego|a las|\d{1,2} ?(hs|h|horas)\b|^\d{1,2}([:.]\d{2})?\b)/i;
async function anotarVisitasSinBot(env, disparos) {
  if (!env.ANTHROPIC_API_KEY) return;
  const cfg = await configDelBot(env);
  for (const d of disparos) {
    const chat = await env.DB.prepare('SELECT id, canal, externo_id, humano, nombre, etapa FROM conversaciones WHERE id = ?')
      .bind(d.conversacion).first();
    if (!chat || chat.etapa === 'cerrado') continue;
    if (!chat.humano && (cfg.prueba || (canalActivo(cfg, chat.canal) && enHorario(cfg)))) continue;
    const dijo = await env.DB.prepare('SELECT texto FROM mensajes WHERE id = ?').bind(d.mensaje).first();
    if (!HABLA_DE_VENIR.test(String(dijo?.texto ?? ''))) continue;
    const { results = [] } = await env.DB.prepare(
      `SELECT direccion, texto, creado FROM mensajes WHERE conversacion_id = ? AND clase = 'mensaje'
          AND creado > datetime('now','-14 days') ORDER BY id DESC LIMIT 16`
    ).bind(chat.id).all();
    const charla = results.reverse().map((m) => `[${m.creado} UTC] ${m.direccion === 'entrante' ? 'CLIENTE' : 'NOSOTROS'}: `
      + String(m.texto ?? '').replace(/\s+/g, ' ').slice(0, 300)).join('\n');
    const agenda = (await leerEstado(env, 'agenda'))?.valor ?? [];
    const yaEsta = agenda.find((v) => v.chat === chat.id);
    const { results: autos = [] } = await env.DB.prepare(
      `SELECT marca, modelo, anio FROM autos WHERE estado = 'publicado'`).all();
    /* Igual que "Visita en pie" (22/12): sin razonamiento y con effort bajo, para que la
       respuesta llegue entera. Si no llegaba, se descartaba sin avisar. */
    const r = await clienteIA(env, 'Visita sin bot').messages.create({
      model: MODELO, max_tokens: 800, thinking: { type: 'disabled' },
      output_config: { effort: 'low', format: { type: 'json_schema', schema: {
        type: 'object', additionalProperties: false,
        properties: {
          visita: { anyOf: [{ type: 'string' }, { type: 'null' }] },
          firme: { type: 'boolean' },
          auto: { anyOf: [{ type: 'string' }, { type: 'null' }] },
        },
        required: ['visita', 'firme', 'auto'] } } },
      messages: [{ role: 'user', content: `Concesionaria de autos en Buenos Aires. Hoy es ${hoyEnBsAs()} (hora de Buenos Aires; los mensajes están en UTC, 3 horas más).
${yaEsta ? `Ya tiene agendada una visita: ${yaEsta.visita}.` : 'No tiene visita agendada.'}
Nuestros autos: ${autos.map((a) => `${a.marca} ${a.modelo} ${a.anio ?? ''}`).join('; ')}.
Leé la charla y decí si el cliente dijo que viene al salón un día concreto ("voy a la tarde", "paso mañana", "me acerco el viernes", "el martes a las 11").
"Mañana te paso" o "te paso las fotos mañana" NO es venir: es mandar algo. Si dice que no puede viajar hasta una fecha, null.
"visita": la fecha en que viene, "AAAA-MM-DD HH:MM" si hay hora, o "AAAA-MM-DD" si no la hay. null si no dijo que viene un día concreto, si canceló, o si es la misma visita que ya tiene.
Si sólo dice que capaz o que avisa ("si puedo el sábado te aviso") y ya tiene una visita firme, null: no se la cambia. Si no tiene ninguna, ponela igual.
"firme": true sólo si quedó un día y una hora acordados.
"auto": qué auto nuestro viene a ver, como figura en la lista, o null.

CHARLA:
${charla}` }],
    });
    let dato;
    /* Si la respuesta no se pudo leer, se avisa en el log (sin el texto: puede traer la charla). */
    try { dato = JSON.parse((r.content ?? []).filter((b) => b.type === 'text').map((b) => b.text).join('')); }
    catch (e) { console.error('Visita sin bot: respuesta ilegible', r.stop_reason ?? '', e?.name ?? ''); continue; }
    const visita = String(dato?.visita ?? '');
    if (!/^\d{4}-\d{2}-\d{2}( \d{2}:\d{2})?$/.test(visita) || visita.slice(0, 10) < diaDeBsAs()) continue;
    if (yaEsta && yaEsta.visita === visita) continue;
    await agendarVisita(env, chat, { visita, auto: dato.auto ? String(dato.auto).slice(0, 80) : yaEsta?.auto ?? null,
      aConfirmar: !(dato.firme && visita.length > 10), avisar: true, claves: yaEsta?.claves ?? [] });
  }
}

/* ¿CON LO QUE CONTESTÓ, CONFIRMÓ QUE VIENE? (Maxi, 1/1) */
async function leerConfirmacion(env, v, mensajes, desde) {
  const charla = mensajes.map((m) => `[${m.creado} UTC] ${m.direccion === 'entrante' ? 'CLIENTE' : 'NOSOTROS'}: `
    + String(m.texto ?? '').replace(/\s+/g, ' ').slice(0, 300)).join('\n');
  const r = await clienteIA(env, 'Confirmación de visita').messages.create({
    model: MODELO, max_tokens: 800, thinking: { type: 'disabled' },
    output_config: { effort: 'low', format: { type: 'json_schema', schema: {
      type: 'object', additionalProperties: false,
      properties: { confirma: { type: 'boolean' } }, required: ['confirma'] } } },
    messages: [{ role: 'user', content: `Concesionaria de autos en Buenos Aires. Hoy es ${hoyEnBsAs()} (hora de Buenos Aires; los mensajes están en UTC, 3 horas más). Tiene anotada esta visita del cliente: ${v.visita}.
Mirá SÓLO lo que escribió el CLIENTE desde ${desde} UTC. "confirma": true si con eso confirma que viene ese día ("sí", "dale", "ahí estaré", un pulgar, decir a qué hora llega, aunque cambie la hora). false si no puede, la pasa a otro día, duda ("capaz", "te aviso") o habla de otra cosa sin confirmar.

CHARLA:
${charla}` }],
  });
  try { return JSON.parse((r.content ?? []).filter((b) => b.type === 'text').map((b) => b.text).join('')); }
  catch (e) { console.error('Confirmación de visita: respuesta ilegible', r.stop_reason ?? '', e?.name ?? ''); return null; }
}

async function revisarConfirmaciones(env, disparos) {
  if (!env.ANTHROPIC_API_KEY) return;
  for (const chatId of new Set(disparos.map((d) => d.conversacion))) {
    await revisarConfirmacion({
      agenda: async () => (await leerEstado(env, 'agenda'))?.valor ?? [],
      guardar: (agenda) => guardarEstado(env, 'agenda', agenda),
      mensajes: async () => ((await env.DB.prepare(
        `SELECT direccion, texto, creado FROM mensajes WHERE conversacion_id = ? AND clase = 'mensaje'
            AND creado > datetime('now','-4 days') ORDER BY id DESC LIMIT 14`
      ).bind(chatId).all()).results ?? []).reverse(),
      leer: (v, mensajes, desde) => leerConfirmacion(env, v, mensajes, desde),
      avisar: async (v, nota) => {
        const chat = await env.DB.prepare('SELECT id, canal, externo_id, nombre FROM conversaciones WHERE id = ?')
          .bind(chatId).first();
        if (chat) await avisarVisitaPorWhatsapp(env, chat, v, { nota }).catch((e) => anotarAviso(env,
          `No pude mandarte por WhatsApp que confirmó la visita: ${String(e?.message ?? e).slice(0, 150)}`));
      },
    }, chatId);
  }
}

/* SI LA CONFIRMACIÓN NO LE LLEGÓ, QUE NO PASE POR "NO CONTESTÓ". */
async function avisarConfirmacionCaida(env, chatId) {
  const agenda = (await leerEstado(env, 'agenda'))?.valor ?? [];
  const v = agenda.find((x) => x.chat === chatId && x.visita.slice(0, 10) >= diaDeBsAs());
  if (!v || v.avisoCaida === diaDeBsAs()) return;
  v.avisoCaida = diaDeBsAs();
  await guardarEstado(env, 'agenda', agenda);
  const chat = await env.DB.prepare('SELECT id, canal, externo_id, nombre FROM conversaciones WHERE id = ?')
    .bind(chatId).first();
  if (!chat) return;
  await avisarVisitaPorWhatsapp(env, chat, v, { neutra: true, nota: 'No le llegó la confirmación, confirmale vos' })
    .catch((e) => anotarAviso(env,
      `No pude avisarte que no le llegó la confirmación: ${String(e?.message ?? e).slice(0, 150)}`));
}

async function atenderSolo(env, disparos) {
  const cfg = await configDelBot(env);
  if (!cfg.prueba && !disparos.some((d) => canalActivo(cfg, d.canal))) return;
  if (!enHorario(cfg)) return;

  await new Promise((listo) => setTimeout(listo, ESPERA_ANTES_DE_CONTESTAR));

  /* UNA POR VEZ: en paralelo serían varias llamadas a Claude y a Meta
     desde la misma invocación, y Cloudflare corta por pedidos salientes. */
  for (const d of disparos) {
    /* Se vuelve a mirar después de la espera: si en esos segundos dieron
       las 8, WhatsApp ya no le toca al bot. */
    if (!cfg.prueba && !canalActivo(cfg, d.canal)) continue;
    try {
      let chat = await env.DB.prepare(
        `SELECT id, canal, externo_id, humano, nombre, nota, etapa, tipo${(await hayColumnaAnuncio(env)) ? ', anuncio' : ''}
           FROM conversaciones WHERE id = ?`
      ).bind(d.conversacion).first();
      /* En modo prueba Maxi es un cliente más, y el único si está apagado. */
      const esPrueba = Boolean(cfg.prueba) && esElJefe(env, chat);
      if (!esPrueba && !canalActivo(cfg, d.canal)) continue;
      await historialDeInstagram(env, chat)
        .catch((e) => console.error('No se pudo traer la charla anterior:', e?.message ?? e));
      /* UN CLIENTE QUE YA COMPRÓ CONTESTA (casi siempre, a la posventa):
         no le habla el bot, se le avisa a Maxi para que le conteste él. */
      /* CONTESTA LA CONFIRMACIÓN DE SU VISITA: lo que dijo, a Maxi. */
      if (chat?.humano && !esElJefe(env, chat)) {
        const agendaHoy = (await leerEstado(env, 'agenda'))?.valor ?? [];
        const suya = agendaHoy.find((v) => v.chat === chat.id && v.confirmacion
          && Date.now() - new Date(v.confirmacion).getTime() < 24 * HORAS);
        if (suya) {
          const dijo = await env.DB.prepare('SELECT texto, tipo FROM mensajes WHERE id = ?').bind(d.mensaje).first();
          await anotarAviso(env, `Contestó la confirmación de su visita\n${lineaDe(chat, LISTAS.permuta,
            `${suya.visita.slice(11, 16) || 'sin hora'}: «${(dijo?.texto ?? `[${dijo?.tipo ?? 'mensaje'}]`).slice(0, 300)}»`)}`);
          continue;
        }
      }
      if (chat?.humano && chat.etapa === 'cerrado' && !esElJefe(env, chat)) {
        const dijo = await env.DB.prepare('SELECT texto, tipo FROM mensajes WHERE id = ?')
          .bind(d.mensaje).first();
        await anotarAviso(env, `Te escribió un cliente que ya compró\n${lineaDe(chat, LISTAS.permuta, `«${(dijo?.texto ?? `[${dijo?.tipo ?? 'mensaje'}]`).slice(0, 300)}»`)}`);
        continue;
      }
      if (!chat || (esElJefe(env, chat) && !esPrueba)) continue;
      /* RETARGETING: si contesta a una campaña, se anota; si pide la baja
         ("No me interesa" o un "no me escriban"), queda bloqueado para
         siempre, se le contesta una sola vez y el bot no dice nada más. */
      const rt = await RT.alEntrarMensaje(env, chat, d.mensaje, ayudasRT(env))
        .catch((e) => { console.error('Retargeting al entrar:', e?.message ?? e); return null; });
      if (rt === 'baja') continue;
      chat = await devolverSiElEquipoSeFue(env, chat);
      /* SI ENTRÓ UNA PERSONA, EL BOT NO CONTESTA MÁS (Maxi, 6/11: "cuando uno
         de nosotros entra en la conversación, listo"). Reemplaza los 20
         minutos del 31/10. Vale mientras el equipo haya escrito en la última
         semana (Maxi, 11/11): si no, el chat ya volvió al bot arriba. */
      if (!esPrueba && !chat.humano && (chat.canal === 'instagram' || chat.canal === 'messenger')) {
        const entro = await anotarAlEquipoDeMeta(env, chat).catch((e) => {
          console.error('No se pudo mirar la charla en Meta:', e?.message ?? e);
          return false;
        });
        if (entro) continue;
      }
      /* EL PRECIO SE CONTESTA SIEMPRE (Maxi, 22/11, a los gritos: a Nicolás, de
         Ushuaia, la IA lo pasó al equipo por una pregunta de la transferencia y
         cuando pidió "Me dirías el precio?" nadie le contestó). Si el chat lo pasó
         la IA (no entró nadie del equipo todavía) y pregunta el precio, el bot
         contesta igual. */
      /* Y NO SÓLO EL PRECIO (Maxi, 30/11, furioso: Gastón quería "algo más
         potente" y el de Santiago preguntó si con la repro el M240i se usa
         normal; los dos quedaron colgados horas porque el bot los había pasado
         y nadie del equipo entró). Si lo pasó la IA o quedó para tasar y nadie
         del equipo escribió, el bot sigue la charla. Cuando escribe una
         persona, el chat es del equipo como siempre. */
      let soloPrecio = false;
      if (!esPrueba && chat.humano
          && /^(La IA lo pasó|Para tasar)/.test(String(chat.nota ?? ''))
          && !/borr|baja|persona|humano|hoy|compr[oó]|enojad|queja/i.test(String(chat.nota ?? ''))
          && !(await loAtendioElEquipo(env, chat.id))) {
        soloPrecio = true;
      }
      if (!esPrueba && !soloPrecio && (chat.humano || await loAtendioElEquipo(env, chat.id))) continue;

      const ultimo = await env.DB.prepare(
        `SELECT id FROM mensajes WHERE conversacion_id = ?
          ORDER BY creado DESC, id DESC LIMIT 1`
      ).bind(chat.id).first();
      if (ultimo?.id !== d.mensaje) continue;

      /* EL FRENO CUENTA LO QUE SALIO SIN QUE EL CLIENTE DIJERA NADA.

         Antes contaba todos los mensajes nuestros de los ultimos diez
         minutos y cortaba a los cinco. Pero el bot manda cada respuesta
         en tres o cuatro partes a proposito, asi que DOS respuestas
         normales ya lo disparaban: contestaba dos veces y despues se
         quedaba mudo en plena charla, justo cuando la persona estaba
         mas enganchada.

         Lo que hay que detectar no es "muchos mensajes" sino "muchos
         mensajes sin que el otro conteste", que es la forma de un bucle.
         Mientras el cliente siga escribiendo, la cuenta se reinicia
         sola: una charla larga no se frena nunca, y un bucle se frena
         igual de rapido que antes. */
      const sinRespuesta = await env.DB.prepare(
        `SELECT COUNT(*) n FROM mensajes
          WHERE conversacion_id = ? AND direccion = 'saliente'
            AND id > COALESCE((SELECT MAX(id) FROM mensajes
                                WHERE conversacion_id = ? AND direccion = 'entrante'), 0)`
      ).bind(chat.id, chat.id).first();

      if ((sinRespuesta?.n ?? 0) >= 8) {
        console.log(JSON.stringify({
          bot: 'frenado por ráfaga', chat: chat.id, sin_respuesta: sinRespuesta.n,
        }));
        continue;
      }

      const r = await pensarRespuesta(env, chat.id, { automatico: true, deNoche: esDeNoche() });
      /* SI MIENTRAS PENSABA ESCRIBIÓ OTRA COSA, esta respuesta ya llega
         tarde (Maxi, 1/11: le preguntó qué auto era justo después de que
         lo dijo). La contesta el aviso de su mensaje nuevo. */
      const despues = await env.DB.prepare(
        `SELECT 1 FROM mensajes WHERE conversacion_id = ? AND direccion = 'entrante' AND id > ? LIMIT 1`
      ).bind(chat.id, d.mensaje).first();
      if (despues) continue;
      /* SI MIENTRAS PENSABA CONTESTÓ ALGUIEN DEL EQUIPO, el bot se calla (22/11:
         Maxi le dijo "Dale" a Pacha y el bot, que ya venía pensando, le mandó
         "Dale, cuando sepas me avisás" un instante después). */
      const equipoEscribio = await env.DB.prepare(
        `SELECT 1 FROM mensajes WHERE conversacion_id = ? AND direccion = 'saliente'
            AND COALESCE(autor,'') != 'ia' AND id > ? LIMIT 1`
      ).bind(chat.id, d.mensaje).first();
      if (equipoEscribio) continue;
      if (r.ultimo?.direccion !== 'entrante') continue;

      /* PASAR A UNA PERSONA ES AUTOMÁTICO TAMBIÉN. Si pide hablar con
         alguien o que borremos sus datos, el bot deja de contestar ese
         chat y queda anotado por qué. Igual sale el mensaje corto que
         avisa que sigue alguien. */
      /* PARA TASAR (pedido de Maxi, 28/10): un auto que dejan para ver el
         valor, en permuta o en consignación. Queda marcado en el panel con
         lo que se juntó, para tenerlo a mano en "Para tasar". La marca no
         corta la charla: eso lo decide `derivar`, aparte. */
      /* DEL ANUNCIO DE CONSIGNACIONES ES CONSIGNACIÓN (Maxi, 31/12: quedó como permuta y
         fue a Importante). Sólo es permuta si él lo dice o hay un auto nuestro de por medio. */
      if (r.paraTasar === 'permuta' && !r.autoId && !r.intencionCompra && vinoDelAnuncioDeConsignacion(chat.anuncio)
          && !HABLA_DE_PERMUTA.test(await loQueEscribio(env, chat.id))) {
        r.paraTasar = 'consignacion';
      }
      const notaTasar = r.paraTasar
        ? `${PARA_TASAR} (${r.paraTasar === 'permuta' ? 'permuta' : 'consignación'}): ${r.resumenParaTasar ?? ''}`.trim()
        : null;
      /* ATENCIÓN INSTAGRAM (Maxi, 18/11: "cuando en Instagram te mandan fotos de
         consignación, de permuta o hay una intención de compra, mandame un WhatsApp al
         2494"). Una vez por persona y por día. */
      if (chat.canal === 'instagram' && !r.esComentario) {
        const fotosRecien = r.paraTasar ? await env.DB.prepare(
          `SELECT 1 FROM mensajes WHERE conversacion_id = ? AND direccion = 'entrante'
              AND tipo IN ('imagen', 'video') AND creado > datetime('now','-30 minutes') LIMIT 1`
        ).bind(chat.id).first() : null;
        const motivo = fotosRecien
          ? `mandó fotos de su auto (${r.paraTasar === 'permuta' ? 'permuta' : 'consignación'}): ${r.resumenParaTasar ?? ''}`
          : r.intencionCompra ? `quiere comprar: ${r.intencionCompra}` : null;
        if (motivo) await avisarInstagramAMaxi(env, chat, motivo);
      }
      /* CON FOTOS DE SU AUTO, A IMPORTANTE SOLO (Maxi, 21/11, furioso: "después de
         que te mandan las fotos, ponelo en importante"; se escaparon una Ranger y un
         Clase B). Si el chat es de alguien que deja su auto (permuta o consignación)
         y ya mandó fotos o video, entra a la lista fija de Importantes en el momento.
         Si Maxi lo sacó a mano, no vuelve a entrar. */
      if (notaTasar) {
        await env.DB.prepare('UPDATE conversaciones SET nota = ?, tipo = ? WHERE id = ?')
          .bind(notaTasar, r.paraTasar === 'permuta' ? 'permuta' : 'vendedor', chat.id).run();
      }
      /* FOTOS: LA PERMUTA A IMPORTANTE, LA CONSIGNACIÓN A CONSIGNACIONES POSIBLES. La marca
         ya quedó guardada arriba. Si la foto llegó antes de saberse qué era, acá se corrige. */
      if (r.paraTasar === 'consignacion' && chat.tipo !== 'vendedor') {
        await sacarDeImportantes(env, chat.id).catch((e) => console.error('Importantes:', e?.message ?? e));
      } else if (r.paraTasar || String(chat.nota ?? '').startsWith(PARA_TASAR) || ['permuta', 'vendedor'].includes(chat.tipo)) {
        await sumarAImportantesSiHayFotos(env, chat.id, { siempre: r.paraTasar === 'permuta' && chat.tipo === 'vendedor' })
          .catch((e) => console.error('Importantes:', e?.message ?? e));
      }
      /* UNA VISITA NO CORTA LA CHARLA (Maxi, 31/10): el bot la confirma y
         sigue contestando. Si lo único que pasó fue la visita, no se pasa. */
      if (r.derivar && r.visita && /visita|venir|viene|salón|salon/i.test(r.derivar)
          && !/negoci|señ|reserv|pag|enoj|reclam|borr|persona|equipo|150\.000|130\.000/i.test(r.derivar)) {
        r.derivar = null;
      }
      /* SI QUIERE VENIR HOY, EL BOT NO CONTESTA NADA (Maxi, 14/11: "no
         contestás nada, mandás el WhatsApp y a partir de ahí se encarga el
         equipo"). Le llega a Maxi por WhatsApp y el chat pasa al equipo. */
      const hoyViene = Boolean(r.visita && !r.esComentario && r.visita.slice(0, 10) === diaDeBsAs());
      if (hoyViene) {
        r.responder = false;
        r.visitaAConfirmar = true;
        r.derivar = r.derivar ?? 'Quiere venir hoy: lo sigue el equipo';
      }
      /* TODO CHAT QUE EL BOT PASA AL EQUIPO VA A IMPORTANTE (Maxi, 30/11):
         si no, nadie lo ve y el cliente queda colgado. EXCEPTO EL QUE OFRECE SU AUTO SIN
         FOTOS (regla del 21/12): entra cuando llegan las fotos. */
      if (r.derivar && !(await ofreceSuAutoSinFotos(env, chat.id).catch(() => false))) {
        await sumarAImportantes(env, chat.id).catch((e) => console.error('Importantes:', e?.message ?? e));
      }
      if (r.derivar) {
        /* Si es para tasar, la nota de tasar se queda: dice más. */
        await env.DB.prepare('UPDATE conversaciones SET humano = 1, nota = ? WHERE id = ?')
          .bind(notaTasar ?? `La IA lo pasó: ${r.derivar}`, chat.id).run();
      }

      if (r.esComentario) await atenderComentario(env, chat, r);
      /* UN "OK" DESPUÉS DE DESPEDIRSE NO SE CONTESTA (Maxi, 28/10): el
         bot puede decidir que no hace falta decir nada. Y A QUIEN YA
         COMPRÓ, NI UNA PALABRA: pasa al equipo en silencio (Esteban,
         28/10: el bot le habló como a un desconocido). */
      else if (!r.responder) {
        console.log(JSON.stringify({ bot: r.derivar ? 'pasó en silencio' : 'no hacía falta', canal: chat.canal }));
      }
      else await mandarRespuesta(env, chat, {
        partes: r.partes, autoId: r.autoId, ubicacion: r.ubicacion, idioma: r.idioma,
        /* EL WHATSAPP SÓLO SI HACE FALTA O LO PIDE (Maxi, 16/11: "cuál es el
           sentido de mandar el teléfono todo el tiempo"). Antes salía en cada
           chat que pasaba a una persona, también a quien ofrecía servicios. */
        aWhatsapp: Boolean(r.irAWhatsapp
          || /tel[eé]fono|whats|wsp|wpp|celular|n[uú]mero|llamar/i.test(String(r.ultimo?.texto ?? ''))),
        autor: 'ia',
      });

      /* LA RANGER LTD: 4 FOTOS Y LA PREGUNTA (Maxi, 17-18/11). Si la charla es por la
         Ranger y todavía no se le mandaron, salen las 4 fotos (3 de afuera y 1 de
         adentro) y después, aparte, si es compra directa o tiene un auto para entregar
         (salvo que ya lo haya dicho). Una sola vez por chat. */
      /* 28/11: LA RANGER SE VENDIÓ (Maxi). Ya no salen sus fotos: el bot avisa que
         está vendida (ver FUERA_DEL_SITIO). */
      if (RANGER_DISPONIBLE && !r.esComentario && ['whatsapp', 'instagram', 'messenger'].includes(chat.canal)) {
        await fotosDeLaRanger(env, chat).catch((e) => console.error('Fotos de la Ranger:', e?.message ?? e));
      }

      /* LO QUE MAXI TIENE QUE SABER, en el momento: una visita, un chat
         que pasa al equipo, un auto nuevo para tasar. Uno por evento. */
      const yaAnotada = r.visitaRespaldo && ((await leerEstado(env, 'agenda'))?.valor ?? [])
        .some((v) => v.chat === chat.id && v.visita.slice(0, 10) === r.visita);
      if (r.visita && !yaAnotada) {
        await agendarVisita(env, chat, {
          visita: r.visita, auto: r.visitaAuto, nombre: r.visitaNombre, condiciones: r.visitaCondiciones, motivo: r.derivar,
          aConfirmar: r.visitaAConfirmar, claves: r.visitaClaves, sinContestar: hoyViene,
        }).catch((e) => console.error('No se pudo agendar:', e?.message ?? e));
      } else if (r.derivar) {
        /* TODO LO QUE PIDE UNA PERSONA VA A IMPORTANTE (Maxi, 30/10). */
        await escribirleAlJefe(env, `Te paso un chat\n${lineaDe(chat, LISTAS.permuta, r.derivar)}`);
      } else if (notaTasar && !r.listoParaCotizar && !String(chat.nota ?? '').startsWith(PARA_TASAR)) {
        /* UNA VEZ POR CLIENTE: cada dato nuevo reescribe la nota y antes
           salía un aviso por cada uno (29/10, tres del mismo Cruze). */
        /* PARA TASAR ES IMPORTANTE, permuta o consignación: ya hay un auto
           con datos y fotos esperando propuesta (Maxi, 29/10). */
        await escribirleAlJefe(env, 'Para tasar\n' +
          lineaDe(chat, r.paraTasar === 'consignacion' ? LISTAS.consignacion : LISTAS.permuta,
            notaTasar.replace(/^Para tasar \([^)]*\):\s*/, '')));
      }

      /* QUIÉN BUSCA QUÉ (Maxi, 2/11): lo que pide y no tenemos. */
      if (r.busca) await anotarBuscado(env, chat.id, r.busca).catch(() => {});

      /* A QUIÉN AVISARLE SI SE CAE LA RESERVA. */
      if (r.interesadoReservado) {
        const esperan = (await leerEstado(env, 'esperan_reserva'))?.valor ?? {};
        const lista = esperan[r.interesadoReservado] ?? [];
        if (!lista.includes(chat.id)) {
          esperan[r.interesadoReservado] = [...lista, chat.id].slice(-50);
          await guardarEstado(env, 'esperan_reserva', esperan);
        }
      }

      /* CON TODOS LOS DATOS Y LAS FOTOS, A IMPORTANTE PARA COTIZAR (Maxi, 6/11).
         Una vez por cliente. Si ya sale una consulta o el pase a una persona,
         esos avisos ya dicen Importante: no se manda otro más. */
      if (r.listoParaCotizar) {
        const avisados = (await leerEstado(env, 'para_cotizar_avisados'))?.valor ?? [];
        if (!avisados.includes(chat.id)) {
          if (!r.consulta && !r.derivar) {
            await escribirleAlJefe(env, `Para cotizar\n${lineaDe(chat, r.paraTasar === 'consignacion' ? LISTAS.consignacion : LISTAS.permuta, r.resumenParaTasar ?? '')}`);
          }
          await guardarEstado(env, 'para_cotizar_avisados', [...avisados, chat.id].slice(-1000));
        }
      }

      if (r.noSupo) {
        await anotarNoSupo(env, chat.id, r.noSupo)
          .catch((e) => console.error('No se pudo anotar lo que no supo:', e?.message ?? e));
      }

      /* Callado y con una pregunta para él, también le llega. */
      const noSabe = !r.esComentario && (Boolean(r.noSupo) || (!r.responder && !r.derivar && Boolean(r.consulta)));
      if (noSabe || (r.consulta && !r.derivar)) {
        await consultarAlJefe(env, chat, r.consulta ?? r.noSupo, r.ultimo?.texto, { porWhatsapp: noSabe, auto: r.autoHablado, clave: r.noSupo })
          .catch((e) => console.error('No se pudo consultar a Maxi:', e?.message ?? e));
      }

      /* Sin una palabra del mensaje: sólo qué hizo y por dónde. */
      console.log(JSON.stringify({
        bot: r.derivar ? 'derivó' : 'contestó', canal: chat.canal,
        por: r.esComentario ? 'comentario' : 'privado',
      }));
    } catch (e) {
      /* EL DETALLE Y NO SOLO EL TITULO. "Authentication Error" a secas
         no dice si la clave esta mal, si falta saldo o si el modelo no
         esta habilitado: los tres se arreglan distinto. El SDK trae el
         codigo y el cuerpo del error, y eso es lo que sirve para
         diagnosticar sin tener que adivinar. */
      console.error('El bot no pudo contestar:', JSON.stringify({
        mensaje: e?.message ?? String(e),
        status: e?.status ?? null,
        tipo: e?.error?.error?.type ?? e?.name ?? null,
        detalle: e?.error?.error?.message ?? null,
      }));
    }
  }
}

/* QUÉ AUTO Y QUÉ ENLACE TIENE UNA PUBLICACIÓN, para mostrarlo en el panel.
   Lo que ya está guardado no cuesta nada; si falta, se pregunta una sola vez
   y `deQueEs` deja guardado el auto. Si Instagram no contesta, sale sin datos
   y el chat se abre igual. */
async function datosDePublicacion(env, canal, mediaId) {
  const guardada = canal === 'instagram'
    ? ((await leerEstado(env, 'instagram_numeros'))?.valor?.publicaciones ?? [])
      .find((p) => p.id === mediaId)
    : null;
  let texto = guardada?.texto ?? null;
  let enlace = guardada?.enlace ?? null;
  let imagen = null;
  let video = null;
  const clave = CLAVE_DE_RED(canal, mediaId);
  const sabida = ((await leerEstado(env, 'publicaciones'))?.valor ?? {})[CLAVE_PUBLICACION(clave)];
  if (!enlace || !texto || !sabida) {
    try {
      const m = await leerPublicacion(env, canal, mediaId);
      texto = texto ?? m.texto;
      enlace = enlace ?? m.enlace;
      imagen = m.imagen;
      video = m.video;
    } catch (e) {
      console.error('No se pudo leer la publicación:', e?.message ?? e);
    }
  }
  const res = sabida ?? await deQueEs(env, clave, { texto, imagen, video });
  const auto = res?.tipo === 'auto'
    ? await env.DB.prepare('SELECT marca, modelo, anio, estado FROM autos WHERE id = ?').bind(res.auto).first()
    : null;
  return {
    auto: auto ? `${auto.marca} ${auto.modelo} ${auto.anio ?? ''}`.trim() : null,
    vendido: auto?.estado === 'vendido',
    enlace,
  };
}

/* UN COMENTARIO, EN INSTAGRAM O EN FACEBOOK. Los dos se atienden igual
   y a propósito: para el que comenta y para el negocio es lo mismo
   —alguien preguntando abajo de una publicación— y lo único que cambia
   es a qué API hay que pedírselo. Esa diferencia ya quedó resuelta en
   `megustaEnComentario`, `avisarEnElComentario` y `mandarUno`.

   El me gusta va primero y aparte: a un comentario amable se le pone
   aunque no haya nada que contestar, y si falla no frena lo demás.
   Después, si hay que escribirle, va UN privado —la respuesta privada a
   un comentario se usa una sola vez, así que las partes y el link van
   juntos en ese mensaje— y recién cuando salió, el aviso público abajo
   del comentario. En ese orden: avisar que escribimos antes de haber
   escrito es mentirle a todo el que lo lea. */
async function atenderComentario(env, chat, r) {
  const comentario = r.ultimo;
  if ((chat.canal !== 'instagram' && chat.canal !== 'messenger') || !comentario?.externo_id) return;

  if (r.megusta) {
    try { await megustaEnComentario(env, chat.canal, comentario.externo_id); }
    catch (e) { console.error('No se pudo dar me gusta:', e?.message ?? e); }
  }

  /* Si no consulta, no va privado. Si el comentario suma o es una queja, se
     le contesta en público (Maxi, 26/11); si fue amable, las gracias abajo
     (Maxi, 6/11). */
  if (!r.responder && !r.derivar) {
    if (r.respuestaPublica) {
      try { if (await responderEnPublico(env, chat, comentario, r.respuestaPublica)) return; }
      catch (e) { console.error('No se pudo responder en el comentario:', e?.message ?? e); }
    }
    if (r.megusta) {
      try { await agradecerComentario(env, chat, comentario, r.idioma); }
      catch (e) { console.error('No se pudo agradecer el comentario:', e?.message ?? e); }
    }
    return;
  }

  if (comentario.media_id) {
    const yaFuimos = await env.DB.prepare(
      `SELECT 1 FROM mensajes WHERE conversacion_id = ? AND direccion = 'saliente'
          AND media_id = ? LIMIT 1`
    ).bind(chat.id, comentario.media_id).first();
    if (yaFuimos) return;
  }

  /* SIN LINK (Maxi, 4/11): Meta deja un solo mensaje y, pegado al texto, el
     link no muestra la foto. Sale después, en la charla, con "ficha_de". */
  /* TAMPOCO AL CONTESTAR UN COMENTARIO SE PREGUNTA EL NOMBRE (24/11, Ana Bauer). */
  const partesSinNombre = (r.partes ?? []).map((t) => String(t)
    .replace(/[^.!?]*c[oó]mo (es tu nombre|te llam[aá]s)[^.!?]*\?\s*/gi, '')
    .replace(/^\s*$/, '').trim()).filter(Boolean);
  const texto = armarTextos(partesSinNombre.length ? partesSinNombre.map((t, i) => (i === 0 && !/^hola/i.test(t) && /^hola/i.test(String(r.partes?.[0] ?? '')) ? `Hola! ${t}` : t)) : r.partes, [
    await ubicacionSinRepetir(env, chat.id, r.ubicacion),
    /* Sólo si hace falta o lo pide (Maxi, 16/11), igual que en los privados. */
    r.irAWhatsapp || /tel[eé]fono|whats|wsp|wpp|celular|n[uú]mero|llamar/i.test(String(r.ultimo?.texto ?? '')) ? A_WHATSAPP : null,
  ].filter(Boolean)).join('\n\n');

  const id = await mandarUno(env, chat, texto, { comentarioId: comentario.externo_id });
  await guardarSaliente(env, chat.id, texto, 'ia', id, { mediaId: comentario.media_id });

  try { await avisarEnElComentario(env, chat.canal, comentario.externo_id, enIdioma(r.idioma)?.avisos ?? AVISOS); }
  catch (e) { console.error('No se pudo avisar en el comentario:', e?.message ?? e); }
}

/* LAS GRACIAS ABAJO DEL COMENTARIO: una por persona y publicación, y con un
   tope por día. Muchas respuestas públicas iguales se leen como spam y Meta
   puede restringir la cuenta (Maxi: "si ves que estamos por restringir algo,
   no lo hagas"). Van en `estado` y no en `mensajes`: un saliente ahí haría
   creer al bot que ya le escribió por privado. */
const TOPE_GRACIAS_POR_DIA = 40;

/* LA RESPUESTA PÚBLICA ESCRITA POR EL BOT (Maxi, 26/11: "si el comentario
   suma, conversamos; si es mala onda o queja, se responde con respeto").
   Una por comentario, entra en el mismo tope diario que las gracias (muchas
   respuestas públicas juntas se leen como spam) y como mucho 4 por persona
   y publicación por día. Queda anotada en `estado`, no en `mensajes`: un
   saliente ahí haría creer al bot que ya le escribió por privado. */
function textoPublicoSeguro(t) {
  const x = String(t ?? '').trim().replace(/^[¿¡]+/, '').replace(/\s[¿¡]/g, ' ');
  if (!x || x.length > 600) return null;
  if (/\[|https?:|www\.|\bUSD\b|US\$|\$\s?\d|\d{2}[.,]?\d{3}/i.test(x)) return null;
  return x;
}

async function responderEnPublico(env, chat, comentario, texto) {
  const antes = (await leerEstado(env, 'gracias_comentarios'))?.valor ?? {};
  const hoy = hoyEnBsAs();
  const cuantos = antes.dia === hoy ? (antes.cuantos ?? 0) : 0;
  const hechos = antes.hechos ?? [];
  const propia = `p:${comentario.externo_id}`;
  const porPersona = `${chat.id}:${comentario.media_id ?? ''}:${hoy}`;
  const deEsta = antes.dia === hoy ? (antes.por_persona?.[porPersona] ?? 0) : 0;
  if (hechos.includes(propia) || cuantos >= TOPE_GRACIAS_POR_DIA || deEsta >= 4) return false;
  await avisarEnElComentario(env, chat.canal, comentario.externo_id, texto);
  await guardarEstado(env, 'gracias_comentarios', {
    ...antes, dia: hoy, cuantos: cuantos + 1, hechos: [...hechos, propia].slice(-1000),
    por_persona: { ...(antes.dia === hoy ? antes.por_persona ?? {} : {}), [porPersona]: deEsta + 1 },
  });
  await anotarRespuestaPublica(env, chat, comentario, texto).catch(() => {});
  return true;
}

/* Para revisarlas después (revisión nocturna): las últimas 200. */
async function anotarRespuestaPublica(env, chat, comentario, texto) {
  const antes = (await leerEstado(env, 'respuestas_publicas'))?.valor ?? [];
  await guardarEstado(env, 'respuestas_publicas', [...antes, {
    cuando: new Date().toISOString(), conversacion: chat.id, canal: chat.canal,
    comentario: String(comentario.texto ?? '').slice(0, 300), respuesta: texto,
  }].slice(-200));
}

async function agradecerComentario(env, chat, comentario, idioma) {
  const antes = (await leerEstado(env, 'gracias_comentarios'))?.valor ?? {};
  const hoy = hoyEnBsAs();
  const cuantos = antes.dia === hoy ? (antes.cuantos ?? 0) : 0;
  const hechos = antes.hechos ?? [];
  const clave = `${chat.id}:${comentario.media_id ?? comentario.externo_id}`;
  if (hechos.includes(clave) || cuantos >= TOPE_GRACIAS_POR_DIA) return;

  await avisarEnElComentario(env, chat.canal, comentario.externo_id, enIdioma(idioma)?.gracias ?? GRACIAS);
  await guardarEstado(env, 'gracias_comentarios', {
    ...antes, dia: hoy, cuantos: cuantos + 1, hechos: [...hechos, clave].slice(-1000),
  });
}

/* SE CONTESTA 200 SIEMPRE QUE EL AVISO SEA DE META, y rápido. Si Meta
   no recibe un 200 en unos segundos, reintenta el mismo aviso una y otra
   vez, y si falla seguido termina desactivando la dirección. Lo que haya
   que hacer con el mensaje no puede demorar esta respuesta.

   MIENTRAS NO ESTÉ LA CLAVE SECRETA, se acepta y se anota como "sin
   verificar". Así el botón "Probar" del panel de Meta funciona desde el
   primer minuto; cuando se cargue META_APP_SECRET, lo que no venga
   firmado se rechaza. Nada de lo que llega sin verificar se usa para
   responder.

   EL CONTENIDO DE LOS MENSAJES NO VA AL LOG. Antes se anotaba el aviso
   entero porque no se guardaba en ningún lado y era la única forma de
   ver qué llegaba. Ahora se guarda en la base, con plazo y con borrado,
   y el log de Cloudflare no tiene ninguna de las dos cosas: queda solo
   el recuento, que alcanza para saber si el webhook anda.

   SI FALLA LA BASE SE CONTESTA 200 IGUAL. Un 500 acá hace que Meta
   reintente, y si el problema persiste termina dando de baja la
   dirección. El reintento no pierde nada —el id de mensaje es único— así
   que conviene aceptar y anotar el error.

   HAY DOS CLAVES SECRETAS, NO UNA, Y ESTO COSTÓ UNA TARDE.
   ──────────────────────────────────────────────────────────────────
   WhatsApp y Messenger firman con la clave de la app de Facebook
   (`META_APP_SECRET`). Instagram, cuando se conecta por "inicio de
   sesión de Instagram", es otra app con su propio identificador y su
   PROPIA clave: en el panel aparece como "Clave secreta de la app de
   Instagram", separada de la otra.

   Con una sola clave cargada, todo aviso de Instagram fallaba la firma
   y se iba en un 401 antes de llegar a guardarse. Y el 401 no anotaba
   nada, así que desde afuera era idéntico a que no llegara nada: no
   había forma de distinguir "Meta no mandó" de "llegó y lo rechacé".

   Por eso ahora: se prueba contra las dos claves que estén cargadas, y
   SI NINGUNA DA, SE ANOTA. El rechazo tiene que dejar rastro, porque es
   justo el caso que uno necesita ver. */
async function recibirDeMeta(peticion, env, ctx) {
  const crudo = await peticion.text();
  const firma = peticion.headers.get('x-hub-signature-256');

  /* Las que estén cargadas. Cada canal firma con la suya y acá no se
     sabe cuál es sin parsear el cuerpo, que todavía no es de fiar. */
  const claves = [
    ['facebook',  env.META_APP_SECRET],
    ['instagram', env.META_IG_APP_SECRET],
  ].filter(([, valor]) => valor);

  let verificado = null;
  for (const [cual, valor] of claves) {
    if (await firmaDeMetaValida(crudo, firma, valor)) { verificado = cual; break; }
  }

  if (claves.length && !verificado) {
    /* SIN NADA DEL CUERPO: no está verificado, así que no se anota ni
       una letra de lo que trajo. Sólo que hubo un rechazo y si venía
       firmado, que es lo único que hace falta para diagnosticar. */
    console.log(JSON.stringify({
      meta: 'firma inválida',
      traia_firma: Boolean(firma),
      claves_probadas: claves.map(([cual]) => cual),
    }));
    return new Response('Firma inválida', { status: 401 });
  }

  let aviso = null;
  try { aviso = JSON.parse(crudo); } catch { /* cuerpo ilegible */ }

  /* LOS ESTADOS DE LOS ENVÍOS DEL RETARGETING (entregado, leído, falló).
     Sólo con firma verificada, como todo lo que se usa. */
  if (verificado) await RT.estadosDelAviso(env, aviso).catch((e) => console.error('Retargeting, estados:', e?.message ?? e));
  if (verificado) await anotarEstadosDeEnvio(env, aviso).catch((e) => console.error('Estados de envío:', e?.message ?? e));

  let guardados = 0;
  let disparos = [];
  try {
    const lista = mensajesDelAviso(aviso, env.WHATSAPP_PHONE_ID);
    if (lista.length) {
      disparos = await guardarEntrantes(env, lista);
      guardados = lista.length;
    }
  } catch (e) {
    console.error('No se pudo guardar el aviso de Meta:', e?.message ?? e);
  }

  /* EL BOT CONTESTA DESPUÉS DE ESTA RESPUESTA, no antes: Meta necesita
     el 200 en segundos —si tarda, reintenta el mismo aviso y a la larga
     desactiva la dirección— y el bot espera a que la persona termine de
     escribir. `waitUntil` deja que siga trabajando con la respuesta ya
     enviada.
     SÓLO CON FIRMA VERIFICADA (regla 11): lo que no se pudo verificar
     se guarda, pero nunca se usa para contestar. */
  if (verificado && disparos.length && ctx) {
    /* Primero los audios a texto, así el bot ya los lee al contestar. */
    ctx.waitUntil((async () => {
      await Promise.all([
        transcribirAudios(env, disparos.audios),
        describirFotos(env, disparos.fotos),
      ]);
      /* Lo que escribe Maxi no es una consulta: es el jefe. Salvo en modo
         prueba, donde hace de cliente. */
      const cfgPrueba = (await configDelBot(env)).prueba;
      const delJefe = [];
      const deClientes = [];
      for (const d of disparos) {
        const c = await env.DB.prepare('SELECT canal, externo_id FROM conversaciones WHERE id = ?')
          .bind(d.conversacion).first();
        (esElJefe(env, c) && !cfgPrueba ? delJefe : deClientes).push(d);
      }
      for (const d of delJefe) {
        await atenderAlJefe(env, d.conversacion, d.mensaje, { cita: d.cita })
          .catch((e) => console.error('No se pudo atender a Maxi:', e?.message ?? e));
      }
      /* La agenda primero: no depende de que la IA conteste (Maxi, 17/12). */
      if (deClientes.length) await anotarVisitasSinBot(env, deClientes)
        .catch((e) => console.error('No se pudo anotar la visita:', e?.message ?? e));
      /* A la par de contestar, para no demorar la respuesta al cliente. */
      if (deClientes.length) await Promise.all([
        revisarConfirmaciones(env, deClientes)
          .catch((e) => console.error('No se pudo revisar la confirmación:', e?.name ?? 'error')),
        atenderSolo(env, deClientes),
      ]);
    })());
  }

  /* El `object` sale de un cuerpo que puede venir de cualquiera, así que
     al log va sólo si es uno de los tres que conocemos. Pegar texto
     ajeno en el log es ensuciarlo con lo que el otro quiera escribir. */
  const CANALES_META = ['whatsapp_business_account', 'instagram', 'page'];
  const canal = CANALES_META.includes(aviso?.object) ? aviso.object : 'desconocido';

  /* A QUE NUMERO NUESTRO ENTRO EL AVISO, y con que campo. Teniendo dos
     numeros dados de alta —el de prueba y el del negocio— un aviso que
     llega no dice por si solo cual de los dos lo recibio, y sin eso no
     hay forma de saber si el numero nuevo esta andando.

     ES UN DATO NUESTRO, NO DE NADIE MAS: el telefono del negocio esta
     publicado en la web. El de la otra persona sigue sin ir al log.

     `campo` es el tipo de aviso ('messages', 'smb_message_echoes',
     'history'...). Hoy solo se leen los mensajes; ver cual llega es lo
     que dice si falta atender alguno. */
  const cambios = (aviso?.entry ?? []).flatMap((e) => e.changes ?? []);
  const nuestro = cambios.map((c) => c?.value?.metadata?.display_phone_number).find(Boolean) ?? null;
  const campos = [...new Set(cambios.map((c) => c?.field).filter(Boolean))];

  console.log(JSON.stringify({
    meta: verificado ? `verificado (${verificado})` : 'sin verificar (no hay claves cargadas)',
    canal,
    a: nuestro,
    campos,
    mensajes: guardados,
    contestando: verificado ? disparos.length : 0,
  }));

  return new Response('ok', { status: 200 });
}

/* ── el panel ────────────────────────────────────────────────────── */

function pedirClave(env) {
  if (!env.CLAVE_ADMIN || !env.FIRMA_SESION) {
    return new Response(
      'Falta configurar el panel. Cargá los dos secretos:\n\n' +
      '  npx wrangler secret put CLAVE_ADMIN\n' +
      '  npx wrangler secret put FIRMA_SESION\n',
      { status: 503, headers: { 'content-type': 'text/plain; charset=utf-8' } }
    );
  }
  return null;
}

/* ══════════════════════════════════════════════════════════════════ */

export default {
  async fetch(peticion, env, ctx) {
    const url = new URL(peticion.url);
    const ruta = url.pathname.replace(/\/+$/, '') || '/';
    const metodo = peticion.method;

    try {
      /* ── LA VERIFICACION DE GOOGLE SEARCH CONSOLE ─────────────────

         El archivo esta en public/ como cualquier otro, pero la capa de
         assets tiene `html_handling: auto-trailing-slash`: a todo .html
         le saca la extension. O sea que el archivo se sirve bien en
         /googleecbc432f0d3bc834 y la direccion QUE GOOGLE PIDE —la que
         termina en .html— contesta un 307 hacia ella.

         Google casi seguro sigue ese redirect. "Casi seguro" no alcanza
         para una verificacion que, si falla, no dice por que: se
         contesta 200 en la direccion exacta y listo.

         Se lee del propio archivo en vez de escribir el texto aca: el
         archivo es el que Google dio y sigue siendo el unico lugar
         donde vive ese dato.

         LA REGLA NO NOMBRA UN TOKEN, RECONOCE LA FORMA. Google cambia
         el archivo cada vez que uno vuelve a verificar, y con el token
         escrito aca cada cambio pedia tocar el codigo. Asi, cambiar de
         token es dejar el archivo nuevo en public/ y corregir una linea
         en wrangler.jsonc, que es la unica que si tiene que nombrarlo.

         Si el archivo no esta, `ARCHIVOS.fetch` contesta lo que
         corresponde y no se inventa un 200: un token que no existe
         tiene que dar 404, no una pagina en blanco que Google lea como
         valida.

         Va PRIMERO de todo y no mezclado con el resto de las rutas
         porque no es parte de la API: es un archivo, y esta linea
         existe solo para saltear el renombrado de la capa de assets. */
      const verificacion = ruta.match(/^\/(google[a-z0-9]+)\.html$/);
      if (verificacion) {
        const archivo = new URL('/' + verificacion[1], url);
        const r = await env.ARCHIVOS.fetch(new Request(archivo, peticion));
        return new Response(r.body, {
          status: r.status,
          headers: { 'content-type': 'text/html; charset=utf-8' },
        });
      }

      /* ── LAS FOTOS ────────────────────────────────────────────────
         Salen de R2 con cache eterno porque la llave lleva un
         identificador único: si la foto cambia, cambia la dirección, así
         que la vieja no le sirve a nadie. */
      if (ruta.startsWith('/fotos/')) {
        if (metodo !== 'GET' && metodo !== 'HEAD') return error('Método no permitido', 405);
        const clave = decodeURIComponent(ruta.slice('/fotos/'.length));

        /* PEDIDOS POR TRAMO, Y NO ES UN LUJO: SIN ESTO SAFARI NO
           REPRODUCE.

           Para una imagen da igual, se manda entera. Para un <video>
           no: Safari abre pidiendo `Range: bytes=0-1` y si le contestan
           200 con el archivo completo, en vez de 206 con el tramo, da
           el video por no reproducible y no vuelve a intentar. Chrome
           lo tolera, y por eso es la clase de cosa que funciona en la
           máquina del que la programó.

           R2 lee tramos de una, así que el Worker no baja el archivo
           entero para recortar dos bytes. */
        const tramo = peticion.headers.get('range');
        const pedido = tramo && /^bytes=(\d*)-(\d*)$/.exec(tramo.trim());

        if (pedido) {
          const desde = pedido[1] === '' ? undefined : Number(pedido[1]);
          const hasta = pedido[2] === '' ? undefined : Number(pedido[2]);
          /* Los dos vacíos —"bytes=-"— no piden nada; se sirve entero. */
          const rango = desde === undefined
            ? (hasta === undefined ? null : { suffix: hasta })
            : { offset: desde, ...(hasta === undefined ? {} : { length: hasta - desde + 1 }) };

          if (rango) {
            const parte = await env.FOTOS.get(clave, { range: rango });
            if (!parte) return new Response('No está', { status: 404 });
            const r = parte.range || {};
            const arranca = r.offset ?? 0;
            const largo = r.length ?? parte.size;
            return new Response(parte.body, {
              status: 206,
              headers: {
                'content-type': parte.httpMetadata?.contentType || 'application/octet-stream',
                'content-range': `bytes ${arranca}-${arranca + largo - 1}/${parte.size}`,
                'content-length': String(largo),
                'accept-ranges': 'bytes',
                'cache-control': 'public, max-age=31536000, immutable',
                etag: parte.httpEtag,
              },
            });
          }
        }

        const obj = await env.FOTOS.get(clave);
        if (!obj) return new Response('No está', { status: 404 });
        return new Response(obj.body, {
          headers: {
            'content-type': obj.httpMetadata?.contentType || 'image/webp',
            'content-length': String(obj.size),
            /* Se anuncia siempre, aunque este pedido no traiga tramo: es
               así como el navegador sabe que puede pedirlos. */
            'accept-ranges': 'bytes',
            'cache-control': 'public, max-age=31536000, immutable',
            etag: obj.httpEtag,
          },
        });
      }

      /* ── LA PÁGINA DE UN AUTO ─────────────────────────────────────

         El id es lo último de la dirección, después del último guión.
         Todo lo de adelante es texto para leer: no se compara para
         resolver el pedido, pero sí para corregirlo. */
      const pedidoDeAuto = ruta.match(/^\/auto\/(.+)$/);
      if (pedidoDeAuto) {
        if (metodo !== 'GET' && metodo !== 'HEAD') return error('Método no permitido', 405);

        const partes = decodeURIComponent(pedidoDeAuto[1]).split('-');
        const id = partes.pop();
        if (!/^\d+$/.test(id)) return Response.redirect(new URL('/garage/', url), 302);

        const fila = await env.DB
          .prepare(`SELECT * FROM autos WHERE id = ? AND estado IN ('publicado', 'vendido')`)
          .bind(id).first();

        /* UN AUTO QUE YA NO ESTÁ MANDA AL GARAGE Y NO A UN 404.
           Estas direcciones se comparten por WhatsApp y sobreviven al
           auto: el que la abre tres meses después es alguien que quiere
           comprar. Dejarlo en una página de error es perderlo; dejarlo
           en el listado es la respuesta útil. Va como 302 —"por ahora
           está acá"— porque el borrador de hoy puede publicarse mañana
           en esta misma dirección. */
        if (!fila) return Response.redirect(new URL('/garage/', url), 302);

        const auto = (await conFotos(env, [fila]))[0];

        /* LA DIRECCIÓN BUENA ES UNA SOLA. Si el texto no coincide —le
           cambiaron el modelo al auto, o alguien recortó el link— se
           contesta un 301 hacia la que corresponde. Sin esto, la misma
           ficha existiría en infinitas direcciones y Google las trataría
           como copias compitiendo entre sí. */
        const canonica = enlaceDe(auto);
        if (ruta !== canonica) {
          return Response.redirect(new URL(canonica, url), 301);
        }

        return paginaDeAuto(peticion, env, url, auto);
      }

      /* ── EL MAPA DEL SITIO ────────────────────────────────────────

         SE ARMA ACÁ Y YA NO ES UN ARCHIVO. Era una lista de tres
         páginas escrita a mano, con una nota que decía que el día que
         cada auto tuviera dirección propia iban a ir ahí. Ese día es
         hoy, y mantenerla a mano sería acordarse de tocar un archivo
         cada vez que entra o sale un auto. Sale de la base, así que
         siempre dice la verdad.

         LOS VENDIDOS VAN, CON MENOS PRIORIDAD. Son páginas reales que
         alguien puede tener guardadas, pero no es lo que queremos que
         Google muestre primero. */
      if (ruta === '/sitemap.xml') {
        if (metodo !== 'GET' && metodo !== 'HEAD') return error('Método no permitido', 405);

        const { results } = await env.DB.prepare(
          `SELECT id, marca, modelo, anio, estado, editado FROM autos
            WHERE estado IN ('publicado', 'vendido')
            ORDER BY orden, creado DESC`
        ).all();

        const fijas = [
          ['/', 'weekly', '1.0'],
          ['/garage/', 'daily', '0.9'],
          ['/por-que-elegirnos/', 'monthly', '0.6'],
          ['/privacidad/', 'yearly', '0.2'],
          ['/terminos/', 'yearly', '0.2'],
        ].map(([donde, cada, peso]) =>
          `  <url>\n    <loc>${SITIO}${donde}</loc>\n` +
          `    <changefreq>${cada}</changefreq>\n    <priority>${peso}</priority>\n  </url>`);

        const autos = results.map((a) =>
          `  <url>\n    <loc>${SITIO}${enlaceDe(a)}</loc>\n` +
          (a.editado ? `    <lastmod>${String(a.editado).slice(0, 10)}</lastmod>\n` : '') +
          `    <changefreq>weekly</changefreq>\n` +
          `    <priority>${a.estado === 'vendido' ? '0.3' : '0.8'}</priority>\n  </url>`);

        return new Response(
          '<?xml version="1.0" encoding="UTF-8"?>\n' +
          '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
          fijas.concat(autos).join('\n') + '\n</urlset>\n',
          {
            headers: {
              'content-type': 'application/xml; charset=utf-8',
              'cache-control': 'public, max-age=3600',
            },
          }
        );
      }

      /* LA PESTAÑA PUENTE DE LAS ETIQUETAS (3/12). La abre la pestaña de WhatsApp
         Web de Maxi y se queda abierta: cada dos minutos le pasa a WhatsApp a quién
         etiquetar. WhatsApp Web no deja pedirle nada al panel por su cuenta. */
      if (ruta === '/admin/etiquetas') {
        return new Response(PUENTE_ETIQUETAS, {
          headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'x-robots-tag': 'noindex, nofollow' },
        });
      }

      /* ── EL PANEL ─────────────────────────────────────────────── */
      if (ruta === '/admin') {
        const falta = pedirClave(env);
        if (falta) return falta;
        return new Response(PANEL, {
          headers: {
            'content-type': 'text/html; charset=utf-8',
            'cache-control': 'no-store',
            /* Que no lo indexe nadie: es una puerta de servicio. */
            'x-robots-tag': 'noindex, nofollow',
          },
        });
      }

      /* ── SESIÓN ───────────────────────────────────────────────── */
      if (ruta === '/api/sesion' && metodo === 'GET') {
        return json({ activa: await sesionValida(peticion, env) });
      }

      if (ruta === '/api/entrar' && metodo === 'POST') {
        const falta = pedirClave(env);
        if (falta) return error('El panel todavía no está configurado', 503);

        const { clave } = await peticion.json().catch(() => ({}));
        const a = textoABytes(String(clave ?? ''));
        const b = textoABytes(env.CLAVE_ADMIN);
        const bien = a.length === b.length && crypto.subtle.timingSafeEqual(a, b);
        /* Un rato de espera fijo: encarece probar claves de a miles sin
           molestar a quien la escribe bien. */
        await new Promise((r) => setTimeout(r, 350));
        if (!bien) return error('Clave incorrecta', 401);

        const vence = Date.now() + 7 * 24 * 60 * 60 * 1000;
        const galleta = await firmar(env, `admin|${vence}`);
        return json({ ok: true }, 200, {
          'set-cookie': `sesion=${encodeURIComponent(galleta)}; Path=/; HttpOnly; Secure; ` +
                        `SameSite=Strict; Max-Age=${7 * 24 * 60 * 60}`,
        });
      }

      if (ruta === '/api/salir' && metodo === 'POST') {
        return json({ ok: true }, 200, {
          'set-cookie': 'sesion=; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=0',
        });
      }

      /* ── LAS IMÁGENES FIJAS ───────────────────────────────────────
         Devuelve sólo los slots que TIENEN reemplazo. La página ya trae
         sus fotos de siempre escritas en el HTML; esto le dice cuáles
         cambiar. Con la tabla vacía la respuesta es `{}` y el sitio se
         ve exactamente como antes de que esto existiera. */
      if (ruta === '/api/medios' && metodo === 'GET') {
        const { results } = await env.DB
          .prepare('SELECT slot, variante, clave, clase FROM medios').all();
        /* Un objeto por lugar, con una entrada por pantalla cargada:

             { 'collage-ciudad': { compu: {clave, clase},
                                   celular: {clave, clase} } }

           Va la clase además de la clave porque el fondo del collage
           puede ser un video o una foto, y la página necesita saber cuál
           para poner <video> o <img>. La clave viene completa —con
           extensión— así que la dirección es `/fotos/` + clave. */
        const mapa = {};
        for (const m of results) {
          /* SOLO LOS LUGARES QUE SIGUEN EXISTIENDO.

             Esto leia la tabla entera sin preguntarle nada a SLOTS: la
             lista blanca mandaba al ESCRIBIR pero no al leer. Mientras
             los lugares solo se agregaban daba igual; el dia que se
             saco uno —los cuatro de la nota— su fila quedo en la tabla
             y la pagina la seguia recibiendo, con un slot que ya no
             existe en ningun lado.

             Preguntando aca, sacar un lugar de SLOTS alcanza para que
             deje de servirse, sin depender de que alguien se acuerde de
             limpiar la base. */
          if (!SLOTS[m.slot]) continue;
          (mapa[m.slot] ||= {})[m.variante] = { clave: m.clave, clase: m.clase };
        }
        return json(mapa, 200, { 'cache-control': 'public, max-age=60' });
      }

      /* ── CATÁLOGO PÚBLICO ─────────────────────────────────────────

         LO PUBLICADO Y LO VENDIDO. Los vendidos salieron a la luz
         cuando el garage sumo su propia solapa: ya no son unidades a la
         venta, son la prueba de lo que paso por la casa.

         EL BORRADOR SIGUE SIN SALIR, y esa distincion es la que importa:
         un borrador es un auto a medio cargar —sin fotos, sin precio,
         con datos que todavia se estan escribiendo— y mostrarlo seria
         publicar por accidente. Un vendido, en cambio, esta completo;
         lo unico que cambio es que ya no esta disponible.

         El `estado` viaja en la respuesta porque quien la lee necesita
         poder separarlos: el garage no mezcla vendidos con disponibles
         en la misma lista. */
      if (ruta === '/api/autos' && metodo === 'GET') {
        const grupo = url.searchParams.get('grupo');
        if (grupo && !GRUPOS.includes(grupo)) return error('Grupo desconocido');

        const { results } = await env.DB.prepare(
          `SELECT * FROM autos
            WHERE estado IN ('publicado', 'vendido') ${grupo ? 'AND grupo = ?' : ''}
            ORDER BY orden, creado DESC`
        ).bind(...(grupo ? [grupo] : [])).all();

        /* RESERVADO CON SEÑA (Maxi, 2/12): sigue en la lista de
           disponibles, pero con su sello. */
        const reservadosIds = (await leerEstado(env, 'reservados'))?.valor ?? [];
        const marcados = results.map((a) => ({ ...a, reservado: a.estado === 'publicado' && reservadosIds.includes(a.id) }));
        return json({ autos: await conFotos(env, marcados) }, 200, {
          'cache-control': 'public, max-age=60',
        });
      }

      const unAuto = ruta.match(/^\/api\/autos\/(\d+)$/);
      if (unAuto && metodo === 'GET') {
        /* Mismo criterio que la lista: si un vendido se muestra, su
           ficha tiene que poder abrirse. El borrador no. */
        const fila = await env.DB
          .prepare(`SELECT * FROM autos WHERE id = ? AND estado IN ('publicado', 'vendido')`)
          .bind(unAuto[1]).first();
        if (!fila) return error('No está', 404);
        const reservadosIds = (await leerEstado(env, 'reservados'))?.valor ?? [];
        fila.reservado = fila.estado === 'publicado' && reservadosIds.includes(fila.id);
        return json({ auto: (await conFotos(env, [fila]))[0] });
      }

      /* ── EL WEBHOOK DE META ────────────────────────────────────── */
      if (ruta === '/api/meta/webhook') {
        if (metodo === 'GET') return verificarWebhook(url, env);
        if (metodo === 'POST') return recibirDeMeta(peticion, env, ctx);
        return error('Método no permitido', 405);
      }

      /* ── DE ACÁ PARA ABAJO, TODO PIDE SESIÓN ─────────────────── */
      if (ruta.startsWith('/api/admin')) {
        if (!(await sesionValida(peticion, env))) return error('Sin sesión', 401);
        if (ruta === '/api/admin/gasto-ia') return rutaGasto(peticion, env, metodo);
        /* La pantalla en inglés de conexiones y moderación (src/conexiones.js). */
        if (ruta.startsWith('/api/admin/conexiones/')) {
          const r = await rutasConexiones(peticion, env, ruta, metodo,
            { json, error, igLlamar, fbLlamar, fbComoPagina, paginaId: LA_PAGINA(env) });
          return r ?? error('No existe', 404);
        }
        if (ruta.startsWith('/api/admin/retargeting/')) {
          const r = await RT.rutas(peticion, env, ruta, metodo, ayudasRT(env));
          if (r) return r;
        }
        return admin(peticion, env, ruta, metodo, ctx);
      }

      return new Response('No está', { status: 404 });
    } catch (e) {
      /* El detalle va al log de Cloudflare, no a la respuesta: un
         mensaje de la base cuenta el nombre de las tablas. */
      console.error(e);
      return error('Algo falló del lado del servidor', 500);
    }
  },

  /* ── LA LIMPIEZA DE LOS 12 MESES ───────────────────────────────

     Corre sola una vez por día (ver `triggers` en wrangler.jsonc).

     EL PLAZO ESTÁ DECLARADO ANTE META Y PUBLICADO EN /privacidad/. No es
     una decisión técnica que se pueda cambiar acá sin más: si cambia el
     número, cambia también la política y las respuestas en Meta el mismo
     día.

     SE CUENTA DESDE EL ÚLTIMO MENSAJE, no desde el primero: una
     conversación viva sigue sirviendo para la consulta en curso, y una
     que murió hace un año no le sirve a nadie.

     El CASCADE de la tabla se lleva los mensajes. */
  /* DOS TAREAS Y UN SOLO DISPARADOR, QUE SE REPARTEN POR LA HORA.

     La limpieza es diaria y corre de madrugada. Las estadísticas se
     refrescan cada media hora para que el panel esté al día sin que
     nadie entre: antes sólo se actualizaban cuando alguien abría la
     pestaña, así que el primero del día siempre veía datos de ayer.

     UNA TANDA POR VUELTA, Y NO TODO. Son treinta y pico de consultas y
     Cloudflare corta antes; además Instagram limita a 200 por hora.
     Avanzando de a poco, el recorrido completo se da solo en un par de
     horas y no se gasta casi nada. Dónde quedó se guarda, así que cada
     vuelta sigue por donde iba. */
  async scheduled(evento, env, _ctx) {
    const hora = new Date(evento.scheduledTime ?? Date.now()).getUTCHours();
    const minutoDelReloj = new Date(evento.scheduledTime ?? Date.now()).getUTCMinutes();

    /* LO QUE MANDA A MAXI VA PRIMERO Y EN LA COLA (30/10: el buen día de
       las 8:30 y el repaso de las 21 no llegaban). Antes corrían al final
       de esta vuelta, después de ponerse al día, que
       piensan con Claude y tardan: la vuelta se cortaba antes. Ahora se
       encargan a la cola de envíos, que corre aparte y sin ese límite. */
    /* HOY EN EL SALÓN, A LAS 7:30 (Maxi, 31/10). */
    if (hora === 10 && minutoDelReloj >= 30 && minutoDelReloj < 35) {
      await hoyEnElSalon(env).catch((e) => console.error('No salió hoy en el salón:', e?.message ?? e));
    }
    /* A MAXI NO LE SALE NADA SOLO (24/11: "si yo no te lo pido, vos no me lo mandás"):
       ni la lista de las 8, ni el resumen de las 8:30, ni el repaso de las 21, ni el
       resumen de las 23. Se arman a pedido (/api/admin/lista-del-dia, /resumen,
       /resumen-noche). */
    /* LAS 14 EN BUENOS AIRES (17 UTC): se confirman las visitas de mañana (Maxi, 22/12:
       "empezá a mandarla a las 14"; antes 17 el 14/12 y 20 el 6/11). Así hay tiempo de
       reacomodar. */
    if (hora === 17 && minutoDelReloj < 5) {
      await confirmarVisitasDeManana(env).catch((e) =>
        anotarAviso(env, `No pude confirmar las visitas de mañana: ${String(e?.message ?? e).slice(0, 200)}`));
    }
    /* Constancia de que la vuelta arrancó, para poder verificarlo sin
       mirar el log (ver /api/admin/reloj). */
    await guardarEstado(env, 'reloj', { cuando: new Date().toISOString(), hora, minuto: minutoDelReloj })
      .catch(() => {});

    /* LOS TOKENS QUE SE VENCEN: una vez por día, antes de usarlos. */
    try { await cuidarLlaves(env); }
    catch (e) { console.error('No se pudieron cuidar los tokens:', e?.message ?? e); }

    /* INSTAGRAM, A LA HORA (16/12): historias y reels de prueba. Va antes
       que lo que tarda, para que el de las 7 salga a las 7. */
    if (env.META_IG_TOKEN) {
      try { await correrProgramadas(ayudasProgramadas(env)); }
      catch (e) { console.error('Instagram programado:', e?.message ?? e); }
    }


    const minuto = new Date(evento.scheduledTime ?? Date.now()).getUTCMinutes();

    /* RETARGETING: si hay una campaña enviando (Maxi aprobó la lista y
       apagó el simulacro), sale una tanda, uno cada 20 a 30 segundos. */
    try { await RT.enviarTanda(env, ayudasRT(env), { hasta: Date.now() + 9 * 60 * 1000 }); }
    catch (e) { console.error('Retargeting, envío:', e?.message ?? e); }

    try { await hacerPosventa(env); }
    catch (e) { console.error('No se pudo hacer la posventa:', e?.message ?? e); }
    try { await hacerAcercamientos(env); }
    catch (e) { console.error('No se pudieron mandar los acercamientos:', e?.message ?? e); }
    try { await pedirDiaACallados(env); }
    catch (e) { console.error('No se pudo pedir el día:', e?.message ?? e); }
    try { await linkACallados(env); }
    catch (e) { console.error('No salió el link a los callados:', e?.message ?? e); }
    try { await recordarFotosAlOtroDia(env); }
    catch (e) { console.error('No salió el recordatorio de fotos:', e?.message ?? e); }
    try { await recordatoriosDeHoy(env); }
    catch (e) { console.error('No salieron los recordatorios:', e?.message ?? e); }
    try { await recordarVisitas(env); }
    catch (e) { console.error('No se pudieron recordar las visitas:', e?.message ?? e); }
    /* IMPORTANTES SIN RESPUESTA, UNA VEZ POR DÍA: a las 9 de Buenos Aires (12 UTC). */
    if (hora === 12 && minuto < 5) {
      try { await sacarImportantesSinRespuesta(env); }
      catch (e) { console.error('No se revisaron los importantes:', e?.message ?? e); }
    }

    if (hora === 4) {
      const r = await env.DB.prepare(
        `DELETE FROM conversaciones WHERE ultimo < datetime('now','-12 months')`
      ).run();
      console.log(JSON.stringify({
        limpieza: 'conversaciones +12 meses',
        borradas: r.meta?.changes ?? 0,
      }));
    }

    if (!env.META_IG_TOKEN) return;
    try {
      const cursor = (await leerEstado(env, 'instagram_cursor'))?.valor ?? 0;
      const r = await actualizarNumeros(env, { desde: cursor });
      /* Al terminar la vuelta se arranca de nuevo desde el principio:
         los números de las publicaciones viejas también cambian. */
      await guardarEstado(env, 'instagram_cursor', r.siguiente ?? 0);
      console.log(JSON.stringify({
        estadisticas: 'actualizadas', desde: cursor, hasta: r.hechas, de: r.total,
      }));
    } catch (e) {
      console.error('No se pudieron refrescar las estadísticas:', e?.message ?? e);
    }
  },
};

/* ══════════════════════════════════════════════════════════════════
   LO QUE PIDE SESIÓN
   ══════════════════════════════════════════════════════════════════ */

/* Los campos que el panel puede escribir, con su forma. Es una lista
   BLANCA y no una negra: lo que no está acá no entra, así que agregar
   una columna a la base no abre sola una puerta para escribirla. */
const CAMPOS = {
  grupo:       (v) => (GRUPOS.includes(v) ? v : null),
  marca:       (v) => String(v ?? '').trim().slice(0, 60) || null,
  modelo:      (v) => String(v ?? '').trim().slice(0, 90) || null,
  anio:        (v) => entero(v, 1900, 2100),
  km:          (v) => entero(v, 0, 2000000),
  precio:      (v) => entero(v, 0, 100000000),
  moneda:      (v) => (['USD', 'ARS'].includes(v) ? v : 'USD'),
  motor:       (v) => texto(v, 60),
  transmision: (v) => texto(v, 40),
  combustible: (v) => texto(v, 40),
  color:       (v) => texto(v, 40),
  descripcion: (v) => texto(v, 4000),
  estado:      (v) => (['borrador', 'publicado', 'vendido'].includes(v) ? v : 'borrador'),
};

const texto = (v, max) => {
  const s = String(v ?? '').trim();
  return s ? s.slice(0, max) : null;
};

const entero = (v, min, max) => {
  if (v === '' || v === null || v === undefined) return null;
  const n = Math.round(Number(v));
  return Number.isFinite(n) && n >= min && n <= max ? n : null;
};

/* Marca y modelo son lo único obligatorio. El resto puede faltar: un
   auto se carga de a poco y por eso existe el estado `borrador`.
   Publicar sí exige lo mínimo para que la ficha no salga coja. */
function revisar(datos, cuerpo) {
  if (!datos.marca || !datos.modelo) return 'Marca y modelo son obligatorios';
  if (!datos.grupo) return 'Elegí un grupo';
  if (datos.estado === 'publicado' && (datos.precio === null && !cuerpo.sinPrecio))
    return 'Para publicar hace falta el precio, o marcarlo como "a consultar"';
  return null;
}

function limpiar(cuerpo) {
  const salida = {};
  for (const [campo, filtro] of Object.entries(CAMPOS)) salida[campo] = filtro(cuerpo[campo]);
  return salida;
}

/* Las listas cerradas del embudo. Tienen que coincidir con los CHECK de
   esquema/009-embudo.sql: si se agrega una acá y no allá, la base la
   rechaza. Las etapas van EN ORDEN, porque de ese orden salen los
   acumulados del panel. */
const TIPOS_EMBUDO = ['comprador', 'vendedor', 'permuta', 'ruido'];
const ETAPAS = ['consulta', 'charla', 'precio', 'visita', 'vino', 'cerrado'];

async function admin(peticion, env, ruta, metodo, ctx) {
  /* ══════════════════════════════════════════════════════════════
     LA BANDEJA DE MENSAJES
     ══════════════════════════════════════════════════════════════

     NINGUNA DE ESTAS DIRECCIONES LLEVA UN TELÉFONO NI UN USUARIO. Se
     navega por el `id` interno de la conversación, que no dice nada de
     nadie. El dato personal viaja en el cuerpo de la respuesta —sobre
     HTTPS y detrás de la sesión— y nunca en la URL, que termina en el
     log de Cloudflare y en el historial del navegador. */

  /* La lista: lo último arriba, con una línea de adelanto. */
  if (ruta === '/api/admin/chats' && metodo === 'GET') {
    const { results } = await env.DB.prepare(
      `SELECT c.id, c.canal, c.externo_id, c.nombre, c.humano, c.nota, c.ultimo,
              c.tipo, c.etapa, c.perdido,
              (SELECT m.texto FROM mensajes m
                WHERE m.conversacion_id = c.id
                ORDER BY m.creado DESC, m.id DESC LIMIT 1) AS adelanto,
              /* De qué clase fue lo último. La lista marca si lo que
                 quedó sin contestar es un comentario público o un
                 privado: no se atienden igual ni se contestan igual. */
              (SELECT m.clase FROM mensajes m
                WHERE m.conversacion_id = c.id
                ORDER BY m.creado DESC, m.id DESC LIMIT 1) AS clase,
              (SELECT COUNT(*) FROM mensajes m
                WHERE m.conversacion_id = c.id) AS cantidad
         FROM conversaciones c
        ORDER BY c.ultimo DESC
        LIMIT 200`
    ).all();
    /* IMPORTANTES (23/12): los ids de la lista y, aparte, los que ya no entran en los
       200 de arriba, para que el botón los muestre a todos. */
    const importantes = (await leerEstado(env, 'importantes'))?.valor ?? [];
    const estan = new Set((results ?? []).map((c) => c.id));
    const faltan = importantes.filter((id) => !estan.has(id)).slice(-90);
    let importantesViejos = [];
    if (faltan.length) {
      importantesViejos = (await env.DB.prepare(
        `SELECT c.id, c.canal, c.externo_id, c.nombre, c.humano, c.nota, c.ultimo,
                c.tipo, c.etapa, c.perdido, 1 AS cantidad,
                (SELECT m.texto FROM mensajes m WHERE m.conversacion_id = c.id
                  ORDER BY m.creado DESC, m.id DESC LIMIT 1) AS adelanto,
                (SELECT m.clase FROM mensajes m WHERE m.conversacion_id = c.id
                  ORDER BY m.creado DESC, m.id DESC LIMIT 1) AS clase
           FROM conversaciones c WHERE c.id IN (${faltan.map(() => '?').join(',')})
          ORDER BY c.ultimo DESC`
      ).bind(...faltan).all()).results ?? [];
    }
    return json({
      chats: results, importantes, importantesViejos,
      etiquetas: estadoEtiquetas((await leerEstado(env, 'etiquetas_latido'))?.valor),
    });
  }

  /* BUSCAR EN LOS MENSAJES (30/10: los que preguntaron por el 118).
     POST con el texto en el cuerpo, no en la dirección. Devuelve cada
     chat con lo que hace falta para decidir si escribirle: si le dijimos
     que estaba reservado, si habló alguien del equipo, cómo terminó y
     cuándo escribió por última vez. */
  if (ruta === '/api/admin/buscar' && metodo === 'POST') {
    const cuerpo = await peticion.json().catch(() => ({}));
    const q = texto(cuerpo?.q, 80);
    if (!q) return error('Falta qué buscar');
    const { results } = await env.DB.prepare(
      `SELECT c.id, c.canal, c.externo_id, c.nombre, c.humano, c.nota, c.etapa, c.perdido, c.ultimo,
              (SELECT MAX(creado) FROM mensajes WHERE conversacion_id = c.id AND direccion = 'entrante') AS ultimo_suyo,
              (SELECT COUNT(*) FROM mensajes WHERE conversacion_id = c.id AND direccion = 'saliente'
                 AND instr(lower(texto), 'reservad') > 0) AS dijimos_reservado,
              (SELECT COUNT(*) FROM mensajes WHERE conversacion_id = c.id AND direccion = 'saliente'
                 AND autor = 'persona') AS hablo_equipo
         FROM conversaciones c
        WHERE EXISTS (SELECT 1 FROM mensajes m WHERE m.conversacion_id = c.id
                       AND instr(lower(m.texto), lower(?)) > 0)
        ORDER BY c.ultimo DESC LIMIT 300`
    ).bind(q).all();
    for (const c of results ?? []) {
      const { results: ms } = await env.DB.prepare(
        `SELECT creado, direccion, autor, texto FROM mensajes WHERE conversacion_id = ?
          AND texto IS NOT NULL ORDER BY creado DESC, id DESC LIMIT 6`
      ).bind(c.id).all();
      c.ultimos = (ms ?? []).reverse().map((m) =>
        `[${String(m.creado).slice(5, 16)}] ${m.direccion === 'entrante' ? 'Cliente' : m.autor === 'ia' ? 'Bot' : 'Equipo'}: ${m.texto.slice(0, 160)}`);
    }
    return json({ chats: results ?? [] });
  }

  /* Un chat con su historial. */
  const unChat = ruta.match(/^\/api\/admin\/chats\/(\d+)$/);
  if (unChat && metodo === 'GET') {
    const chat = await env.DB
      .prepare('SELECT * FROM conversaciones WHERE id = ?')
      .bind(unChat[1]).first();
    if (!chat) return error('No está', 404);

    const { results } = await env.DB.prepare(
      `SELECT id, direccion, autor, tipo, texto, creado, clase, media_id
         FROM mensajes WHERE conversacion_id = ?
        ORDER BY creado, id`
    ).bind(unChat[1]).all();

    /* DE QUÉ PUBLICACIÓN VIENE CADA COMENTARIO, para verlo en el chat. */
    const medios = [...new Set((results ?? [])
      .filter((m) => m.clase === 'comentario' && m.direccion === 'entrante' && m.media_id)
      .map((m) => m.media_id))].slice(-3);
    const publicaciones = {};
    for (const id of medios) publicaciones[id] = await datosDePublicacion(env, chat.canal, id);

    return json({ chat, mensajes: results, publicaciones });
  }

  /* PASAR UNA CONVERSACIÓN A UNA PERSONA.

     Son los dos casos que nos comprometimos a atender: alguien que pide
     hablar con una persona, y alguien que pide que le borremos los
     datos. Con `humano` en 1 la IA deja de contestar ese chat y la nota
     deja asentado por qué. */
  /* CAMBIAR A MANO EL NOMBRE O LA NOTA DE UN CHAT (Maxi, 24/11: "CF se llama
     Clemente"; "Fabián Rubén no se toma"). Una nota que empieza con "NO VA" lo
     saca de las listas. */
  const datosDe = ruta.match(/^\/api\/admin\/chats\/(\d+)\/datos$/);
  if (datosDe && metodo === 'POST') {
    const c = await peticion.json().catch(() => ({}));
    const id = Number(datosDe[1]);
    if (typeof c?.nombre === 'string' && c.nombre.trim()) {
      await env.DB.prepare('UPDATE conversaciones SET nombre = ? WHERE id = ?').bind(c.nombre.trim().slice(0, 60), id).run();
    }
    if (typeof c?.nota === 'string') {
      await env.DB.prepare('UPDATE conversaciones SET nota = ? WHERE id = ?').bind(c.nota.trim().slice(0, 500) || null, id).run();
    }
    return json({ ok: true });
  }

  const aHumano = ruta.match(/^\/api\/admin\/chats\/(\d+)\/humano$/);
  if (aHumano && metodo === 'POST') {
    const cuerpo = await peticion.json().catch(() => ({}));
    const prendido = cuerpo?.humano === false ? 0 : 1;
    const nota = texto(cuerpo?.nota, 200);

    const r = await env.DB.prepare(
      'UPDATE conversaciones SET humano = ?, nota = ? WHERE id = ?'
    ).bind(prendido, nota, aHumano[1]).run();

    if (!r.meta.changes) return error('No está', 404);
    if (!prendido) {
      const devueltos = (await leerEstado(env, 'devueltos_al_bot'))?.valor ?? {};
      devueltos[aHumano[1]] = aSqlite(new Date().toISOString());
      await guardarEstado(env, 'devueltos_al_bot', Object.fromEntries(Object.entries(devueltos).slice(-500)));
    }
    return json({ ok: true, humano: prendido });
  }

  /* QUE CLAUDE ESCRIBA UN BORRADOR.

     DEVUELVE EL TEXTO, NO LO MANDA. Queda escrito en el cuadro de
     respuesta y lo manda una persona si le gusta. Una respuesta
     equivocada a un cliente no se puede deshacer, así que hasta que no
     se vea cómo contesta con gente de verdad, la última palabra es de
     una persona. Para que conteste solo está el modo automático, por
     canal, más abajo.

     Con el texto viene la ficha de auto que mandaría y si cree que lo
     tiene que seguir una persona: el panel lo muestra y decide el que
     atiende. */
  const sugerirA = ruta.match(/^\/api\/admin\/chats\/(\d+)\/sugerir$/);
  if (sugerirA && metodo === 'POST') {
    try {
      const r = await pensarRespuesta(env, sugerirA[1]);
      const ficha = r.autoId ? await fichaDe(env, r.autoId) : null;
      return json({
        texto: r.texto,
        conPosteo: r.conPosteo,
        derivar: r.derivar,
        ficha: ficha && { auto_id: r.autoId, ...ficha },
        ubicacion: r.ubicacion,
      });
    } catch (e) {
      return error(e?.message || 'No se pudo escribir la respuesta', 502);
    }
  }

  /* PROBAR UNA CHARLA INVENTADA (Maxi, 5/11: "acá en el chat nuestro"): lo
     que contestaría el bot, con sus reglas y su modelo. No lee ni guarda
     charlas, no le escribe a nadie y no agenda nada. */
  if (ruta === '/api/admin/simular' && metodo === 'POST') {
    const c = await peticion.json().catch(() => ({}));
    const charla = (Array.isArray(c?.charla) ? c.charla : []).slice(-40);
    if (!charla.length) return error('Falta la charla');
    const creado = aSqlite(new Date().toISOString());
    const mensajes = charla.map((m) => ({
      direccion: m?.de === 'bot' ? 'saliente' : 'entrante', autor: m?.de === 'bot' ? 'ia' : null,
      tipo: 'texto', texto: texto(m?.texto, 2000), clase: 'mensaje', media_id: null, externo_id: null, creado,
    })).filter((m) => m.texto);
    /* Para probar un comentario: el último del cliente, abajo de `posteo`. */
    if (c?.comentario === true && mensajes.length) {
      mensajes[mensajes.length - 1].clase = 'comentario';
      mensajes[mensajes.length - 1].media_id = texto(c?.media, 40) || null;
    }
    const canal = c?.canal === 'instagram' ? 'instagram' : 'whatsapp';
    try {
      const r = await pensarRespuesta(env, 0, { automatico: true, simulacion: {
        canal, externo_id: null, nombre: texto(c?.nombre, 60) || null, mensajes,
        posteo: texto(c?.posteo, 2000) || null,
        /* Para probar a quien entra por un anuncio: su título y su texto. */
        anuncio: c?.anuncio ? JSON.stringify({ titulo: texto(c.anuncio.titulo, 300),
          texto: texto(c.anuncio.texto, 1500) }) : null } });
      const ficha = r.autoId ? await fichaDe(env, r.autoId) : null;
      const yaEsta = ficha && mensajes.some((m) => m.direccion === 'saliente' && m.texto.includes(ficha.enlace));
      /* Igual que `atenderComentario`: un solo mensaje y sin link. */
      const fijos = [...(r.esComentario ? [] : conPresentacion(yaEsta ? null : ficha?.enlace, canal, r.idioma)), r.ubicacion ? UBICACION : null].filter(Boolean);
      const textos = armarTextos(r.partes, fijos);
      return json({ mensajes: !r.responder ? [] : r.esComentario ? [textos.join('\n\n')] : textos, contesta: r.responder,
        agradeceEnComentario: Boolean(r.esComentario && r.megusta && !r.responder && !r.derivar),
        deQueAuto: r.deQueAuto ?? null, pasaAPersona: r.derivar ?? null, consultaAMaxi: r.consulta, noSupo: r.noSupo, visita: r.visita, paraTasar: r.resumenParaTasar, listoParaCotizar: r.listoParaCotizar });
    } catch (e) {
      return error(e?.message || 'No se pudo simular', 502);
    }
  }

  /* ── PROBAR LA DECISIÓN SIN MANDAR NADA ──────────────────────────

     El bot ya contesta solo, y lo único que no se puede revisar después
     de que mandó es lo que mandó. Esto corre la misma decisión sobre las
     conversaciones que YA están guardadas y devuelve qué haría con cada
     una: a quién le escribiría, a quién no y con qué texto.

     Es la única forma honesta de mirarlo: son comentarios y mensajes
     reales de gente real, no ejemplos inventados por mí que el bot va a
     acertar porque los escribí pensando en él.

     NO MANDA. Ni marca nada. Se puede correr las veces que haga falta.
     Cuesta una llamada a Claude por conversación, así que de a diez. */
  if (ruta === '/api/admin/chats/probar' && metodo === 'POST') {
    const pedido = await peticion.json().catch(() => ({}));
    const cuantas = Math.min(Number(pedido?.cuantas) || 10, 25);

    const { results: chats } = await env.DB.prepare(
      `SELECT c.id, c.nombre, m.clase, m.texto
         FROM conversaciones c
         JOIN mensajes m ON m.id = (
              SELECT id FROM mensajes
               WHERE conversacion_id = c.id AND texto IS NOT NULL
               ORDER BY creado DESC, id DESC LIMIT 1)
        WHERE c.humano = 0 AND m.direccion = 'entrante'
        ORDER BY c.ultimo DESC
        LIMIT ?`
    ).bind(cuantas).all();

    const salida = [];
    for (const c of chats ?? []) {
      try {
        const d = await pensarRespuesta(env, c.id);
        salida.push({
          chat: c.id, nombre: c.nombre, clase: c.clase,
          le_dijo: c.texto, responder: d.responder,
          derivar: d.derivar, texto: d.texto,
        });
      } catch (e) {
        salida.push({
          chat: c.id, nombre: c.nombre, clase: c.clase,
          le_dijo: c.texto, falla: e?.message ?? String(e),
        });
      }
    }

    return json({ probadas: salida.length, decisiones: salida });
  }

  /* CONTESTAR DESDE EL PANEL.

     EL ERROR DE META VUELVE TAL CUAL. Si se venció la ventana de 24
     horas, si falta un permiso o si el token murió, la API lo dice con
     todas las letras y eso es lo que tiene que leer el que está
     atendiendo. Un "no se pudo enviar" lo deja adivinando.

     SE GUARDA DESPUÉS DE QUE META CONFIRMA, no antes: si se guardara
     primero, un envío fallido quedaría en la conversación como si la
     persona lo hubiera recibido, y en una semana nadie se acuerda. */
  const responderA = ruta.match(/^\/api\/admin\/chats\/(\d+)\/responder$/);
  if (responderA && metodo === 'POST') {
    const cuerpo = await peticion.json().catch(() => ({}));
    const mensaje = texto(cuerpo?.texto, 3000);
    if (!mensaje) return error('Falta el texto');
    const autoId = entero(cuerpo?.auto_id, 1, 1e9);
    const ubicacion = cuerpo?.ubicacion === true;
    /* Cada párrafo del cuadro —separado por una línea en blanco— sale
       como un mensaje aparte. */
    const partes = mensaje.split(/\n\s*\n/).map((t) => t.trim()).filter(Boolean);

    const chat = await env.DB
      .prepare('SELECT id, canal, externo_id FROM conversaciones WHERE id = ?')
      .bind(responderA[1]).first();
    if (!chat) return error('No está', 404);

    /* `autor: persona` porque esto lo mandó alguien del equipo desde el
       panel, aunque el borrador lo haya escrito la IA: lo leyó y decidió
       mandarlo una persona. Lo que sale solo queda como 'ia'. */
    /* SI SÓLO COMENTÓ, NO HAY PRIVADO ABIERTO: Instagram y Facebook
       rechazan un mensaje común ("outside of allowed window"). La única
       puerta es la respuesta privada a su comentario, que es UN mensaje
       y se usa una vez, así que las partes van juntas.

       VALE PARA LOS DOS CANALES. Desde el panel se contesta igual un
       comentario de Instagram que uno de Facebook: quien está
       atendiendo no tiene por qué saber que abajo son dos APIs. */
    if (chat.canal === 'instagram' || chat.canal === 'messenger') {
      const privado = await env.DB.prepare(
        `SELECT 1 FROM mensajes WHERE conversacion_id = ? AND direccion = 'entrante'
            AND clase = 'mensaje' AND creado > datetime('now','-24 hours') LIMIT 1`
      ).bind(chat.id).first();
      const comentario = privado ? null : await env.DB.prepare(
        `SELECT externo_id, media_id FROM mensajes WHERE conversacion_id = ? AND direccion = 'entrante'
            AND clase = 'comentario' ORDER BY creado DESC, id DESC LIMIT 1`
      ).bind(chat.id).first();
      if (comentario?.externo_id) {
        try {
          const todo = partes.join('\n\n');
          const id = await mandarUno(env, chat, todo, { comentarioId: comentario.externo_id });
          await guardarSaliente(env, chat.id, todo, cuerpo?.comoBot === true ? 'ia' : 'persona', id, { mediaId: comentario.media_id });
          /* `avisoEnComentario`: un mensaje pedido por Maxi que deja el chat
             en manos del bot y además avisa abajo que le escribimos. */
          if (cuerpo?.comoBot !== true || cuerpo?.avisoEnComentario === true) {
            try { await avisarEnElComentario(env, chat.canal, comentario.externo_id); } catch { /* secundario */ }
          }
          return json({ ok: true, partes: 1, comoComentario: true });
        } catch (e) {
          return error(e?.message || 'Meta no aceptó la respuesta al comentario', 502);
        }
      }
    }

    try {
      if (cuerpo?.comoBot !== true) chat.etiquetaHumana = true;
      return json({ ok: true, ...(await mandarRespuesta(env, chat, {
        /* `comoBot`: un mensaje pedido por Maxi que no le saca el chat al bot. */
        partes, autoId, ubicacion, autor: cuerpo?.comoBot === true ? 'ia' : 'persona',
      })) });
    } catch (e) {
      return error(e?.message || 'Meta no aceptó el mensaje', 502);
    }
  }

  /* LO QUE MAXI LE DICE A LA IA, POR EL PANEL. Lo mismo que si se lo
     escribiera por WhatsApp (contestar una consulta, "Richi compró", una
     regla), pero sin WhatsApp: lo carga el asistente que lo acompaña. La
     respuesta queda en los avisos. Se guarda en su chat, como sus
     mensajes, para que la IA lo lea igual. */
  if (ruta === '/api/admin/jefe' && metodo === 'POST') {
    const cuerpo = await peticion.json().catch(() => ({}));
    const dicho = texto(cuerpo?.texto, 2000);
    if (!dicho) return error('Falta el texto');
    const jefe = await chatDelJefe(env);
    if (!jefe) return error('Falta SUPERVISOR_WHATSAPP');
    const r = await env.DB.prepare(
      `INSERT INTO mensajes (conversacion_id, direccion, tipo, texto, clase)
       VALUES (?, 'entrante', 'texto', ?, 'mensaje')`
    ).bind(jefe.id, dicho).run();
    /* SE ESPERA ACÁ Y NO EN waitUntil (31/10): con la agenda, las
       consultas y lo aprendido, Claude tarda más de los 30 segundos que
       da waitUntil, y el pedido se cortaba sin rastro. Un pedido HTTP
       puede esperar; si falla, devuelve el motivo. */
    try {
      await atenderAlJefe(env, jefe.id, r.meta.last_row_id, { porPanel: true });
      return json({ ok: true });
    } catch (e) {
      return error(`No se pudo atender: ${String(e?.message ?? e).slice(0, 500)}`, 500);
    }
  }

  /* EL RESUMEN DE LAS 23, PARA VERLO SIN MANDARLO A NADIE. */
  if (ruta === '/api/admin/resumen-noche' && metodo === 'POST') {
    return json({ texto: await textoVisitasDeLaNoche(env, (await leerEstado(env, 'agenda'))?.valor ?? []) });
  }

  /* LOS ESPERADOS POR OTRO CANAL (20/11). GET la lista; POST {agregar:{...}}
     o {sacar: origen}. */
  if (ruta === '/api/admin/esperados') {
    const actual = (await leerEstado(env, 'esperados'))?.valor ?? [];
    if (metodo === 'GET') return json({ esperados: actual });
    if (metodo === 'POST') {
      const cuerpo = await peticion.json().catch(() => ({}));
      let nueva = actual.filter((x) => x.origen !== Number(cuerpo.sacar ?? cuerpo.agregar?.origen));
      const a = cuerpo.agregar;
      if (a && Number.isInteger(Number(a.origen))) {
        nueva.push({
          origen: Number(a.origen),
          nombres: (a.nombres ?? []).map((x) => texto(x, 40)).filter(Boolean),
          palabras: (a.palabras ?? []).map((x) => texto(x, 40)).filter(Boolean),
          nota: texto(a.nota, 300),
          hasta: /^\d{4}-\d{2}-\d{2}$/.test(a.hasta ?? '') ? a.hasta : null,
          chat: a.chat ? Number(a.chat) : null,
        });
      }
      await guardarEstado(env, 'esperados', nueva);
      return json({ esperados: nueva });
    }
  }

  /* LAS ETIQUETAS SOLAS (3/12): lo que falta etiquetar en el WhatsApp de Maxi, y
     lo que la pestaña de WhatsApp ya puso. */
  if (ruta === '/api/admin/etiquetas/pendientes' && metodo === 'GET') {
    return json({ items: await etiquetasPendientes(env) });
  }
  if (ruta === '/api/admin/etiquetas/puestas' && metodo === 'POST') {
    const cuerpo = await peticion.json().catch(() => ({}));
    /* Las listas también se anotan como puestas: si no, se reenvían cada dos minutos. */
    const validas = new Set([ETIQUETA_IMPORTANTE, ETIQUETA_VISITA, ETIQUETA_CONSIGNACION,
      ...Object.values(LISTAS_DEL_AUTO).flat()]);
    const nuevas = (cuerpo.hechas ?? [])
      .filter((h) => Number.isInteger(Number(h?.id)) && validas.has(h?.etiqueta))
      .map((h) => `${Number(h.id)}|${h.accion === 'sacar' ? '-' : ''}${h.etiqueta}`);
    if (nuevas.length) {
      const antes = (await leerEstado(env, 'etiquetas_puestas'))?.valor ?? [];
      await guardarEstado(env, 'etiquetas_puestas', [...new Set([...antes, ...nuevas])].slice(-3000));
    }
    await guardarEstado(env, 'etiquetas_latido', { cuando: new Date().toISOString(), fallas: (cuerpo.fallas ?? []).slice(0, 20) });
    return json({ ok: true, guardadas: nuevas.length });
  }

  /* LOS IMPORTANTES DE MAXI (18/11): la lista fija de chats que van en IMPORTANTE.
     GET la devuelve; POST {agregar: [ids], sacar: [ids]} la cambia. */
  if (ruta === '/api/admin/importantes') {
    const actual = (await leerEstado(env, 'importantes'))?.valor ?? [];
    if (metodo === 'GET') return json({ chats: actual });
    if (metodo === 'POST') {
      const cuerpo = await peticion.json().catch(() => ({}));
      const sacar = new Set((cuerpo.sacar ?? []).map(Number));
      if (sacar.size) {
        const sacados = (await leerEstado(env, 'importantes_sacados'))?.valor ?? [];
        await guardarEstado(env, 'importantes_sacados', [...new Set([...sacados, ...sacar])].slice(-2000));
      }
      const nueva = [...new Set([...actual, ...(cuerpo.agregar ?? []).map(Number)])]
        .filter((id) => Number.isInteger(id) && id > 0 && !sacar.has(id));
      await guardarImportantes(manosImportantes(env), nueva);
      return json({ chats: nueva });
    }
  }

  /* LA LISTA DEL DÍA, PARA VERLA SIN MANDARLA A NADIE. */
  if (ruta === '/api/admin/lista-del-dia' && metodo === 'POST') {
    try { return json({ texto: await armarListaDelDia(env) }); }
    catch (e) { return error(`No se pudo armar: ${String(e?.message ?? e).slice(0, 300)}`, 500); }
  }

  /* EL RESUMEN, ARMADO EN EL MOMENTO y devuelto en la respuesta (30/10:
     por la cola no terminaba nunca). Un pedido HTTP puede esperar lo que
     tarde Claude mientras quien lo pidió siga conectado. Queda además en
     los avisos. Si falla, devuelve el motivo. */
  if (ruta === '/api/admin/resumen' && metodo === 'POST') {
    try {
      const texto = await buenDia(env, { aPedido: true, porPanel: true, devolver: true });
      return json({ ok: true, texto });
    } catch (e) {
      return error(`No se pudo armar el resumen: ${String(e?.message ?? e).slice(0, 500)}`, 500);
    }
  }

  /* CUÁNDO CORRIÓ EL RELOJ POR ÚLTIMA VEZ (ver `scheduled`). */
  if (ruta === '/api/admin/reloj' && metodo === 'GET') {
    return json((await leerEstado(env, 'reloj'))?.valor ?? {});
  }

  /* EL TABLERO DE LA AGENDA (Maxi, 31/10): las visitas, lo que hay que
     hacer, las consultas que esperan y los avisos, por separado, para
     que el panel los muestre cada uno en su lugar. */
  /* ANOTAR A MANO QUIÉN BUSCA QUÉ (chat + qué busca). */
  if (ruta === '/api/admin/buscados' && metodo === 'POST') {
    const c = await peticion.json().catch(() => ({}));
    const chat = entero(c?.chat, 1, 1e9);
    if (chat && c?.sacar === true) {
      const ya = (await leerEstado(env, 'buscados'))?.valor ?? [];
      await guardarEstado(env, 'buscados', ya.filter((b) => b.chat !== chat));
      return json({ ok: true });
    }
    const busca = texto(c?.busca, 160);
    if (!chat || !busca) return error('Faltan datos');
    await anotarBuscado(env, chat, busca);
    return json({ ok: true });
  }

  /* UNA TAREA DE "PARA HACER" QUE YA SE HIZO: deja de figurar. */
  const hecho = ruta.match(/^\/api\/admin\/avisos\/(\d+)\/hecho$/);
  if (hecho && metodo === 'POST') {
    const avisos = (await leerEstado(env, 'avisos'))?.valor ?? [];
    const a = avisos.find((x) => x.n === Number(hecho[1]));
    if (!a) return error('No está', 404);
    a.hecho = true;
    await guardarEstado(env, 'avisos', avisos);
    return json({ ok: true });
  }

  /* PROGRAMAR UNA RESPUESTA A UN CLIENTE (ver `programadosDeHoy`). */
  if (ruta === '/api/admin/programar' && metodo === 'POST') {
    const c = await peticion.json().catch(() => ({}));
    const chat = entero(c?.chat, 1, 1e9);
    const partes = (Array.isArray(c?.partes) ? c.partes : []).map((t) => texto(t, 1000)).filter(Boolean);
    if (!chat || !partes.length || !/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/.test(c?.cuando ?? '')) return error('Faltan datos');
    const ya = (await leerEstado(env, 'programados'))?.valor ?? [];
    await guardarEstado(env, 'programados', [...ya, { chat, cuando: c.cuando, partes, creado: new Date().toISOString() }].slice(-100));
    return json({ ok: true });
  }

  /* SACAR UNA VISITA DEL CALENDARIO: ya vino, o canceló (Maxi, 4/11). Desde el 9/12
     son tres botones aparte, Vino, Canceló y No vino, y queda anotado qué pasó
     con cada visita ("visitas_resultado"). */
  if (ruta === '/api/admin/agenda/sacar' && metodo === 'POST') {
    const c = await peticion.json().catch(() => ({}));
    const chat = entero(c?.chat, 1, 1e9);
    if (!chat) return error('Faltan datos');
    const ya = (await leerEstado(env, 'agenda'))?.valor ?? [];
    await guardarEstado(env, 'agenda', ya.filter((v) => v.chat !== chat));
    if (['vino', 'cancelo', 'no_vino'].includes(c?.resultado)) {
      const v = ya.find((x) => x.chat === chat);
      const hechos = (await leerEstado(env, 'visitas_resultado'))?.valor ?? [];
      await guardarEstado(env, 'visitas_resultado', [...hechos, {
        chat, resultado: c.resultado, visita: v?.visita ?? null, quien: v?.quien ?? v?.nombre ?? null,
        auto: v?.auto ?? null, marcado: new Date().toISOString(),
      }].slice(-500));
    }
    /* EL QUE NO VINO NO SE PIERDE (Maxi, 9/12: "le puse no vino y me avisó que viene
       mañana a la tarde"). Sale del calendario, pero queda a mano unos días en
       "No vinieron" para pasarlo a otro día con un clic. */
    if (c?.resultado === 'no_vino') {
      const v = ya.find((x) => x.chat === chat);
      const nv = ((await leerEstado(env, 'visitas_no_vino'))?.valor ?? [])
        .filter((x) => x.chat !== chat && Date.now() - Date.parse(x.marcado) < 7 * 24 * HORAS);
      if (v) await guardarEstado(env, 'visitas_no_vino', [...nv, { ...v, marcado: new Date().toISOString() }].slice(-50));
    }
    /* LA VISITA SACADA A MANO NO VUELVE EN EL RESUMEN (24/11, Claudio: se canceló y
       el resumen lo seguía poniendo "para confirmar"). Se recuerda unos días. */
    const canc = (await leerEstado(env, 'visitas_canceladas'))?.valor ?? {};
    canc[chat] = new Date().toISOString();
    await guardarEstado(env, 'visitas_canceladas', Object.fromEntries(Object.entries(canc).slice(-300)));
    return json({ ok: true });
  }

  /* PASAR UNA VISITA A OTRO DÍA (Maxi, 9/12): una de la agenda o una que "No vino".
     Conserva lo que viene a ver, lo que trae y las claves. Sin hora queda "a confirmar". */
  if (ruta === '/api/admin/agenda/mover' && metodo === 'POST') {
    const c = await peticion.json().catch(() => ({}));
    const chat = entero(c?.chat, 1, 1e9);
    if (!chat || !/^\d{4}-\d{2}-\d{2}( \d{2}:\d{2})?$/.test(c?.visita ?? '')) return error('Faltan datos');
    const ag = (await leerEstado(env, 'agenda'))?.valor ?? [];
    const nv = (await leerEstado(env, 'visitas_no_vino'))?.valor ?? [];
    const v = ag.find((x) => x.chat === chat) ?? nv.find((x) => x.chat === chat);
    const fila = await env.DB.prepare('SELECT id, canal, externo_id, nombre FROM conversaciones WHERE id = ?').bind(chat).first();
    if (!v || !fila) return error('No encontré esa visita', 404);
    await agendarVisita(env, fila, { visita: c.visita, auto: v.auto ?? null, condiciones: v.condiciones ?? null, motivo: v.motivo ?? null,
      aConfirmar: c.visita.length <= 10, avisar: false, claves: v.claves ?? [] });
    await guardarEstado(env, 'visitas_no_vino', nv.filter((x) => x.chat !== chat));
    const canc = (await leerEstado(env, 'visitas_canceladas'))?.valor ?? {};
    if (canc[chat]) await guardarEstado(env, 'visitas_canceladas', Object.fromEntries(Object.entries(canc).filter(([k]) => Number(k) !== chat)));
    return json({ ok: true });
  }

  /* AGENDAR A MANO una visita (o una "a confirmar") por teléfono, sin
     pasar por la IA. */
  if (ruta === '/api/admin/agenda' && metodo === 'POST') {
    const c = await peticion.json().catch(() => ({}));
    const digitos = soloDigitos(c?.telefono).slice(-10);
    /* Por teléfono, o por el número de chat (Instagram y Messenger no tienen teléfono). */
    if ((!c?.chat && digitos.length < 8) || !/^\d{4}-\d{2}-\d{2}( \d{2}:\d{2})?$/.test(c?.visita ?? '')) return error('Faltan datos');
    const { results: cs } = c?.chat
      ? await env.DB.prepare(`SELECT id, canal, externo_id, nombre FROM conversaciones WHERE id = ?`).bind(Number(c.chat)).all()
      : { results: await chatsPorTelefono(env, digitos, 'id, canal, externo_id, nombre') };
    if (cs?.length !== 1) return error(cs?.length ? 'Hay varios con ese número' : 'No encontré ese número', 404);
    await agendarVisita(env, cs[0], { visita: c.visita, auto: texto(c?.auto, 120), condiciones: texto(c?.condiciones, 300),
      nombre: texto(c?.nombre, 60) || null, aConfirmar: c?.aConfirmar === true, avisar: false, claves: clavesDeVisita(c?.claves) });
    return json({ ok: true });
  }

  /* RECORDATORIOS DUPLICADOS: queda el primero de cada momento y persona. */
  if (ruta === '/api/admin/recordatorios/limpiar' && metodo === 'POST') {
    const ya = (await leerEstado(env, 'recordatorios'))?.valor ?? [];
    const vistos = new Set();
    const quedan = ya.filter((r) => {
      const k = `${r.cuando}|${(soloDigitos(r.texto).match(/\d{10,13}/) ?? [r.texto.slice(0, 30)])[0]}`;
      if (vistos.has(k)) return false;
      vistos.add(k);
      return true;
    });
    await guardarEstado(env, 'recordatorios', quedan);
    return json({ ok: true, sacados: ya.length - quedan.length });
  }

  /* SACAR LAS RESPUESTAS PROGRAMADAS de unos chats (porque ya se
     mandaron a mano, o se cancelan). Sin `chats`, se sacan todas. */
  if (ruta === '/api/admin/programados/sacar' && metodo === 'POST') {
    const c = await peticion.json().catch(() => ({}));
    const chats = Array.isArray(c?.chats) ? c.chats.map(Number) : null;
    const ya = (await leerEstado(env, 'programados'))?.valor ?? [];
    const quedan = chats ? ya.filter((p) => !chats.includes(p.chat)) : [];
    await guardarEstado(env, 'programados', quedan);
    return json({ ok: true, sacados: ya.length - quedan.length });
  }

  /* LO QUE NO SUPO: con `respuesta`, Claudio la aprende; sin ella, sólo sale. */
  const noSupo = ruta.match(/^\/api\/admin\/no-supo\/(\d+)$/);
  if (noSupo && metodo === 'POST') {
    const cuerpo = await peticion.json().catch(() => ({}));
    const lista = (await leerEstado(env, 'no_supo'))?.valor ?? [];
    const x = lista.find((y) => y.n === Number(noSupo[1]));
    if (!x) return error('Esa pregunta ya no está en la lista', 404);
    const respuesta = texto(cuerpo?.respuesta, 300);
    if (respuesta) {
      const sabe = (await leerEstado(env, 'aprendizajes'))?.valor ?? [];
      /* Son 60 como mucho: una más borraría la más vieja sin avisar. */
      if (sabe.length >= 60) return error('Claudio ya tiene 60 cosas aprendidas. Hay que sacar alguna antes de sumar otra.', 409);
      await guardarEstado(env, 'aprendizajes',
        [...sabe, { texto: `Si preguntan "${x.pregunta}": ${respuesta}`, cuando: new Date().toISOString() }].slice(-60));
    }
    await guardarEstado(env, 'no_supo', lista.filter((y) => y.n !== x.n));
    return json({ ok: true, aprendida: Boolean(respuesta) });
  }

  /* UNA CONSULTA QUE YA SE RESOLVIÓ POR OTRO LADO: sale de la lista. */
  const resuelta = ruta.match(/^\/api\/admin\/consultas\/(\d+)\/resuelta$/);
  if (resuelta && metodo === 'POST') {
    const consultas = (await leerEstado(env, 'consultas'))?.valor ?? [];
    await guardarEstado(env, 'consultas', consultas.filter((c) => c.n !== Number(resuelta[1])));
    return json({ ok: true });
  }

  if (ruta === '/api/admin/tablero' && metodo === 'GET') {
    /* "PARA RESPONDER" AL DÍA (Maxi, 2/11): un chat que pasó al equipo
       queda contestado cuando el último mensaje es nuestro. Se busca por
       el teléfono o el usuario que trae el aviso.
       "PARA HACER" TAMBIÉN (4/11): si ya le escribimos después del aviso,
       la tarea quedó vieja y no se cuenta. */
    const conRespuesta = async (a) => {
      /* "PARA TASAR" AL DÍA (Maxi, 10/11: "hay muchos que ya se les pasó la
         diferencia y siguen ahí"). Si alguien del equipo le escribió una
         diferencia o un número en dólares después del aviso, ya está. */
      if (!a.hecho && /^(Para tasar|Para cotizar|\*TASACIÓN)/.test(a.texto)) {
        const dig = soloDigitos((a.texto.match(/\+54 9 [\d -]{8,14}\d/) ?? [''])[0]).slice(-10);
        const usu = (a.texto.match(/@([\w.]{3,})/) ?? [])[1];
        const ct = dig.length >= 8
          ? (await chatsPorTelefono(env, dig, 'id', 'LIMIT 1'))[0] ?? null
          : usu ? await env.DB.prepare('SELECT id FROM conversaciones WHERE nombre = ? LIMIT 1').bind(usu).first() : null;
        if (!ct) return a;
        const { results: delEquipo } = await env.DB.prepare(
          `SELECT texto FROM mensajes WHERE conversacion_id = ? AND direccion = 'saliente' AND autor = 'persona'
             AND creado > ? AND texto IS NOT NULL`).bind(ct.id, aSqlite(a.cuando)).all();
        const pasada = (delEquipo ?? []).some((m) =>
          /diferencia|usd|u\$s|d[oó]lares|\b\d{1,3}[.,]?\d{3}\b|\b\d{2,3} ?mil\b/i.test(m.texto));
        return pasada ? { ...a, hecho: true } : a;
      }
      const esTarea = !a.hecho && (a.tipo === 'hacer' || a.texto.startsWith('*PARA HACER'));
      if (!esTarea && !/^(Te paso un chat|Contestó la confirmación|Te escribió un cliente)/.test(a.texto)) return a;
      const digitos = soloDigitos((a.texto.match(/\+54 9 [\d -]{8,14}\d/) ?? [''])[0]).slice(-10);
      const usuario = (a.texto.match(/@([\w.]{3,})/) ?? [])[1];
      const c = digitos.length >= 8
        ? (await chatsPorTelefono(env, digitos, 'id', 'LIMIT 1'))[0] ?? null
        : usuario ? await env.DB.prepare('SELECT id FROM conversaciones WHERE nombre = ? LIMIT 1').bind(usuario).first() : null;
      if (!c) return a;
      if (esTarea) {
        const yaLeEscribimos = await env.DB.prepare(
          `SELECT 1 FROM mensajes WHERE conversacion_id = ? AND direccion = 'saliente' AND creado > ? LIMIT 1`
        ).bind(c.id, aSqlite(a.cuando)).first();
        return yaLeEscribimos ? { ...a, hecho: true } : a;
      }
      /* CONTESTADO TAMBIÉN SI CERRÓ ÉL (Maxi, 10/11: "a los que ya se les
         respondió, eliminalos vos, que no tenga que ponerle ya está").
         Si le escribimos después del aviso y lo que mandó después de
         nuestro último mensaje es sólo un cierre —gracias, ok, dale, un
         sticker, un emoji—, la charla terminó y no espera nada. */
      const { results: ultimos } = await env.DB.prepare(
        `SELECT direccion, tipo, texto, creado FROM mensajes WHERE conversacion_id = ?
          ORDER BY creado DESC, id DESC LIMIT 8`).bind(c.id).all();
      const ms = ultimos ?? [];
      if (ms[0]?.direccion === 'saliente') return { ...a, contestado: true };
      const iNuestro = ms.findIndex((m) => m.direccion === 'saliente');
      const despues = iNuestro < 0 ? [] : ms.slice(0, iNuestro);
      /* Las dos fechas en UTC y con el mismo formato: se comparan como texto. */
      const leRespondimos = iNuestro >= 0 && String(ms[iNuestro].creado) > aSqlite(a.cuando);
      /* Un cierre: sticker, sólo emojis, o pocas palabras todas de despedida. */
      const CIERRE = new Set(['ok', 'oka', 'okey', 'okis', 'dale', 'gracias', 'mil', 'muchas', 'perfecto', 'genial',
        'buenisimo', 'joya', 'listo', 'bueno', 'de', 'nada', 'igualmente', 'un', 'abrazo', 'saludos', 'abz', 'si',
        'genio', 'crack', 'capo', 'amigo', 'che', 'maxi', 'franco', 'bien', 'todo', 'tranqui', 'ah', 'buenas', 'noches']);
      const cierra = (m) => {
        if (m.tipo === 'otro' || m.tipo === 'sticker') return true;
        const palabras = String(m.texto ?? '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
          .replace(/[^a-z\s]/g, ' ').split(/\s+/).filter(Boolean);
        return palabras.length <= 6 && palabras.every((w) => CIERRE.has(w));
      };
      return { ...a, contestado: leRespondimos && despues.length > 0 && despues.every(cierra) };
    };
    const deChat = async (id) => id ? env.DB.prepare(
      'SELECT id, canal, externo_id, nombre FROM conversaciones WHERE id = ?').bind(id).first() : null;
    const conQuien = async (x) => {
      const c = await deChat(x.chat);
      const nombre = c?.nombre?.trim() || null;
      return { ...x, quien: nombre || (c ? quienEs(c) : (x.quien ?? '')), canal: c?.canal ?? null,
        tel: c?.canal === 'whatsapp' ? c.externo_id : null };
    };
    /* LO QUE YA PASÓ SALE SOLO DEL CALENDARIO (Maxi, 4/11). */
    const hoy = diaDeBsAs();
    const guardada = (await leerEstado(env, 'agenda'))?.valor ?? [];
    const agenda = guardada.filter((v) => v.visita.slice(0, 10) >= hoy);
    if (agenda.length !== guardada.length) await guardarEstado(env, 'agenda', agenda);
    const consultas = (await leerEstado(env, 'consultas'))?.valor ?? [];
    return json({
      hoy: diaDeBsAs(),
      agenda: await Promise.all(agenda.map(conQuien)),
      noVinieron: await Promise.all(((await leerEstado(env, 'visitas_no_vino'))?.valor ?? [])
        .filter((x) => Date.now() - Date.parse(x.marcado) < 7 * 24 * HORAS).map(conQuien)),
      consultas: await Promise.all(consultas.map(conQuien)),
      noSupo: ((await leerEstado(env, 'no_supo'))?.valor ?? [])
        .map((x) => ({ n: x.n, pregunta: x.pregunta, cuando: x.cuando, clientes: (x.chats ?? []).length })),
      buscados: await Promise.all(((await leerEstado(env, 'buscados'))?.valor ?? []).map(conQuien)),
      recordatorios: [
        ...((await leerEstado(env, 'recordatorios'))?.valor ?? []),
        ...await Promise.all(((await leerEstado(env, 'programados'))?.valor ?? []).map(async (p) => {
          const c = await deChat(p.chat);
          return { cuando: p.cuando, texto: `Respuesta programada a ${c?.nombre || (c ? quienEs(c) : 'un cliente')}:\n${p.partes.join('\n')}` };
        })),
      ],
      avisos: await Promise.all(((await leerEstado(env, 'avisos'))?.valor ?? []).slice(-150).map(conRespuesta)),
    });
  }

  /* LOS AVISOS PARA MAXI, los más nuevos que `desde`. Ver `anotarAviso`. */
  if (ruta === '/api/admin/avisos' && metodo === 'GET') {
    const desde = Number(new URL(peticion.url).searchParams.get('desde') ?? 0) || 0;
    const avisos = (await leerEstado(env, 'avisos'))?.valor ?? [];
    return json({ avisos: avisos.filter((a) => a.n > desde) });
  }

  /* CÓMO CONTESTA EL BOT: borrador o automático, por canal, y en qué
     horario. Ver `configDelBot`. */
  if (ruta === '/api/admin/bot' && metodo === 'GET') {
    return json(await configDelBot(env));
  }
  /* LO QUE LE ENSEÑÓ MAXI AL BOT EN LAS CHARLAS, para revisarlo en el panel. */
  /* DE QUÉ AUTO ES UNA PUBLICACIÓN, cargado a mano por Maxi: gana sobre lo que
     se reconoce solo. `auto` null la marca como que no es de ningún auto. */
  /* EL ID PUEDE VENIR CON LA RED ADELANTE ("fb:123_456") O SIN NADA.
     Sin nada es Instagram, que es lo que había antes de que existieran
     los de Facebook: lo que ya estaba cargado sigue andando igual. Y el
     id de Facebook no es sólo números —es página_posteo, con un guión
     bajo en el medio—, por eso acá no dice `\d+`. */
  const dePublicacion = ruta.match(/^\/api\/admin\/publicaciones\/(?:(ig|fb):)?([\w-]+)$/);
  if (dePublicacion && metodo === 'PUT') {
    const cuerpo = await peticion.json().catch(() => ({}));
    const auto = cuerpo?.auto === null ? null : entero(cuerpo?.auto, 1, 1e9);
    if (auto === undefined || (cuerpo?.auto !== null && !auto)) return error('Falta el auto');
    const guardadas = (await leerEstado(env, 'publicaciones'))?.valor ?? {};
    guardadas[CLAVE_PUBLICACION(`${dePublicacion[1] ?? 'ig'}:${dePublicacion[2]}`)] = auto ? { tipo: 'auto', auto } : { tipo: 'general' };
    await guardarEstado(env, 'publicaciones', guardadas);
    return json({ ok: true });
  }

  if (ruta === '/api/admin/aprendizajes' && metodo === 'GET') {
    return json({ aprendizajes: await loAprendido(env) });
  }

  /* REEMPLAZAR LO APRENDIDO, a pedido de Maxi: lo que no venga en la lista se borra. */
  if (ruta === '/api/admin/aprendizajes' && metodo === 'PUT') {
    const cuerpo = await peticion.json().catch(() => ({}));
    if (!Array.isArray(cuerpo?.aprendizajes)) return error('Falta la lista');
    const antes = (await leerEstado(env, 'aprendizajes'))?.valor ?? [];
    const lista = cuerpo.aprendizajes.map((t) => texto(t, 600)).filter(Boolean).slice(-60)
      .map((t) => antes.find((a) => a.texto === t) ?? { texto: t, cuando: new Date().toISOString() });
    await guardarEstado(env, 'aprendizajes', lista);
    return json({ aprendizajes: await loAprendido(env) });
  }

  if (ruta === '/api/admin/bot' && metodo === 'PUT') {
    const cuerpo = await peticion.json().catch(() => ({}));

    /* Lo que no venga en el cuerpo se queda como estaba: el botón de
       prender manda sólo `encendida` y no tiene por qué pisar el
       horario que alguien haya dejado puesto. */
    const antes = (await leerEstado(env, 'bot'))?.valor ?? {};

    await guardarEstado(env, 'bot', {
      desde: 'desde' in (cuerpo ?? {}) ? entero(cuerpo.desde, 0, 23) : (antes.desde ?? null),
      hasta: 'hasta' in (cuerpo ?? {}) ? entero(cuerpo.hasta, 0, 23) : (antes.hasta ?? null),
      encendida: 'encendida' in (cuerpo ?? {}) ? cuerpo.encendida === true : antes.encendida === true,
      whatsappDeDia: 'whatsappDeDia' in (cuerpo ?? {})
        ? cuerpo.whatsappDeDia === true : antes.whatsappDeDia === true,
      instagram: 'instagram' in (cuerpo ?? {}) ? cuerpo.instagram === true : antes.instagram === true,
      /* `prueba: true` arranca una prueba de cero; `false` la termina. */
      prueba: 'prueba' in (cuerpo ?? {})
        ? (cuerpo.prueba === true ? new Date().toISOString() : null) : (antes.prueba ?? null),
    });
    return json(await configDelBot(env));
  }

  /* QUÉ CONTESTA INSTAGRAM, CRUDO.

     Para cuando "no devuelve nada" y hay que saber si el problema es el
     token, un permiso o el parámetro con el que se pregunta. Prueba las
     mismas llamadas que usa la sincronización y devuelve lo que vino,
     sin interpretarlo: interpretar es justo lo que falla cuando uno no
     entiende qué está pasando.

     NO ES PARA DEJAR PUESTO. Devuelve nombres de usuario y debería irse
     cuando Instagram entre solo. */
  /* QUE CONTESTA WHATSAPP, CRUDO.

     Para cuando un envio se rechaza y el mensaje resumido no alcanza.
     Devuelve la respuesta entera de Meta —codigo, subcodigo, detalle y
     numero de rastreo— que es lo que hay que leer para saber si el
     problema es el destinatario, el token, la cuenta o el numero de
     origen. El mensaje corto que se ve en el log muchas veces dice una
     cosa y el subcodigo dice otra.

     NO MANDA NADA SI FALLA, que es el caso que interesa. Si el numero
     esta habilitado, si manda: es el precio de probar de verdad.

     Se abre desde el panel, ya con la sesion puesta:
       /api/admin/whatsapp/diagnostico?a=5491133762494  */
  /* LA PRUEBA DEL AVISO (Maxi, 28/12: "mandame una prueba al 2494"). Sale sólo a su
     número, con datos inventados; si la contesta deslizando, la respuesta le vuelve a él. */
  if (ruta === '/api/admin/whatsapp/prueba-consulta' && metodo === 'POST') {
    const jefe = await chatDelJefe(env);
    if (!jefe) return error('Falta SUPERVISOR_WHATSAPP', 400);
    const partes = ['Carlos (PRUEBA)', '+5491100000000',
      'Es una prueba, no es un cliente. Cuándo le cambiaron los amortiguadores?', 'BMW 325i Coupé 2011'];
    let id;
    try { ({ id } = await mandarAlDueno(env, jefe, PLANTILLA_CONSULTA, partes)); }
    catch (e) { return error(String(e?.message ?? e).slice(0, 300), 502); }
    await guardarSaliente(env, jefe.id, textoDe(PLANTILLA_CONSULTA, partes), 'ia', id);
    const consultas = (await leerEstado(env, 'consultas'))?.valor ?? [];
    const n = consultas.reduce((m, c) => Math.max(m, c.n ?? 0), 0) + 1;
    await guardarEstado(env, 'consultas',
      [...consultas, { n, chat: jefe.id, pregunta: partes[2], aviso: id, cuando: new Date().toISOString() }].slice(-30));
    return json({ enviado: Boolean(id), chat: jefe.id });
  }

  /* SI LA CUENTA PUEDE MANDAR, y qué dijo Meta de los últimos envíos. Sólo lee. */
  if (ruta === '/api/admin/whatsapp/salud' && metodo === 'GET') {
    const pedir = async (id) => (await fetch(`${GRAPH}/${id}?fields=health_status`,
      { headers: { authorization: `Bearer ${env.WHATSAPP_TOKEN}` } })).json().catch(() => ({}));
    return json({
      numero: await pedir(env.WHATSAPP_PHONE_ID),
      cuenta: await pedir(env.WHATSAPP_CUENTA_ID),
      envios: (await leerEstado(env, 'estados_de_envio'))?.valor ?? [],
    });
  }

  if (ruta === '/api/admin/whatsapp/diagnostico' && metodo === 'GET') {
    const a = (new URL(peticion.url).searchParams.get('a') || '').replace(/\D/g, '');
    if (!a) return error('Falta ?a= con el numero a probar', 400);

    const probar = async (destino) => {
      const r = await fetch(`${GRAPH}/${env.WHATSAPP_PHONE_ID}/messages`, {
        method: 'POST',
        headers: {
          authorization: `Bearer ${env.WHATSAPP_TOKEN}`,
          'content-type': 'application/json',
        },
        body: JSON.stringify({
          messaging_product: 'whatsapp', to: destino,
          type: 'text', text: { body: 'Prueba de diagnostico.' },
        }),
      });
      return { destino, estado: r.status, respuesta: await r.json().catch(() => ({})) };
    };

    const salida = { phone_id: env.WHATSAPP_PHONE_ID, intentos: [await probar(a)] };
    for (const forma of OTRAS_FORMAS(a)) {
      if (salida.intentos[salida.intentos.length - 1].respuesta?.messages) break;
      salida.intentos.push(await probar(forma));
    }
    return json(salida);
  }

  /* QUE LA APP RECIBA LOS MENSAJES DE ESTA CUENTA.

     Conectar el numero no alcanza. Meta no manda un solo aviso hasta
     que la app queda suscrita a la cuenta de WhatsApp, y esa
     suscripcion NO ESTA EN NINGUNA PANTALLA de Meta: se pide por la
     API y nada mas. Cuando un numero entra por el registro embebido la
     suscripcion sale sola; este numero ya estaba conectado de antes,
     asi que hay que pedirla a mano una vez.

     Sin ?activar=1 solo dice quien esta suscrito hoy, sin tocar nada. */
  if (ruta === '/api/admin/whatsapp/suscribir' && metodo === 'GET') {
    const pedida = (new URL(peticion.url).searchParams.get('cuenta') || '').replace(/\D/g, '');
    const cuenta = pedida || env.WHATSAPP_CUENTA_ID;
    if (!cuenta) return error('Falta WHATSAPP_CUENTA_ID', 400);
    const pedir = async (verbo) => {
      const r = await fetch(`${GRAPH}/${cuenta}/subscribed_apps`, {
        method: verbo,
        headers: { authorization: `Bearer ${env.WHATSAPP_TOKEN}` },
      });
      return { estado: r.status, respuesta: await r.json().catch(() => ({})) };
    };
    const salida = { cuenta };
    const q = new URL(peticion.url).searchParams;
    if (q.get('activar') === '1') salida.suscripcion = await pedir('POST');
    if (q.get('sacar') === '1') salida.baja = await pedir('DELETE');
    salida.suscritas = await pedir('GET');
    return json(salida);
  }

  /* QUE LA PÁGINA MANDE TAMBIÉN LOS COMENTARIOS.

     LA MISMA TRAMPA QUE EN WHATSAPP, Y CUESTA VERLA IGUAL. Suscribir un
     campo en la pantalla de Webhooks de la app no alcanza: eso dice qué
     campos puede recibir la app, no qué campos manda ESTA página. Lo
     segundo vive en `subscribed_apps` de la página y NO TIENE PANTALLA
     en Meta —se ve, no se edita—, así que se pide por la API.

     Mientras falte, desde afuera es idéntico a que no comente nadie: el
     webhook queda mudo y no hay ningún error en ningún lado.

     `subscribed_fields` REEMPLAZA LA LISTA, no le suma. Por eso van los
     cinco juntos y no `feed` solo: mandar uno dejaría a la página sin
     los mensajes, que es como se rompe Messenger sin darse cuenta.

     Sin ?activar=1 sólo dice cómo está hoy, sin tocar nada. */
  if (ruta === '/api/admin/facebook/suscribir' && metodo === 'GET') {
    const q = new URL(peticion.url).searchParams;
    const CAMPOS = ['messages', 'message_echoes', 'messaging_postbacks', 'messaging_referrals', 'feed'];

    const salida = { campos: CAMPOS };
    try {
      /* `/me` NO SIRVE PARA ESTO, Y EL ERROR NO LO DICE. Meta contesta
         "Object with ID 'me' does not exist... or does not support this
         operation", que suena a token vencido o a permiso faltante y no
         es ninguna de las dos: `subscribed_apps` sólo acepta el id de la
         página escrito. Así que primero se pregunta quién es el token y
         después se usa ESE número.

         Y DE PASO DICE QUÉ TOKEN ES. Si `META_PAGE_TOKEN` fuera un token
         de usuario y no de la página, acá se ve —vendría un nombre de
         persona y no el de la página—, que es lo único que distingue
         "falta suscribir" de "está cargada la llave equivocada". */
      salida.quien = await fbLlamar(env, '/me?fields=id,name');

      /* EL NÚMERO DE LA PÁGINA, NO EL DEL TOKEN. Son distintos: el token
         es de un usuario del sistema (ver `LA_PAGINA`). Usar el del
         token fue justamente el primer intento fallido. */
      const pagina = (q.get('pagina') || '').replace(/\D/g, '') || LA_PAGINA(env);
      if (!pagina || pagina === 'me') return error('Falta META_PAGINA_ID', 500);
      salida.pagina = pagina;

      /* A QUÉ PÁGINAS LLEGA ESTE TOKEN. Si la nuestra no está en esta
         lista, lo que falta no es suscribir nada: es que al usuario del
         sistema no le dieron acceso a la página en el portfolio
         comercial, y eso se arregla en Meta y no acá. */
      salida.paginas_del_token = ((await fbLlamar(env, '/me/accounts?fields=id,name')
        .catch(() => null))?.data ?? []).map((p) => `${p.name} (${p.id})`);

      if (q.get('activar') === '1') {
        salida.suscripcion = await fbComoPagina(env,
          `/${pagina}/subscribed_apps?subscribed_fields=${CAMPOS.join(',')}`, { method: 'POST' });
      }
      salida.suscritas = await fbComoPagina(env, `/${pagina}/subscribed_apps`);
      /* Lo que importa de verdad, en una línea: si los comentarios van a
         llegar o no. Leerlo de la lista entera es fácil equivocarse. */
      salida.llegan_los_comentarios = (salida.suscritas?.data ?? [])
        .some((a) => (a?.subscribed_fields ?? []).includes('feed'));
      return json(salida);
    } catch (e) {
      /* El error de Meta con lo que ya habíamos averiguado: sin esto, un
         fallo en el POST borra el dato de quién es el token, que suele
         ser justo lo que explica el fallo. */
      return json({ ...salida, error: e?.message || 'Facebook no contestó' }, 502);
    }
  }

  /* MANDAR LAS PLANTILLAS A REVISION.

     El texto vive en src/plantillas.js; esto solo lo sube. Se separa a
     proposito: lo que se aprueba y lo que se manda tienen que ser el
     mismo texto, y si se pudiera escribir desde el panel dejarian de
     serlo al primer retoque.

     SIN ?crear=1 SOLO MUESTRA COMO ESTAN. Es lo que hay que mirar
     despues: Meta las revisa y cada una queda en APPROVED o REJECTED,
     con el motivo.

     Subir dos veces la misma no rompe nada: Meta contesta que el nombre
     ya existe y esa plantilla queda como estaba. */
  if (ruta === '/api/admin/whatsapp/plantillas' && (metodo === 'GET' || metodo === 'POST')) {
    const cuenta = env.WHATSAPP_CUENTA_ID;
    if (!cuenta) return error('Falta WHATSAPP_CUENTA_ID', 400);

    const salida = { cuenta };

    /* Subir: con ?crear=1, o con POST (sin nada en la dirección). */
    if (metodo === 'POST' || new URL(peticion.url).searchParams.get('crear') === '1') {
      salida.subidas = [];
      const solo = new URL(peticion.url).searchParams.get('solo');
      for (const p of PLANTILLAS.filter((x) => !solo || x.nombre === solo)) {
        const r = await fetch(`${GRAPH}/${cuenta}/message_templates`, {
          method: 'POST',
          headers: {
            authorization: `Bearer ${env.WHATSAPP_TOKEN}`,
            'content-type': 'application/json',
          },
          body: JSON.stringify(comoLasPideMeta(p)),
        });
        const d = await r.json().catch(() => ({}));
        salida.subidas.push({
          plantilla: p.nombre,
          estado: r.status,
          resultado: d?.error?.error_user_msg || d?.error?.message || d?.status || 'subida',
        });
      }
    }

    const r = await fetch(
      `${GRAPH}/${cuenta}/message_templates?fields=name,status,category,rejected_reason&limit=100`,
      { headers: { authorization: `Bearer ${env.WHATSAPP_TOKEN}` } });
    const d = await r.json().catch(() => ({}));
    salida.en_meta = (d?.data ?? []).map((t) =>
      ({ nombre: t.name, estado: t.status, categoria: t.category, motivo: t.rejected_reason || null }));
    if (d?.error) salida.en_meta = d.error;

    return json(salida);
  }

  /* LO PROGRAMADO EN INSTAGRAM (src/programadas.js). El video viene
     crudo en el cuerpo (la foto también, en JPG) y el carrusel como
     formulario, con sus archivos en orden en `archivo`; los datos, en la
     dirección: no hay nada de personas, son publicaciones propias. */
  if (ruta === '/api/admin/programadas' && metodo === 'GET') {
    return json(await ayudasProgramadas(env).leer());
  }
  if (ruta === '/api/admin/programadas' && metodo === 'POST') {
    const q = new URL(peticion.url).searchParams;
    const tipo = q.get('tipo');
    const cuando = new Date(q.get('cuando') || '');
    if (!TIPOS_IG.includes(tipo)) return error('Ese tipo no existe');
    if (Number.isNaN(+cuando) || +cuando < Date.now()) return error('Esa hora no sirve');
    if (cuando.getUTCMinutes() % 30) return error('Sólo en punto o y media');
    const pesa = Number(peticion.headers.get('content-length') || 0);
    const h = ayudasProgramadas(env);
    const id = crypto.randomUUID();
    let archivos;
    if (tipo === 'CARRUSEL') {
      /* El formulario entra entero en memoria: por eso el tope es menor. */
      if (pesa > 40 * 1024 * 1024) return error('El carrusel pesa demasiado');
      const f = await peticion.formData().catch(() => null);
      const partes = (f?.getAll('archivo') ?? []).filter((x) => typeof x !== 'string');
      if (partes.length < 2 || partes.length > 10) return error('El carrusel lleva de 2 a 10 fotos o videos');
      if (partes.some((x) => !['image/jpeg', 'video/mp4'].includes(x.type))) return error('Sólo fotos JPG o videos MP4');
      archivos = partes.map((x, i) => ({
        clave: `programadas/${id}-${i + 1}.${x.type === 'video/mp4' ? 'mp4' : 'jpg'}`, tipo: x.type, cuerpo: x,
      }));
    } else {
      const pide = tipo === 'FOTO' ? 'image/jpeg' : 'video/mp4';
      if (peticion.headers.get('content-type') !== pide || !peticion.body) return error(tipo === 'FOTO' ? 'Falta la foto' : 'Falta el video');
      if (pesa > (tipo === 'FOTO' ? 8 : 60) * 1024 * 1024) return error('Pesa demasiado');
      archivos = [{ clave: `programadas/${id}.${tipo === 'FOTO' ? 'jpg' : 'mp4'}`, tipo: pide, cuerpo: peticion.body }];
    }
    for (const x of archivos) await env.FOTOS.put(x.clave, x.cuerpo, { httpMetadata: { contentType: x.tipo } });
    const nueva = {
      id, tipo, clave: archivos[0].clave, ...(tipo === 'CARRUSEL' ? { claves: archivos.map((x) => x.clave) } : {}),
      cuando: cuando.toISOString(), orden: Number(q.get('orden')) || 0,
      nombre: String(q.get('nombre') || '').slice(0, 80), texto: String(q.get('texto') || '').slice(0, 2200),
      estado: 'espera',
    };
    await h.guardar([...(await h.leer()), nueva]);
    return json(nueva, 201);
  }
  /* Adelantar la preparación (Instagram guarda el video 24 h): sirve para
     saber hoy si el de mañana va a andar. No publica nada. */
  if (ruta === '/api/admin/programadas/preparar' && metodo === 'POST') {
    const h = ayudasProgramadas(env);
    await correrProgramadas(h, { antes: 20 * 60 * 60 * 1000, publicar: false });
    const salida = [];
    for (const p of await h.leer()) {
      if (p.estado !== 'espera' || (!p.contenedor && !p.error)) continue;
      const e = p.contenedor ? await h.ig(`/${p.contenedor}?fields=status_code,status`).catch((x) => ({ status: x.message })) : null;
      salida.push({ nombre: p.nombre, cuando: p.cuando, error: p.error ?? null, instagram: e?.status_code ?? null, detalle: e?.status ?? null });
    }
    return json(salida);
  }
  const programada = ruta.match(/^\/api\/admin\/programadas\/([0-9a-f-]{36})$/);
  if (programada && metodo === 'DELETE') {
    const h = ayudasProgramadas(env);
    const lista = await h.leer();
    const p = lista.find((x) => x.id === programada[1] && x.estado === 'espera');
    if (!p) return error('Esa no está en espera', 404);
    await h.guardar(lista.filter((x) => x.id !== p.id));
    await env.FOTOS.delete(archivosProgramados(p));
    return json({ borrada: p.nombre });
  }

  if (ruta === '/api/admin/instagram/diagnostico' && metodo === 'GET') {
    const pruebas = {};
    const probar = async (nombre, camino) => {
      try { pruebas[nombre] = await igLlamar(env, camino); }
      catch (e) { pruebas[nombre] = { fallo: e?.message ?? String(e) }; }
    };

    await probar('quien_soy', '/me?fields=id,username,followers_count,media_count');

    /* SI ESTA LLAVE PUEDE PUBLICAR (16/12: los reels de prueba de todos
       los días). Sólo pregunta cuántas publicaciones van hoy: si falta
       el permiso `instagram_business_content_publish`, lo dice acá. */
    await probar('puede_publicar', '/me/content_publishing_limit?fields=quota_usage,config');

    /* QUÉ MÉTRICAS EXISTEN DE VERDAD. Los nombres cambiaron entre
       versiones de la API —`impressions` se fue, `plays` pasó a
       `views`— así que en vez de suponer, se piden y el que no exista
       contesta con su propio error diciendo cuáles valen. */
    await probar('cuenta_dia',
      '/me/insights?metric=reach,profile_views,accounts_engaged,total_interactions&period=day');
    await probar('cuenta_publico',
      '/me/insights?metric=follower_demographics&period=lifetime' +
      '&metric_type=total_value&breakdown=age,gender');

    /* Y las de UNA publicación: las de arriba son de la cuenta entera y
       lo que importa para medir un reel es el reel. Se toma la última
       en vez de una fija, para que esto siga sirviendo mañana. */
    const ultimas = await igLlamar(env, '/me/media?fields=id,media_type,timestamp&limit=1')
      .catch(() => null);
    const unaMedia = ultimas?.data?.[0];
    pruebas.media_probada = unaMedia ?? null;

    if (unaMedia?.id) {
      await probar('metricas_de_esa_publicacion',
        `/${unaMedia.id}/insights?metric=reach,likes,comments,shares,saved,views,total_interactions`);
    }

    return json(pruebas);
  }

  /* LOS NÚMEROS DE INSTAGRAM.

     Tarda: son muchas llamadas —una por publicación— y Instagram no es
     rápido. Por eso el panel lo pide cuando se abre la pestaña y no en
     cada vista. */
  /* LO GUARDADO, AL INSTANTE. No consulta a Instagram: devuelve lo
     último que se leyó y de cuándo es. Un dato viejo a la vista le gana
     a uno nuevo dentro de quince segundos, siempre que se diga la
     fecha. */
  if (ruta === '/api/admin/instagram/numeros' && metodo === 'GET') {
    const g = await leerEstado(env, 'instagram_numeros');
    return json(g ? { ...g.valor, leido: g.cuando } : { vacio: true });
  }

  /* Y la actualización, una tanda por pedido. */
  if (ruta === '/api/admin/instagram/numeros' && metodo === 'POST') {
    const cuerpo = await peticion.json().catch(() => ({}));
    try {
      return json(await actualizarNumeros(env, { desde: Number(cuerpo?.desde) || 0 }));
    } catch (e) {
      return error(e?.message || 'No se pudieron leer las estadísticas', 502);
    }
  }

  /* TRAER LO QUE HAY EN INSTAGRAM, a mano.

     Es el puente hasta que la app esté publicada: mientras Meta no
     avise, esto pregunta. No corre solo a propósito —ver el comentario
     de `traerDeInstagram`— y se dispara desde un botón del panel. */
  if (ruta === '/api/admin/instagram/traer' && metodo === 'POST') {
    try {
      /* Las dos cosas de una. Separarlas en dos botones obliga a saber
         que existen dos puertas —privados y comentarios— y eso es
         nuestro problema, no de quien usa el panel.

         Los privados sólo en la primera tanda: son pocos y no hace
         falta repetirlos en cada vuelta. */
      const cuerpo = await peticion.json().catch(() => ({}));
      const desde = Number(cuerpo?.desde) || 0;

      const r = desde === 0 ? await traerDeInstagram(env) : {};
      const c = await traerComentariosDeInstagram(env, { desde });

      /* LAS FECHAS SE ACOMODAN EN CADA TANDA, no sólo al final.
         Antes esto corría recién al terminar todo, así que un corte a
         la mitad dejaba el historial entero fechado como de hoy. Es
         sólo base de datos: no gasta llamadas y puede repetirse. */
      await env.DB.prepare(
        `UPDATE conversaciones SET ultimo = COALESCE(
           (SELECT MAX(m.creado) FROM mensajes m
             WHERE m.conversacion_id = conversaciones.id),
           ultimo)
         WHERE canal = 'instagram'`
      ).run();

      return json({ ok: true, ...r, comentarios: c });
    } catch (e) {
      return error(e?.message || 'No se pudo consultar a Instagram', 502);
    }
  }

  /* Y LO MISMO CON FACEBOOK: los comentarios que ya estaban abajo de
     las publicaciones de la página. Va en su propia dirección y no
     pegado al de Instagram porque cada red tiene su cuenta de
     publicaciones, y mezclar las dos en un solo contador terminaba
     siempre con una de las dos a medio traer. El panel llama a las dos,
     una después de la otra, sin que nadie tenga que elegir. */
  if (ruta === '/api/admin/facebook/traer' && metodo === 'POST') {
    try {
      const cuerpo = await peticion.json().catch(() => ({}));
      const desde = Number(cuerpo?.desde) || 0;

      const c = await traerComentariosDeFacebook(env, { desde });

      /* Las fechas, igual que en Instagram y en cada tanda: un corte a
         la mitad no puede dejar comentarios de hace meses fechados como
         de hoy, que los pondría primeros en la bandeja. */
      await env.DB.prepare(
        `UPDATE conversaciones SET ultimo = COALESCE(
           (SELECT MAX(m.creado) FROM mensajes m
             WHERE m.conversacion_id = conversaciones.id),
           ultimo)
         WHERE canal = 'messenger'`
      ).run();

      return json({ ok: true, comentarios: c });
    } catch (e) {
      return error(e?.message || 'No se pudo consultar a Facebook', 502);
    }
  }

  /* EL EMBUDO DE UNA CONVERSACIÓN: qué vino a hacer, hasta dónde llegó
     y si se perdió. Solo valores de una lista cerrada —ver
     esquema/009-embudo.sql—: lo que no está en la lista se rechaza en
     vez de guardarse a medias. Mandar null en `tipo` o `etapa` los
     vuelve a "sin marcar", para poder corregir un error. */
  const embudoDe = ruta.match(/^\/api\/admin\/chats\/(\d+)\/embudo$/);
  if (embudoDe && metodo === 'POST') {
    const cuerpo = await peticion.json().catch(() => ({}));
    const tipo = cuerpo?.tipo ?? null;
    const etapa = cuerpo?.etapa ?? null;
    if (tipo !== null && !TIPOS_EMBUDO.includes(tipo)) return error('Tipo desconocido');
    if (etapa !== null && !ETAPAS.includes(etapa)) return error('Etapa desconocida');
    const perdido = cuerpo?.perdido ? 1 : 0;

    const r = await env.DB.prepare(
      `UPDATE conversaciones
          SET tipo = ?, etapa = ?, perdido = ?, etapa_cambio = datetime('now')
        WHERE id = ?`
    ).bind(tipo, etapa, perdido, embudoDe[1]).run();

    if (!r.meta.changes) return error('No está', 404);
    return json({ ok: true });
  }

  /* LOS NÚMEROS DEL MES. Cuenta las conversaciones que EMPEZARON ese mes
     —no las que se movieron—, así cada mes es una camada que se puede
     seguir hasta el final. Devuelve los conteos crudos; los acumulados
     ("cuántos llegaron al menos a la visita") se arman en el panel.

     El mes va en la dirección y está bien: "2026-10" no dice nada de
     nadie. */
  /* LOS NÚMEROS DEL MES (Maxi, 9/12: "cuántas consultas, cuántas vinieron,
     cuántas ofertas, cuántas ventas y qué dicen los que no compran", por
     WhatsApp y por Instagram). Sólo lectura.
     ACOTADO POR ID (cuota de D1, 14/11): `mensajes` no tiene índice por
     fecha, pero el id crece con la fecha. Se busca por bisección el primer
     y el último id del rango (unas 40 lecturas puntuales) y todo lo demás
     recorre sólo ese tramo de la clave primaria. */
  if (ruta === '/api/admin/numeros' && metodo === 'GET') {
    const u = new URL(peticion.url).searchParams;
    const desde = u.get('desde') ?? '', hasta = u.get('hasta') ?? '';
    if (!/^\d{4}-\d{2}-\d{2}$/.test(desde) || !/^\d{4}-\d{2}-\d{2}$/.test(hasta)) return error('Van desde y hasta como 2026-11-09');
    if ((Date.parse(hasta) - Date.parse(desde)) / 864e5 > 62) return error('Hasta dos meses');
    const tope = (await env.DB.prepare('SELECT MAX(id) AS m FROM mensajes').first())?.m ?? 0;
    const primeroDesde = async (fecha) => {
      let lo = 1, hi = tope + 1;
      while (lo < hi) {
        const mid = Math.floor((lo + hi) / 2);
        const f = await env.DB.prepare('SELECT id, creado FROM mensajes WHERE id >= ? ORDER BY id LIMIT 1').bind(mid).first();
        if (!f) { hi = mid; continue; }
        if (f.creado >= fecha) hi = mid; else lo = f.id + 1;
      }
      return lo;
    };
    const a = await primeroDesde(desde), b = (await primeroDesde(hasta + ' 23:59:59~')) - 1;
    const sinTilde = (t) => String(t ?? '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
    const { results: ms } = await env.DB.prepare(
      `SELECT m.id, m.conversacion_id AS chat, m.direccion, m.autor, m.clase, m.texto, m.creado,
              c.canal, c.creado AS chat_creado
         FROM mensajes m JOIN conversaciones c ON c.id = m.conversacion_id
        WHERE m.id BETWEEN ? AND ?`).bind(a, b).all();
    const PATRONES = {
      oferta: /\b(te |les )?ofrezco\b|\bte (lo )?(pago|doy)\b|\b(lo )?(dejas|dejarias|deja) en\b|\bmi oferta\b|\bpropuesta\b|\boferta\b/,
      descuento: /\bnegociable\b|\bultimo precio\b|\bdescuento\b|\brebaja\b|\bnegociar\b|\bmejor precio\b|\bmenos\b.{0,25}\b(contado|efectivo)\b|\bmargen\b/,
      caro: /\bcaro\b|\bcarisimo\b|\bcara\b|\bpresupuesto\b|\bmuy alto\b|\bse me va\b|\bfuera de (mi )?(alcance|presupuesto)\b|\bmas barato\b/,
      vender_el_mio: /\b(vender|vendo|venda|vendiendo) (el|mi) (mio|auto|coche|camioneta|actual)\b|\bprimero (tengo que |debo )?vender\b|\bcuando venda\b|\btengo que vender\b|\bsi vendo\b/,
      lo_pienso: /\blo (pienso|charlo|hablo|consulto|analizo|evaluo|converso)\b|\b(voy a|lo voy a|dejame) (pensar|pensarlo|ver|verlo|analizar)\b|\bdespues te (digo|escribo|aviso|confirmo)\b|\bte (aviso|confirmo) (despues|mas tarde|cualquier cosa)\b|\bcualquier cosa te (aviso|escribo)\b/,
      financiacion: /\bfinanci|\bcuotas\b|\bcredito\b|\bprestamo\b/,
      transferencia_pesos: /\btransferencia\b|\ben pesos\b/,
      lejos: /\blejos\b|\bdel interior\b|\bsoy de (cordoba|rosario|mendoza|tucuman|santa fe|mar del plata|neuquen|salta|bahia)/,
      permuta_no_entra: /\b(no|ni) (me )?(toman|tomas|toman) (el|mi)\b|\bmuy poco por (el|mi)\b|\bme pagan poco\b|\bpoco por mi auto\b/,
    };
    const chats = new Map();
    const porCanal = () => ({});
    const n = { consultas: porCanal(), comentarios: porCanal(), activos: porCanal(), agendadas: porCanal(), ofertas: porCanal(), descuento: porCanal() };
    const motivos = {}, ejemplos = {};
    const sumar = (o, canal, chat) => { (o[canal] ??= new Set()).add(chat); };
    for (const m of ms ?? []) {
      const ch = chats.get(m.chat) ?? { canal: m.canal, nuevo: m.chat_creado >= desde, entra: 0, privado: false, ultE: '', ultS: '', autorS: null };
      chats.set(m.chat, ch);
      const t = sinTilde(m.texto);
      if (m.direccion === 'entrante') {
        ch.entra++; ch.ultE = m.creado;
        if (m.clase !== 'comentario') ch.privado = true;
        sumar(n.activos, m.canal, m.chat);
        for (const [k, re] of Object.entries(PATRONES)) {
          if (!re.test(t)) continue;
          if (k === 'oferta') { sumar(n.ofertas, m.canal, m.chat); continue; }
          if (k === 'descuento') sumar(n.descuento, m.canal, m.chat);
          sumar((motivos[k] ??= {}), m.canal, m.chat);
          const e = (ejemplos[k] ??= []); if (e.length < 4) e.push(String(m.texto).slice(0, 120));
        }
        if (PATRONES.oferta.test(t)) { const e = (ejemplos.oferta ??= []); if (e.length < 6) e.push(String(m.texto).slice(0, 120)); }
      } else {
        ch.ultS = m.creado; ch.autorS = m.autor;
        if (/te esperamos|te espero|te agendo|quedamos (el|para)|nos vemos (el|manana|hoy)/.test(t)) sumar(n.agendadas, m.canal, m.chat);
      }
    }
    const limite = aSqlite(new Date(Date.parse(hasta) - 3 * 864e5).toISOString());
    const noResponden = {};
    for (const [id, ch] of chats) {
      if (!ch.nuevo || !ch.entra) continue;
      if (ch.privado) sumar(n.consultas, ch.canal, id); else sumar(n.comentarios, ch.canal, id);
      if (ch.privado && ch.ultS > ch.ultE && ch.ultS < limite) sumar(noResponden, ch.canal, id);
    }
    const contar = (o) => Object.fromEntries(Object.entries(o).map(([k, s]) => [k, s.size]));
    return json({
      desde, hasta, mensajes: (ms ?? []).length,
      ...Object.fromEntries(Object.entries(n).map(([k, o]) => [k, contar(o)])),
      no_responden: contar(noResponden),
      motivos: Object.fromEntries(Object.entries(motivos).map(([k, o]) => [k, contar(o)])),
      ejemplos,
    });
  }

  if (ruta === '/api/admin/embudo' && metodo === 'GET') {
    const mes = new URL(peticion.url).searchParams.get('mes') ?? '';
    if (!/^\d{4}-\d{2}$/.test(mes)) return error('El mes va como 2026-10');

    const { results } = await env.DB.prepare(
      `SELECT tipo, etapa, perdido, COUNT(*) AS cantidad
         FROM conversaciones
        WHERE substr(creado, 1, 7) = ?
        GROUP BY tipo, etapa, perdido`
    ).bind(mes).all();

    return json({ mes, filas: results, etapas: ETAPAS, tipos: TIPOS_EMBUDO });
  }

  /* EL BORRADO A PEDIDO.

     El compromiso publicado dice: todo lo que se guarde de una persona
     tiene que poder borrarse entero —conversaciones y datos de
     contacto—, buscándolo por teléfono o usuario, dentro de los 10 días
     hábiles.

     EL IDENTIFICADOR VA EN EL CUERPO Y NO EN LA DIRECCIÓN, por lo mismo
     de arriba: un teléfono en la URL queda escrito en los logs.

     BORRA EN LOS TRES CANALES de una. Si la misma persona escribió por
     WhatsApp y por Instagram con el mismo identificador, se va todo.
     El CASCADE se lleva los mensajes. */
  if (ruta === '/api/admin/olvidar' && metodo === 'POST') {
    const cuerpo = await peticion.json().catch(() => ({}));
    const externo = String(cuerpo?.externo ?? '').trim();
    if (!externo) return error('Falta el teléfono o usuario');

    const r = await env.DB
      .prepare('DELETE FROM conversaciones WHERE externo_id = ?')
      .bind(externo).run();

    /* Queda asentado que se cumplió, sin anotar de quién: el pedido se
       registra, el dato borrado no vuelve a escribirse en ningún lado. */
    console.log(JSON.stringify({
      borrado_a_pedido: true, conversaciones: r.meta.changes,
    }));

    return json({ ok: true, borradas: r.meta.changes });
  }
  /* ── el listado del panel: TODO, no sólo lo publicado ── */
  if (ruta === '/api/admin/autos' && metodo === 'GET') {
    /* MISMO ORDEN QUE EL SITIO, y no por fecha de edición como antes.
       El panel es donde se arrastra la lista para dejarla como se quiere
       ver; si acá se mostrara en otro orden, arrastrar sería adivinar. */
    const { results } = await env.DB
      .prepare('SELECT * FROM autos ORDER BY orden, creado DESC').all();
    /* "Reservado" no es una columna: es un publicado anotado en
       `estado.reservados`. El panel lo ve y lo elige como un estado más. */
    const reservadosIds = (await leerEstado(env, 'reservados'))?.valor ?? [];
    for (const a of results) if (a.estado === 'publicado' && reservadosIds.includes(a.id)) a.estado = 'reservado';
    return json({ autos: await conFotos(env, results) });
  }

  /* ── GUARDAR EL ORDEN ──────────────────────────────────────────

     Llega la lista de ids TAL COMO QUEDÓ EN PANTALLA. Puede ser la lista
     entera o la de un solo grupo.

     SI ES UN GRUPO, SE PERMUTAN SÓLO SUS LUGARES. Se leen las posiciones
     que esos autos ya ocupaban en la lista general, se ordenan, y se
     reparten en el orden nuevo. Los autos que no vinieron no se mueven:
     reordenar "Alta gama" no puede reacomodar el resto de la lista.

     Se escribe con posiciones de 10 en 10 —0, 10, 20…— para que quede
     lugar entre dos sin tener que renumerar todo. */
  if (ruta === '/api/admin/autos/orden' && metodo === 'PUT') {
    const cuerpo = await peticion.json().catch(() => null);
    const ids = Array.isArray(cuerpo?.ids) ? cuerpo.ids.map(Number) : null;
    if (!ids || !ids.length) return error('Falta la lista');
    if (ids.some((n) => !Number.isInteger(n) || n <= 0)) return error('Lista inválida');
    if (new Set(ids).size !== ids.length) return error('Hay ids repetidos');
    if (ids.length > 500) return error('Son demasiados');

    /* SE TRABAJA SOBRE LA LISTA ENTERA, aunque lleguen los de un grupo.

       La clave es qué LUGARES ocupa el conjunto que llegó dentro de la
       lista general. Reordenar "Alta gama" tiene que permutar los autos
       entre esos lugares y no tocar ninguno más: si los tres de alta
       gama están 1º, 4º y 6º, después de reordenar siguen estando 1º, 4º
       y 6º — con otros autos adentro, pero en los mismos lugares. Lo que
       hay en 2º, 3º y 5º no se entera. */
    const { results: todos } = await env.DB
      .prepare('SELECT id FROM autos ORDER BY orden, creado DESC').all();

    const puestoDe = new Map(todos.map((a, i) => [a.id, i]));
    if (ids.some((id) => !puestoDe.has(id))) return error('Algún auto no existe', 404);

    /* Los lugares del conjunto, en el orden en que estaban. */
    const lugares = ids.map((id) => puestoDe.get(id)).sort((a, b) => a - b);

    const fila = todos.map((a) => a.id);
    lugares.forEach((lugar, k) => { fila[lugar] = ids[k]; });

    /* SE REESCRIBE TODO Y NO SÓLO LO QUE SE MOVIÓ.

       Los autos ya cargados arrancan todos en 0 y entre ellos desempata
       la fecha; mientras haya empates, "el lugar que ocupa" depende de
       ese desempate y cualquier cuenta sobre los números viejos se
       ensucia. Numerar la lista completa de 10 en 10 deja una posición
       propia por auto y el problema desaparece para siempre. Son unas
       decenas de filas: cuesta menos que llevar la cuenta. */
    await env.DB.batch(fila.map((id, i) => env.DB
      .prepare('UPDATE autos SET orden = ? WHERE id = ?')
      .bind(i * 10, id)));

    return json({ ok: true });
  }

  if (ruta === '/api/admin/autos' && metodo === 'POST') {
    const cuerpo = await peticion.json().catch(() => ({}));
    const datos = limpiar(cuerpo);
    const mal = revisar(datos, cuerpo);
    if (mal) return error(mal);

    const campos = Object.keys(datos);
    const { meta } = await env.DB.prepare(
      `INSERT INTO autos (${campos.join(',')})
       VALUES (${campos.map(() => '?').join(',')})`
    ).bind(...campos.map((c) => datos[c])).run();

    if (datos.estado === 'publicado') ctx?.waitUntil?.(aQuienLeSirve(env, meta.last_row_id).catch(() => {}));
    return json({ id: meta.last_row_id }, 201);
  }

  const uno = ruta.match(/^\/api\/admin\/autos\/(\d+)$/);

  if (uno && metodo === 'PUT') {
    const cuerpo = await peticion.json().catch(() => ({}));
    /* RESERVADO desde el panel: en la base queda publicado y el id va a
       `estado.reservados`, lo mismo que cuando Maxi se lo dice al bot. */
    const reservar = cuerpo.estado === 'reservado';
    if (reservar) cuerpo.estado = 'publicado';
    const datos = limpiar(cuerpo);
    const mal = revisar(datos, cuerpo);
    if (mal) return error(mal);
    const antes = await env.DB.prepare('SELECT estado FROM autos WHERE id = ?').bind(uno[1]).first();
    if (datos.estado === 'publicado' && antes?.estado !== 'publicado') {
      ctx?.waitUntil?.(aQuienLeSirve(env, Number(uno[1])).catch(() => {}));
    }

    const campos = Object.keys(datos);
    const { meta } = await env.DB.prepare(
      `UPDATE autos SET ${campos.map((c) => `${c} = ?`).join(', ')},
              editado = datetime('now')
        WHERE id = ?`
    ).bind(...campos.map((c) => datos[c]), uno[1]).run();

    if (!meta.changes) return error('No está', 404);
    await marcarReserva(env, Number(uno[1]), reservar, datos.estado);
    return json({ ok: true });
  }

  /* BORRAR ES DOS BORRADOS, Y EL ORDEN IMPORTA. Las filas de fotos se
     van solas por el ON DELETE CASCADE, pero los archivos de R2 no: eso
     la base no lo puede hacer. Se leen las llaves ANTES de borrar la
     fila, porque después ya no hay de dónde sacarlas — y si el borrado
     de R2 fallara, quedarían archivos huérfanos ocupando lugar sin que
     nadie sepa que están. */
  if (uno && metodo === 'DELETE') {
    const { results: fotos } = await env.DB
      .prepare('SELECT clave FROM fotos WHERE auto_id = ?').bind(uno[1]).all();

    const { meta } = await env.DB.prepare('DELETE FROM autos WHERE id = ?')
      .bind(uno[1]).run();
    if (!meta.changes) return error('No está', 404);

    await borrarArchivos(env, fotos.map((f) => f.clave));
    return json({ ok: true });
  }

  /* ── SUBIR UNA FOTO ───────────────────────────────────────────────
     Llega ya achicada y en WebP desde el panel, en dos tamaños: el de
     la ficha y el de la grilla. Se guardan los dos bajo la misma llave
     base y con el sufijo del ancho, así una sola fila de la base alcanza
     para las dos. */
  const subir = ruta.match(/^\/api\/admin\/autos\/(\d+)\/fotos$/);
  if (subir && metodo === 'POST') {
    const auto = await env.DB.prepare('SELECT id FROM autos WHERE id = ?')
      .bind(subir[1]).first();
    if (!auto) return error('Ese auto no existe', 404);

    const form = await peticion.formData();
    const base = `autos/${auto.id}/${crypto.randomUUID()}`;

    for (const tam of TAMANOS) {
      const parte = form.get(tam);
      if (!(parte instanceof File)) return error(`Falta la imagen de ${tam}px`);
      if (parte.size > 3 * 1024 * 1024) return error('Esa foto pesa demasiado');
      await env.FOTOS.put(`${base}-${tam}.webp`, parte.stream(), {
        httpMetadata: { contentType: 'image/webp' },
      });
    }

    /* La de WhatsApp (ver fotosParaWhatsApp en el panel). Opcional: un
       panel viejo abierto en otra pestaña no la manda y igual sube. */
    const og = form.get('og');
    if (og instanceof File && og.size <= 1024 * 1024) {
      await env.FOTOS.put(`${base}-og.jpg`, og.stream(), {
        httpMetadata: { contentType: 'image/jpeg' },
      });
    }

    /* Al final de la fila, sin pisarle el lugar a las que ya están. */
    const ultimo = await env.DB
      .prepare('SELECT COALESCE(MAX(orden), -1) AS n FROM fotos WHERE auto_id = ?')
      .bind(auto.id).first();

    const { meta } = await env.DB.prepare(
      'INSERT INTO fotos (auto_id, clave, orden) VALUES (?, ?, ?)'
    ).bind(auto.id, base, ultimo.n + 1).run();

    await tocar(env, auto.id);
    return json({ id: meta.last_row_id, clave: base }, 201);
  }

  /* LA FOTO DE WHATSAPP DE UNA FOTO QUE YA ESTABA. Sólo para claves
     que existen en la base: no es una puerta para subir cualquier cosa
     a cualquier lado. */
  if (ruta === '/api/admin/fotos/og' && metodo === 'POST') {
    const form = await peticion.formData();
    const clave = String(form.get('clave') ?? '');
    const og = form.get('og');
    if (!(og instanceof File) || og.size > 1024 * 1024) return error('Falta la foto, o pesa demasiado');
    const existe = await env.DB.prepare('SELECT 1 FROM fotos WHERE clave = ?').bind(clave).first();
    if (!existe) return error('Esa foto no existe', 404);
    await env.FOTOS.put(`${clave}-og.jpg`, og.stream(), {
      httpMetadata: { contentType: 'image/jpeg' },
    });
    return json({ ok: true });
  }

  /* ── LAS IMÁGENES FIJAS DE LA HOME ────────────────────────────── */

  if (ruta === '/api/admin/medios' && metodo === 'GET') {
    const { results } = await env.DB
      .prepare('SELECT slot, variante, clave, clase, editado FROM medios').all();
    const puestas = new Map(results.map((m) => [`${m.slot}/${m.variante}`, m]));
    /* Van TODOS los lugares, tengan reemplazo o no: el panel necesita
       mostrar el lugar aunque siga con la foto original. Y van agrupados
       por sección y en el orden de la página, que es el único orden en
       el que alguien puede reconocer cuál es cuál. */
    return json({
      secciones: SECCIONES.map((s) => ({
        ...s,
        slots: Object.entries(SLOTS)
          .filter(([, v]) => v.seccion === s.clave)
          .map(([slot, v]) => ({
            slot, donde: v.donde, extra: v.extra || null,
            admite: v.admite || ['imagen'],
            /* Una entrada por pantalla, con su guía, su medida y lo que
               haya cargado. El panel dibuja una tarjeta por cada una. */
            pantallas: Object.entries(v.pantallas).map(([variante, d]) => {
              const hay = puestas.get(`${slot}/${variante}`);
              return {
                variante, guia: d.guia, lado: d.lado,
                clave: hay?.clave || null,
                clase: hay?.clase || null,
                editado: hay?.editado || null,
              };
            }),
          })),
      })),
    });
  }

  const medio = ruta.match(/^\/api\/admin\/medios\/([a-z0-9-]+)\/([a-z]+)$/);

  if (medio && metodo === 'POST') {
    const [, slot, variante] = medio;
    if (!SLOTS[slot]) return error('Ese lugar no existe', 404);
    if (!PANTALLAS.includes(variante) || !SLOTS[slot].pantallas[variante]) {
      return error('Ese lugar no tiene esa pantalla', 404);
    }

    const form = await peticion.formData();
    const parte = form.get('imagen');
    if (!(parte instanceof File)) return error('Falta el archivo');

    const clase = claseDe(parte.type);
    if (!clase) return error('Ese tipo de archivo no se puede subir acá');

    const admite = SLOTS[slot].admite || ['imagen'];
    if (!admite.includes(clase)) {
      return error(clase === 'video'
        ? 'Ese lugar es sólo para fotos'
        : 'Ese lugar es sólo para videos');
    }

    const regla = TIPOS[clase];
    if (parte.size > regla.tope) {
      return error(`Ese archivo pesa demasiado — el tope es ${Math.round(regla.tope / 1048576)} MB`);
    }

    /* LA CLAVE LLEVA LA EXTENSIÓN. Antes se guardaba a medias y cada
       lugar que la usaba la completaba con `-1600.webp`; con videos de
       por medio eso deja de tener una respuesta única. Guardar la
       dirección entera saca esa regla repetida de encima. */
    const clave = `medios/${slot}/${variante}/${crypto.randomUUID()}.${EXTENSION[parte.type]}`;
    await env.FOTOS.put(clave, parte.stream(), {
      httpMetadata: { contentType: parte.type },
    });

    /* La anterior se borra DESPUÉS de que la nueva quedó guardada y la
       fila apunta a ella. Al revés, si algo falla en el medio, el sitio
       queda pidiendo un archivo que ya no está. */
    const antes = await env.DB
      .prepare('SELECT clave FROM medios WHERE slot = ? AND variante = ?')
      .bind(slot, variante).first();

    await env.DB.prepare(
      `INSERT INTO medios (slot, variante, clave, clase) VALUES (?, ?, ?, ?)
       ON CONFLICT(slot, variante) DO UPDATE SET clave = excluded.clave,
                                                 clase = excluded.clase,
                                                 editado = datetime('now')`
    ).bind(slot, variante, clave, clase).run();

    if (antes?.clave) await env.FOTOS.delete(antes.clave);
    return json({ clave, clase }, 201);
  }

  /* Volver a la original: se borra la fila y la página vuelve a usar la
     foto que trae escrita en el HTML. */
  if (medio && metodo === 'DELETE') {
    const [, slot, variante] = medio;
    const fila = await env.DB
      .prepare('SELECT clave FROM medios WHERE slot = ? AND variante = ?')
      .bind(slot, variante).first();
    if (!fila) return error('Ese lugar ya está con la original', 404);

    await env.DB.prepare('DELETE FROM medios WHERE slot = ? AND variante = ?')
      .bind(slot, variante).run();
    await env.FOTOS.delete(fila.clave);
    return json({ ok: true });
  }

  const foto = ruta.match(/^\/api\/admin\/fotos\/(\d+)$/);
  if (foto && metodo === 'DELETE') {
    const fila = await env.DB.prepare('SELECT auto_id, clave FROM fotos WHERE id = ?')
      .bind(foto[1]).first();
    if (!fila) return error('No está', 404);

    await env.DB.prepare('DELETE FROM fotos WHERE id = ?').bind(foto[1]).run();
    await borrarArchivos(env, [fila.clave]);
    await tocar(env, fila.auto_id);
    return json({ ok: true });
  }

  /* Reordenar: llega la lista de ids en el orden nuevo. Va en lote —una
     sola ida a la base— y no de a una consulta por foto. */
  const orden = ruta.match(/^\/api\/admin\/autos\/(\d+)\/fotos\/orden$/);
  if (orden && metodo === 'PUT') {
    const { ids } = await peticion.json().catch(() => ({}));
    if (!Array.isArray(ids)) return error('Falta la lista de fotos');

    await env.DB.batch(ids.map((id, i) =>
      env.DB.prepare('UPDATE fotos SET orden = ? WHERE id = ? AND auto_id = ?')
        .bind(i, id, orden[1])
    ));
    await tocar(env, orden[1]);
    return json({ ok: true });
  }

  return error('No está', 404);
}

const tocar = (env, id) =>
  env.DB.prepare("UPDATE autos SET editado = datetime('now') WHERE id = ?").bind(id).run();

/* Cada foto son DOS objetos en R2, uno por tamaño. */
const borrarArchivos = (env, claves) =>
  Promise.all(claves.flatMap((c) => [
    ...TAMANOS.map((t) => env.FOTOS.delete(`${c}-${t}.webp`)),
    env.FOTOS.delete(`${c}-og.jpg`),
  ]));
