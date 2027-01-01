/* ACERCAMIENTO A LAS 48 HORAS (Maxi, 22/12: "la idea es no perder esas conversaciones,
   que esos clientes no se enfríen... a las 48 horas le hacemos un acercamiento").

   Este archivo decide sólo A QUIÉN y con qué plantilla. No manda nada: lo hace
   hacerAcercamientos() en src/index.js, por la misma cola que la posventa. Esa cola
   respeta lo de siempre: si la persona contesta antes, no sale; si entra alguien del
   equipo al chat, no sale.

   Sale a quien se cumple todo esto:
   - Escribió por WhatsApp, y el chat no está perdido ni cerrado como venta.
   - La charla fue importante (lo decide quien llama).
   - Terminó sin respuesta: el último mensaje es nuestro, o es sólo un saludo de la persona.
   - Pasaron entre 48 y 96 horas desde ese último mensaje.
   - No tiene una visita agendada vigente.
   - Es de 10 a 19 hs en Buenos Aires.

   No sale a quien pidió que no le escriban, ni a quien la nota dice que el auto no se toma,
   ni a quien ya recibió este acercamiento (la lista `ya` la arma quien llama). */

const HORA = 3600 * 1000;
const DIAS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
const DESDE = 48 * HORA;
const HASTA = 96 * HORA;
const MAX_POR_VUELTA = 10;

const sinAcentos = (t) => String(t ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

/* Un saludo son una o dos palabras de saludo, nada más: "Hola, cómo estás?" sí;
   "Hola, cuánto cuesta" no. Las letras repetidas ("holaaa") cuentan como una. */
const PALABRAS_DE_SALUDO = new Set(['hola', 'holi', 'ola', 'hey', 'hi', 'hello', 'buenos', 'buenas', 'buen',
  'dia', 'dias', 'tardes', 'noches', 'como', 'estas', 'andas', 'va', 'todo', 'bien', 'que', 'tal']);
const SALUDA = new Set(['hola', 'holi', 'ola', 'hey', 'hi', 'hello', 'buenos', 'buenas', 'buen']);

const NO_ESCRIBAN = /no (me )?(escriban|escribas|escriba|molesten|molestes|manden|mandes)|no (quiero|me interesa|insistan|insistas)|no gracias|dej(en|a|ame|ar|e) de (escrib|molest|mand)|dar(me)? de baja|borr(en|ame|enme|ar) (mis )?(datos|n[uú]mero|contacto)|elimin(en|ar|enme|ame) (mis )?(datos|n[uú]mero|contacto)/i;
const NO_SE_TOMA = /no se toma|no lo tomamos|no la tomamos|no tomamos|no nos sirve|no se compra|no compramos/i;

/* Los mensajes guardan la hora en UTC con formato 'YYYY-MM-DD HH:MM:SS'. */
export function aFecha(sql) {
  return new Date(String(sql).replace(' ', 'T') + 'Z');
}

export function horaBsAs(fecha) {
  return new Date(fecha.getTime() - 3 * HORA).getUTCHours();
}

/* Sólo de 10 a 19 en Buenos Aires: a esa hora la gente contesta. */
export function enHorario(fecha) {
  const h = horaBsAs(fecha);
  return h >= 10 && h < 19;
}

export function diaDeLaCharla(fecha) {
  return DIAS[new Date(fecha.getTime() - 3 * HORA).getUTCDay()];
}

/* El primer nombre, si parece un nombre de persona (una palabra, con mayúscula inicial,
   sólo letras, 3 o más). Si no, null: entonces va la plantilla sin nombre. */
export function primerNombre(nombre) {
  const p = String(nombre ?? '').trim().split(/\s+/)[0] ?? '';
  return /^[A-ZÁÉÍÓÚÑ][a-záéíóúñü]{2,}$/.test(p) ? p : null;
}

export function esSaludo(texto) {
  const palabras = sinAcentos(texto).replace(/[^a-z\s]/g, ' ').split(/\s+/).filter(Boolean)
    .map((p) => p.replace(/(.)\1+/g, '$1'));
  return palabras.length > 0 && palabras.length <= 6
    && palabras.every((p) => PALABRAS_DE_SALUDO.has(p))
    && palabras.some((p) => SALUDA.has(p));
}

export function pideQueNoEscriban(textos) {
  return textos.some((t) => NO_ESCRIBAN.test(String(t ?? '')));
}

/* conversaciones: [{ id, canal, externo_id, nombre, humano, perdido, importante, nota,
   tieneVisitaFutura, mensajes: [{ direccion, tipo, texto, creado }] }], con los mensajes
   del más nuevo al más viejo. Devuelve a quién escribirle, con la plantilla y sus valores. */
export function elegirAcercamientos({ ahora, conversaciones, ya = [], max = MAX_POR_VUELTA }) {
  if (!enHorario(ahora)) return [];
  const salida = [];
  for (const c of conversaciones) {
    if (salida.length >= max) break;
    if (c.canal !== 'whatsapp' || c.perdido || !c.importante || c.tieneVisitaFutura) continue;
    if (ya.includes(c.id) || NO_SE_TOMA.test(String(c.nota ?? ''))) continue;
    const mensajes = c.mensajes ?? [];
    const ultimo = mensajes[0];
    if (!ultimo) continue;
    const fecha = aFecha(ultimo.creado);
    const espera = ahora.getTime() - fecha.getTime();
    if (espera < DESDE || espera >= HASTA) continue;
    const entrantes = mensajes.filter((m) => m.direccion === 'entrante');
    if (pideQueNoEscriban(entrantes.map((m) => m.texto))) continue;
    if (ultimo.direccion === 'entrante' && !(ultimo.tipo === 'texto' && esSaludo(ultimo.texto))) continue;
    const dia = diaDeLaCharla(fecha);
    const nombre = primerNombre(c.nombre);
    salida.push({
      id: c.id,
      canal: c.canal,
      externo_id: c.externo_id,
      humano: Boolean(c.humano),
      plantilla: nombre ? 'retomar_charla' : 'retomar_charla_sn',
      valores: nombre ? [nombre, dia] : [dia],
    });
  }
  return salida;
}
