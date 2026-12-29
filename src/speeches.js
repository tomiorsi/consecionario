/* LOS SPEECHES DE MAXI, TAL CUAL LOS DICTÓ (26/12: "Desde ahora contestas como te programé para
   siempre, o hasta que yo te cambie el speach").

   Al que pide info de uno de estos autos por primera vez le sale este texto, fijo: no lo redacta la
   IA, así no lo puede cambiar, resumir ni desordenar. Cada renglón es un mensaje aparte y el orden
   es siempre datos → link → precio. `{link}` y `{precio}` salen del garage, para que nunca salga un
   precio viejo. Un speech se cambia sólo cuando Maxi dicta el nuevo.

   `alias` es cómo lo nombra el cliente (sin tildes y en minúsculas). `id` es el del garage. */
export const SPEECHES = [
  {
    id: 24,
    alias: /\ba ?5\b|\baudi\b(?! ?(a[1-46-9]|q\d|tt))/,
    mensajes: [
      'Hola, cómo estás? Te paso todo del Audi A5 Sportback 👌',
      'Es 2012 con 74.000 km. Único dueño. 2.0 turbo, caja manual de 6 velocidades. Tiene todos los services. Está impecable de pintura. Y el interior está como un 0 kilómetro. Impecable. Podés conectar tu teléfono y todas tus aplicaciones a la pantalla. Es compatible con Apple y con Android.',
      'Acá tenés todas las fotos y algo más de info.',
      '{link}',
      'Está en {precio}.',
    ],
  },
  {
    id: 23,
    alias: /\be ?250\b|\bclase e\b/,
    mensajes: [
      'Hola, cómo estás? Te paso todo del Mercedes-Benz E 250 Avantgarde 👌',
      'Es 2014 con 180.000 km, en negro. Motor 2.0 turbo de 211 CV, automática de 7 marchas y tracción trasera. Importado de Alemania. Por dentro está impecable, no tiene un detalle. Cuero negro, como recién salido de fábrica, con techo solar y asientos delanteros eléctricos con memoria. Y por afuera, el dueño anterior siempre lo guardó bajo techo. Está impecable de pintura.',
      'Acá tenés todas las fotos y algo más de info.',
      '{link}',
      'Está en {precio}.',
    ],
  },
  {
    id: 22,
    alias: /\blexus\b|\bis ?300 ?h?\b/,
    mensajes: [
      'Hola, cómo estás? Qué bueno que te interesó el Lexus IS 300h 2019.',
      'Es un sedán híbrido con 98.000 km reales, todos los services oficiales y único dueño. La batería híbrida sigue en garantía oficial de Lexus. Combina un motor naftero 2.5 con uno eléctrico, 219 CV en total, caja automática con levas y tracción trasera. Tapizados de cuero color caramelo, de esos hay muy pocos.',
      'Acá tenés las fotos y la ficha completa en Manna Selected.',
      '{link}',
      'Está en {precio}.',
    ],
  },
  {
    id: 21,
    alias: /\bm ?240 ?i?\b|\b240i\b|\b(el|del) 240\b/,
    mensajes: [
      'Hola, cómo estás? Qué bueno que te interesó el M240i.',
      'Es de los últimos 240 con tracción trasera. Tiene el B58 de 3.0, 340 CV de fábrica pero este alcanza los 480 CV, caja automática de 8 marchas con levas, 60.000 km reales. Impecable por donde lo mires.',
      'Acá tenés las fotos y la ficha completa en Manna Selected.',
      '{link}',
      'Está en {precio}.',
    ],
  },
  {
    id: 17,
    alias: /\b320 ?i\b|\b(el|del|bmw) 320\b/,
    mensajes: [
      'Hola, cómo estás? Qué bueno que te interesó el BMW 320i 2005.',
      'Es de los últimos 320i con seis en línea. Tiene hecho todo lo que había que hacerle a un auto de ese kilometraje, con impecable estado de mantenimiento. El M54 de 2.2 tiene 170 CV y 210 Nm, con automática Steptronic de 5 marchas, tracción trasera y 208.000 km. Los detalles son en madera real, con techo solar y tapizado de cuero negro.',
      'Acá tenés las fotos y la ficha completa en Manna Selected.',
      '{link}',
      'Está en {precio}.',
    ],
  },
  {
    id: 16,
    alias: /\b325 ?i\b|\b(el|del|bmw) 325\b/,
    mensajes: [
      'Hola, cómo estás? Te paso todo del BMW 325i👌',
      'Es coupé, 2011 y tiene solamente 68.000 km. Motor de seis cilindros en línea de 2.5 y 218 CV, con caja automática y tracción trasera. Está en excelente estado y conserva su configuración original de fábrica, sin modificaciones.',
      '{link}',
      'Acá te comparto todas las fotos y algo más de info de nuestra web.',
      'Está en {precio}.',
    ],
  },
  {
    id: 6,
    alias: /\bmustang\b|\bmach ?-? ?e\b/,
    mensajes: [
      'Hola, cómo estás? Qué bueno que te interesó el Mustang Mach-E GT 2024.',
      'El nombre Mustang, pero eléctrico. 480 CV, tracción integral con dos motores eléctricos y 0 a 100 en unos 3,4 segundos. Tiene solo 5.000 km y se carga en casa con un cargador de pared estándar.',
      'Acá tenés las fotos y la ficha completa en Manna Selected.',
      '{link}',
      'Está en {precio}.',
    ],
  },
];

const plano = (t) => String(t ?? '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

/* El saludo que manda solo la app de WhatsApp Business no cuenta como respuesta nuestra. */
const SALUDO_DE_LA_APP = /gracias por escribirnos/i;

const PIDE_INFO = /\b(info|informacion|datos|detalles|precio|cuanto (sale|vale|cuesta|esta)|me interes\w*|interesad[oa]|consulto? por|consultar por|quiero saber|mas sobre)\b/;
/* Si además pregunta otra cosa puntual, o habla de su auto o de plata, contesta la IA: el speech no
   responde esa pregunta. */
const OTRA_COSA = /permut|financ|cuota|cheque|credito|tarjeta|efectivo|\btengo\b|\bentreg|consign|\bvend|\bvisit|pasar a ver|ir a ver|donde|ubicaci|direcci|\bkm\b|kilometr|service|consumo|color|duen|papel|patente|transferen|garanti|bateri|foto|video|llam|disponible|reserv|\bmi (auto|vehiculo|usado)\b/;
const SOLO_SALUDO = /^[\s,.!?]*(hola|buenas|buen dia|buenos dias|buenas tardes|buenas noches)([\s,.!?]*(como estas|como va|que tal|buen dia|buenas tardes|buenas noches))*[\s,.!?]*$/;

/* UN HOLA SOLO (Maxi, 29/12: "cuando un cliente pone hola, no sabemos a qué viene. Puede preguntar
   dirección, puede preguntar cualquier cosa. Entonces, hola, en qué te puedo ayudar, Tomás? Si no
   dice más nada. Idéntico a WhatsApp"). Sale tal cual y no se le pregunta por ningún auto. */
const UN_SALUDO = '(?:h?ol[ai]+s?|buenas(?: tardes| noches)?|buen(?:os)? dias?)';
const HOLA_SOLO = new RegExp(`^[\\s,.!?¡¿]*${UN_SALUDO}(?:[\\s,.!?¡¿]*(?:${UN_SALUDO}|como (?:estas|estan|andas|andan|va|te va|les va)|que tal|que onda|todo bien))*[\\s,.!?¡¿]*$`);
const enMs = (creado) => Date.parse(`${String(creado ?? '').replace(' ', 'T')}Z`) || 0;
const diaDeAca = (ms) => new Date(ms - 3 * 3600e3).toISOString().slice(0, 10);

/* El nombre va sólo si el perfil parece de una persona (Maxi, 24/11: "por decirle catainaki a Jorge
   lo perdí"): ni usuario de Instagram ni empresa. "Tomi • Viajar solo" es Tomi. */
export function nombreParaSaludar(nombre) {
  const antes = String(nombre ?? '').normalize('NFKC').split(/[•·|]/)[0];
  if (/[\d_.@]/.test(antes)) return '';
  const palabras = antes.replace(/[^\p{L}\s'-]/gu, ' ').trim().split(/\s+/).filter(Boolean);
  if (!palabras.length || palabras.length > 3) return '';
  if (!palabras.every((p) => /^\p{Lu}[\p{L}'-]*$/u.test(p))) return '';
  if (palabras.slice(1).some((p) => /^(de|del|la|las|los|lo|y|el|que|en|con|para)$/i.test(p))) return '';
  const n = palabras[0];
  if (!/^\p{L}{2,15}$/u.test(n) || (n.length === 2 && n === n.toUpperCase())) return '';
  return n[0].toUpperCase() + n.slice(1).toLowerCase();
}

/* La frase, o null si tiene que contestar la IA. No va si ya se sabe a qué viene (llegó recién por
   un anuncio, una historia o una publicación) ni si hoy ya le escribimos. */
export function holaSolo({ canal, mensajes = [], nombre = null, conOrigen = false, anuncioVisto = 0 }) {
  if (!['whatsapp', 'instagram', 'messenger'].includes(canal)) return null;
  const esNuestro = (m) => m.direccion === 'saliente' && !SALUDO_DE_LA_APP.test(m.texto ?? '');
  const rafaga = mensajes.slice(mensajes.map(esNuestro).lastIndexOf(true) + 1).filter((m) => m.direccion === 'entrante');
  if (!rafaga.length || rafaga.some((m) => (m.tipo && m.tipo !== 'texto') || m.media_id)) return null;
  const dicho = plano(rafaga.map((m) => m.texto ?? '').join(' ')).replace(/[^a-z0-9\s,.!?¡¿]/g, ' ');
  if (!HOLA_SOLO.test(dicho)) return null;
  const nuestros = mensajes.filter(esNuestro);
  if (conOrigen && !nuestros.length) return null;
  const llego = enMs(rafaga[0].creado);
  if (anuncioVisto && llego && anuncioVisto >= llego - 60_000) return null;
  if (llego && nuestros.some((m) => diaDeAca(enMs(m.creado)) === diaDeAca(llego))) return null;
  const n = nombreParaSaludar(nombre);
  return `Hola, en qué te puedo ayudar${n ? `, ${n}` : ''}?`;
}

const conPuntos = (n) => String(n ?? '').replace(/\B(?=(\d{3})+(?!\d))/g, '.');

/* El speech que corresponde, o null si tiene que contestar la IA. Sale sólo en el primer contacto
   (o cuando vuelve por un anuncio nuevo de un auto del que nunca le pasamos el link). */
export function speechFijo({
  canal, mensajes = [], autos = [], reservadosIds = [], origenAuto = null, desdeNuevo = null, linkDe,
}) {
  if (!['whatsapp', 'instagram', 'messenger'].includes(canal)) return null;
  const nuestros = mensajes.filter((m) => m.direccion === 'saliente' && !SALUDO_DE_LA_APP.test(m.texto ?? ''));
  if (nuestros.length && !desdeNuevo) return null;

  const ultimoNuestro = mensajes.map((m) => m.direccion === 'saliente' && !SALUDO_DE_LA_APP.test(m.texto ?? '')).lastIndexOf(true);
  const rafaga = plano(mensajes.slice(ultimoNuestro + 1).filter((m) => m.direccion === 'entrante')
    .map((m) => String(m.texto ?? '').replace(/\[[^\]]*\]|https?:\/\/\S+/g, '')).join(' ')).trim();
  if (OTRA_COSA.test(rafaga)) return null;

  const nombrados = SPEECHES.filter((s) => s.alias.test(rafaga));
  if (nombrados.length > 1) return null;
  /* Si nombra uno nuestro que no tiene speech (la Hilux, la GLA, la RAM), no vale el del anuncio. */
  if (!nombrados.length && /hilux|\bgla\b|\bram\b|rebel|ranger/.test(rafaga)) return null;
  const speech = nombrados[0] ?? SPEECHES.find((s) => s.id === origenAuto);
  if (!speech) return null;

  const nombraCorto = nombrados.length === 1 && rafaga.split(/\s+/).length <= 4;
  if (!PIDE_INFO.test(rafaga) && !nombraCorto && !(origenAuto === speech.id && SOLO_SALUDO.test(rafaga))) return null;

  const auto = autos.find((a) => a.id === speech.id);
  if (!auto || reservadosIds.includes(auto.id) || !auto.precio) return null;
  const link = linkDe(auto);
  const camino = link.slice(link.indexOf('/auto/'));
  if (mensajes.some((m) => m.direccion === 'saliente' && String(m.texto ?? '').includes(camino))) return null;

  const precio = `${auto.moneda || 'USD'} ${conPuntos(auto.precio)}`;
  return {
    autoId: auto.id,
    partes: speech.mensajes.map((t) => t.replace('{link}', link).replace('{precio}', precio)),
  };
}

/* A QUÉ LISTA DE WHATSAPP VA QUIEN CONSULTA CADA AUTO (criterio aprobado por Maxi el 4/12). Los que
   no tienen lista asignada (GLA, Hilux, RAM) no se segmentan hasta que Maxi diga cuál. */
export const LISTAS_DEL_AUTO = {
  16: ['Clásicos'],
  17: ['Clásicos', 'Deportivos'],
  23: ['Clásicos', 'Lujo'],
  21: ['Deportivos'],
  6: ['Evolution'],
  22: ['Lujo'],
  24: ['Alta Gama'],
};

/* Los autos cuyo link aparece en estos textos. */
export function autosDeLosLinks(textos = []) {
  const ids = textos.flatMap((t) => [...String(t ?? '').matchAll(/\/auto\/[a-z0-9-]*?-(\d+)(?![a-z0-9-])/g)])
    .map((m) => Number(m[1]));
  return [...new Set(ids)];
}

/* CÓMO SE RECONOCE UN AUTO NUESTRO NOMBRADO EN UN TEXTO. Antes se usaba sólo la primera palabra del
   modelo y al Lexus ("IS 300h") y al E 250 ("E 250") no les salía nunca el link. */
export function nombraAuto(texto, a) {
  const p = String(a.modelo ?? '').toLowerCase().split(/\s+/);
  const claves = [
    p[0] && p[0].length >= 2 && p[0] !== 'is' ? p[0] : null,
    p[0] && p[0].length <= 2 && p[1] ? `${p[0]} ${p[1]}` : null,
    String(a.marca ?? '').toLowerCase() === 'lexus' ? 'lexus' : null,
  ].filter(Boolean);
  const t = String(texto ?? '').toLowerCase();
  return claves.some((c) => new RegExp(`(^|[^a-z0-9])${c.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}([^a-z0-9]|$)`).test(t));
}

/* LA TRANSFERENCIA, COMO LA EXPLICÓ MAXI (28/12, con la captura y los audios): la estimación
   del 8% sobre el precio del auto y cómo es el retiro, sin nada de posnet. La otra opción sólo
   si se queja. La IA pone el código y los textos salen de acá: no cambia una palabra ni le erra
   a la cuenta. */
const MARCA_DE_TRANSFERENCIA = /\[\s*TRANSFERENCIA(_APARTE|_PAGO)?\s*\]/i;

export function textosDeTransferencia(auto) {
  const moneda = auto.moneda || 'USD';
  const gasto = Math.round(Number(auto.precio) * 0.08);
  return [
    `Sobre ${moneda} ${conPuntos(auto.precio)}, el 8% da alrededor de ${moneda} ${conPuntos(gasto)}. `
      + 'Es una estimación, porque varía según el auto y dónde lo radiques, y el monto exacto te lo pasamos en el salón.',
    'El mismo día que abonás la transferencia y firmás el 08 ante escribano, te lo llevás asegurado y podés manejarlo '
      + 'desde ese momento, con la autorización de manejo y la constancia de la cédula en trámite. En una semana más o menos '
      + 'llega el título a tu nombre y la cédula se carga sola en Mi Argentina. El auto se entrega sin deudas, ni multas ni patentes.',
  ];
}

export const TRANSFERENCIA_APARTE = 'Si preferís, hay otra opción. El día que dejás pago el auto retirás la carpeta, '
  + 'hacés la transferencia a tu nombre y después venís a retirar el auto.';

/* Sólo si pregunta cómo se paga la transferencia (Maxi, 28/12). El auto es otra cosa. */
export const TRANSFERENCIA_PAGO = 'La transferencia se paga en el registro, en efectivo o con tarjeta de crédito o débito.';

/* Cambia el código por los textos. Devuelve null si no hay código. */
export function ponerTransferencia(partes, auto) {
  if (!partes.some((t) => MARCA_DE_TRANSFERENCIA.test(t))) return null;
  const salida = [];
  for (const t of partes) {
    const marca = t.match(MARCA_DE_TRANSFERENCIA);
    if (!marca) salida.push(t);
    else if (/pago/i.test(marca[1] ?? '')) salida.push(TRANSFERENCIA_PAGO);
    else if (marca[1]) salida.push(TRANSFERENCIA_APARTE);
    else if (auto?.precio) salida.push(...textosDeTransferencia(auto));
    else salida.push('Qué auto estás buscando?');
  }
  return salida;
}
