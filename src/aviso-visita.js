import { nombraAuto } from './speeches.js';
/* EL AVISO DE VISITA AL EQUIPO, POR WHATSAPP (Maxi, 28/12: "eso lo hacemos en
   Manna Motors. Quiero hacer lo mismo en Manna Selected"). Un mensaje por visita,
   con el formato de Motors. Acá sólo se arma el texto; lo manda index.js. */

export const PLANTILLA_AVISO = 'aviso_visita_equipo';

/* Meta no acepta saltos de línea en una variable, ni que vaya vacía. */
const limpio = (t, largo, siNo) => String(t ?? '').replace(/\s+/g, ' ').trim().slice(0, largo) || siNo;

/* "hoy, lunes 28/12", "mañana, martes 29/12 a las 11:00", "el sábado 2/1 a las 10:00".
   `visita` es "AAAA-MM-DD[ HH:MM]" y `hoy` "AAAA-MM-DD", en hora de Buenos Aires. */
export function cuandoViene(visita, hoy) {
  const dia = visita.slice(0, 10);
  const mediodia = (d) => new Date(`${d}T12:00:00-03:00`);
  const faltan = Math.round((mediodia(dia) - mediodia(hoy)) / 864e5);
  const semana = new Intl.DateTimeFormat('es-AR', {
    timeZone: 'America/Argentina/Buenos_Aires', weekday: 'long' }).format(mediodia(dia));
  const fecha = `${semana} ${Number(dia.slice(8, 10))}/${Number(dia.slice(5, 7))}`;
  const cuando = faltan === 0 ? `hoy, ${fecha}` : faltan === 1 ? `mañana, ${fecha}` : `el ${fecha}`;
  return visita.length > 10 ? `${cuando} a las ${visita.slice(11, 16)}` : cuando;
}

/* Las cinco variables de la plantilla, en orden: quién, contacto, cuándo,
   qué auto viene a ver y el detalle de la charla. */
function quienYContacto(chat, nombre = null) {
  const suyo = limpio(nombre || (chat.nombre === '-' ? '' : chat.nombre), 60, '');
  let quien = suyo || 'un cliente';
  let contacto = `+${String(chat.externo_id ?? '').replace(/\D/g, '')}`;
  if (chat.canal === 'instagram') {
    const usuario = limpio(chat.nombre, 60, '');
    quien = suyo && suyo !== usuario ? suyo : usuario ? `@${usuario}` : 'un cliente';
    contacto = usuario ? `Instagram @${usuario}` : 'Instagram';
  } else if (chat.canal === 'messenger') {
    contacto = 'Facebook Messenger';
  }
  return [quien, contacto];
}

export function partesDelAviso({ chat, nombre = null, visita, hoy, auto = null, detalle = null }) {
  const [quien, contacto] = quienYContacto(chat, nombre);
  return [quien, contacto, cuandoViene(visita, hoy), limpio(auto, 80, 'auto'),
    limpio(detalle, 500, '').replace(/[.\s]+$/, '') || 'sin más datos'];
}

/* El resumen de la charla más lo que falta hacer. El resumen se acorta para que
   la nota entre siempre. */
export function conNota(resumen, nota) {
  return [limpio(resumen, 300, '').replace(/[.\s]+$/, ''), nota].filter(Boolean).join('. ');
}

/* Con qué plantillas se intenta, en orden. "aviso_visita_equipo" dice "confirmó que
   viene"; si está a confirmar o no quedó claro va con "visita_agendada", que no lo
   afirma. Esa también es el respaldo si la primera falla. */
export function intentosDelAviso(partes, neutra = false) {
  const [quien, contacto, cuando, auto, detalle] = partes;
  const agendada = { plantilla: 'visita_agendada',
    valores: [neutra ? `${cuando}, sin confirmar` : cuando, `${quien} (${contacto})`, auto, detalle] };
  return neutra ? [agendada] : [{ plantilla: PLANTILLA_AVISO, valores: partes }, agendada];
}

/* LA DIFERENCIA SÓLO SI LA DIJIMOS NOSOTROS: el número tiene que estar escrito en
   un mensaje nuestro ("8.500", "8500" u "8 mil"). Si no está, no va. */
export function conDiferencia(detalle, usd, nuestros) {
  const base = String(detalle ?? '').trim().replace(/[.\s]+$/, '');
  const n = Number(usd);
  if (!Number.isInteger(n) || n <= 0) return base;
  const dicho = (nuestros ?? []).some((t) => {
    const s = String(t ?? '').replace(/(\d)[.,](\d{3})(?!\d)/g, '$1$2');
    return new RegExp(`(^|\\D)${n}(\\D|$)`).test(s)
      || (n % 1000 === 0 && new RegExp(`(^|\\D)${n / 1000} ?(mil|k)\\b`, 'i').test(s));
  });
  if (!dicho) return base;
  const monto = String(n).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return [base, `Le pasamos: pone USD ${monto} de diferencia`].filter(Boolean).join('. ');
}

/* LO QUE EL BOT NO SABE (Maxi, 28/12: "no le digas nada al cliente... me mandás un
   WhatsApp a mí", con el formato de Manna Motors). */
export const PLANTILLA_CONSULTA = 'consulta_equipo';

export function partesDeLaConsulta({ chat, pregunta, auto = null }) {
  const [quien, contacto] = quienYContacto(chat);
  return [quien, contacto, limpio(String(pregunta ?? '').replace(/"/g, "'"), 500, 'una consulta'),
    limpio(auto, 80, 'auto que consultó')];
}

/* Cuando no sabe algo, ni promete averiguarlo ni rellena con un saludo. */
const PROMESA = /\b(te (lo |la )?(confirmo|averiguo|chequeo|consulto|aviso)|(lo|la) (consulto|averiguo|chequeo|pregunto|confirmo|verifico)|ya te (digo|confirmo)|d[eé]jame (que )?(lo |la )?(averig|consult|cheque|pregunt|confirm|verific)\w*)/i;
const SOLO_SALUDO = /^\s*(hola|buenas|buen d[ií]a)( \p{L}+){0,2}[\s,!]*(c[oó]mo (est[aá]s|and[aá]s|va)|qu[eé] tal)?[\s,.!?]*$/iu;

export function sinPromesas(partes) {
  const quedan = partes.map((t) => String(t).split(/(?<=[.!?])\s+/).filter((o) => !PROMESA.test(o)).join(' ').trim())
    .filter(Boolean);
  return quedan.every((t) => SOLO_SALUDO.test(t)) ? [] : quedan;
}

/* CUÁNDO EL AVISO SALE EN EL MOMENTO: visita firme, de hoy, o de mañana anotada cuando
   el aviso del día anterior (14 h de Buenos Aires) ya salió. */
export function avisaAlMomento(visita, aConfirmar, ahora = Date.now()) {
  const enBsAs = (ms) => new Date(ms - 3 * 3600 * 1000);
  const dia = (ms) => enBsAs(ms).toISOString().slice(0, 10);
  const cuando = String(visita).slice(0, 10);
  return !aConfirmar || cuando === dia(ahora)
    || (cuando === dia(ahora + 24 * 3600 * 1000) && enBsAs(ahora).getUTCHours() >= 14);
}

/* LA CONFIRMACIÓN ES LA RESPUESTA DEL CLIENTE (Maxi, 1/1: "la confirmación se da cuando el
   cliente me confirma el día anterior. Mandamos el mensaje y si contesta me mandás el
   mensaje; si no contesta es porque no viene"). */
const diaBsAs = (ms) => new Date(ms - 3 * 3600 * 1000).toISOString().slice(0, 10);
const UN_DIA = 24 * 3600 * 1000;

/* ¿Un aviso de ahora puede decir "confirmó que viene"? Sólo con día y hora cerrados, y para
   hoy o mañana (Maxi, 2/1: un "a confirmar" de hoy salía como confirmado). */
export function esConfirmacion(visita, aConfirmar, ahora = Date.now()) {
  const dia = String(visita).slice(0, 10);
  return !aConfirmar && (dia === diaBsAs(ahora) || dia === diaBsAs(ahora + UN_DIA));
}

/* La visita de este chat que espera respuesta: ya se le mandó la confirmación y no se avisó.
   Sin confirmación mandada no hay nada que contestar (un "sí" a otra cosa no cuenta). */
export function visitaPorConfirmar(agenda, chatId, ahora = Date.now()) {
  const hoy = diaBsAs(ahora);
  return (agenda ?? []).find((v) => v.chat === chatId && Boolean(v.confirmacion)
    && !v.avisoConfirmada && String(v.visita).slice(0, 10) >= hoy) ?? null;
}

/* Vale lo que escriba después de la confirmación. En UTC, como en D1. */
export function valeDesde(confirmacion) {
  return new Date(confirmacion).toISOString().slice(0, 19).replace('T', ' ');
}

/* SÓLO SI LO DIJO (Maxi, 2/1: avisó que uno que quiere vender su X5 venía a las 12 por una
   RAM; nunca dijo que venía). La IA tiene que copiar la frase del cliente, y acá se mira que
   esté escrita y que hable de venir o de un día u hora. */
const plano = (s) => String(s ?? '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  .replace(/[^a-z0-9]+/g, ' ').trim();
const HABLA_DE_VENIR = /\b(voy|vamos|vengo|venimos|paso|pasamos|pasar|pasare|ire|iremos|llego|llegamos|llegare|me acerco|nos acercamos|estoy yendo|estamos yendo|salgo para|nos vemos|estare|hoy|manana|lunes|martes|miercoles|jueves|viernes|sabado|domingo|mediodia|a la tarde)\b|\ba las \d|\b\d{1,2} ?(hs|h)\b/;
const ES_OTRA_COSA = /vacacion|\b(paso|mando|envio|pasar|mandar) .{0,20}(foto|video|dato|cedula)/;

export function dijoQueViene(frase, mensajes) {
  const f = plano(frase);
  if (!f || !HABLA_DE_VENIR.test(f) || ES_OTRA_COSA.test(f)) return false;
  return (mensajes ?? []).some((m) => m.direccion === 'entrante' && ` ${plano(m.texto)} `.includes(` ${f} `));
}

/* La hora que la IA da por cerrada tiene que estar escrita en la charla (salió "12:00" sin
   que nadie la dijera). */
export function horaEscrita(hora, mensajes) {
  const h = Number(String(hora).slice(0, 2));
  if (!(h > 0)) return false;
  const n = h > 12 ? `(?:${h}|${h - 12})` : `0?${h}`;
  const dicha = new RegExp(`\\b(?:a las|las|tipo) ${n}\\b|\\b${n} ?(?:hs|h|am|pm)\\b|\\b${n} (?:00|15|30|45)\\b|^${n}$`);
  return (mensajes ?? []).some((m) => {
    const t = plano(m.texto);
    return dicha.test(t) || (h === 12 && t.includes('mediodia'));
  });
}

/* El auto, sólo si se nombró en la charla: nunca uno que elija la IA. */
export function autoQueNombro(elegido, autos, mensajes) {
  const auto = (autos ?? []).find((a) => plano(a.modelo) && ` ${plano(elegido)} `.includes(` ${plano(a.modelo)} `));
  if (!auto) return null;
  const texto = (mensajes ?? []).map((m) => m.texto ?? '').join(' ');
  const unicoDeSuMarca = autos.filter((a) => plano(a.marca) === plano(auto.marca)).length === 1;
  return nombraAuto(texto, auto) || (unicoDeSuMarca && ` ${plano(texto)} `.includes(` ${plano(auto.marca)} `))
    ? String(elegido).slice(0, 80) : null;
}

/* Llegó un mensaje del cliente: si con eso confirma la visita, recién ahí va el aviso.
   `manos` = { agenda, guardar, mensajes, leer, avisar }. */
export async function revisarConfirmacion(manos, chatId, ahora = Date.now()) {
  const visita = visitaPorConfirmar(await manos.agenda(), chatId, ahora);
  if (!visita) return false;
  const mensajes = await manos.mensajes(chatId);
  const desde = valeDesde(visita.confirmacion);
  const suyos = mensajes.filter((m) => m.direccion === 'entrante' && String(m.creado) >= desde);
  if (!suyos.length) return false;
  if (!(await manos.leer(visita, mensajes, desde))?.confirma) return false;
  /* Se anota antes de avisar: dos mensajes seguidos no mandan dos avisos. */
  const agenda = await manos.agenda();
  const suya = visitaPorConfirmar(agenda, chatId, ahora);
  if (!suya) return false;
  suya.avisoConfirmada = diaBsAs(ahora);
  await manos.guardar(agenda);
  const dijo = String(suyos[suyos.length - 1].texto ?? '').replace(/\s+/g, ' ').trim().slice(0, 80);
  await manos.avisar(suya, dijo ? `Contestó "${dijo}"` : 'Contestó');
  return true;
}
