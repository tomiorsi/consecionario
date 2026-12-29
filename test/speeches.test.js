/* Los speeches fijos de Maxi (26/12): cuándo salen y que ningún filtro los cambie. */
import assert from 'node:assert/strict';
import { speechFijo, SPEECHES, autosDeLosLinks, nombraAuto, LISTAS_DEL_AUTO, textosDeTransferencia, TRANSFERENCIA_APARTE, TRANSFERENCIA_PAGO, ponerTransferencia, holaSolo, nombreParaSaludar } from '../src/speeches.js';
import { limpiarIA } from '../src/filtro-ia.js';

const SITIO = 'https://www.mannaselected.com.ar';
const autos = [
  [24, 'Audi', 'A5 Sportback 2.0T', 2012, 17500], [23, 'Mercedes Benz', 'E 250 Avantgarde', 2014, 21500],
  [22, 'Lexus', 'IS 300h', 2019, 32000], [21, 'BMW', 'M240i Coupé', 2018, 50000], [17, 'BMW', '320i', 2005, 16500],
  [16, 'BMW', '325i Coupé', 2011, 25900], [6, 'Ford', 'Mustang Mach E', 2024, 64900],
].map(([id, marca, modelo, anio, precio]) => ({ id, marca, modelo, anio, precio, moneda: 'USD' }));
const linkDe = (a) => `${SITIO}/auto/auto-${a.id}`;
const saludo = { direccion: 'saliente', texto: 'Hola! Gracias por escribirnos a Manna Selected.' };
const dice = (texto) => ({ direccion: 'entrante', texto });
const pedir = (mensajes, extra = {}) => speechFijo({ canal: 'whatsapp', mensajes, autos, linkDe, ...extra });

const casos = [['Quiero info del 320i', 17], ['Quiero info del Lexus', 22], ['info del 325 i', 16], ['Precio del M240i?', 21],
  ['Hola, me interesa el A5', 24], ['quiero info del E250', 23], ['Info del Mustang', 6], ['320i', 17]];
for (const [texto, id] of casos) assert.equal(pedir([saludo, dice(texto)])?.autoId, id, texto);

const s = pedir([saludo, dice('Quiero info del 320i')]);
assert.equal(s.partes.length, 5);
assert.equal(s.partes[3], `${SITIO}/auto/auto-17`, 'el link va antes del precio');
assert.equal(s.partes[4], 'Está en USD 16.500.');
/* Desde el anuncio, con un saludo o el texto del botón. */
assert.equal(pedir([dice('Hola')], { origenAuto: 22 })?.autoId, 22);
assert.equal(pedir([dice('Info del modelo')], { origenAuto: 6 })?.autoId, 6);

/* No sale: pregunta puntual, financiación, su auto, ya contestado, otro auto, reservado, comentario. */
for (const t of ['Cuántos km tiene el 320i?', 'Info del 320i, financian?', 'Me interesa el Lexus, tengo un Golf',
  'Info de la Hilux', 'Quiero info del BMW', 'Info del 320i y del 325i', 'Gracias']) {
  assert.equal(pedir([saludo, dice(t)], { origenAuto: null }), null, t);
}
assert.equal(pedir([dice('Info de la Hilux')], { origenAuto: 17 }), null, 'nombra otro que el del anuncio');
assert.equal(pedir([dice('info 320i'), { direccion: 'saliente', texto: 'Hola!' }, dice('precio?')]), null, 'no es el primer contacto');
assert.equal(pedir([dice('info 320i')], { reservadosIds: [17] }), null, 'reservado');
assert.equal(pedir([dice('info 320i')], { canal: 'comentario' }), null);
assert.equal(pedir([{ direccion: 'saliente', texto: `${SITIO}/auto/auto-17` }, dice('info 320i')], { desdeNuevo: 1 }), null, 'ya tiene el link');

/* Ningún filtro del envío puede cambiar una palabra. */
const PIDE_FOTOS = /ten[eé]s (alguna[s]? )?fotos|mand[aá](me|nos)? (unas |las |algunas )?fotos|pas[aá](me|nos) (unas |las |algunas )?fotos|necesit\w+ (unas |las |algunas )?fotos|las que tengas/i;
for (const { id } of SPEECHES) {
  const texto = { 24: 'A5', 23: 'E250', 22: 'Lexus', 21: 'M240i', 17: '320i', 16: '325i', 6: 'Mustang' }[id];
  for (const p of pedir([dice(`info ${texto}`)]).partes) {
    assert.equal(limpiarIA(p), p, `el filtro cambia: ${p}`);
    assert.ok(!/[¿¡]|: |\{/.test(p), p);
    assert.ok(!PIDE_FOTOS.test(p), p);
  }
  assert.ok(LISTAS_DEL_AUTO[id]?.length, `sin lista: ${id}`);
}

assert.deepEqual(autosDeLosLinks([`${SITIO}/auto/bmw-320i-2005-17`, 'nada']), [17]);
assert.ok(nombraAuto('Qué bueno que te interesó el Lexus.', autos[2]));
assert.ok(nombraAuto('El Mercedes-Benz E 250 Avantgarde', autos[1]));
assert.ok(!nombraAuto('Está en excelente estado', autos[2]));
/* La transferencia (28/12): la cuenta sale bien, ningún filtro la cambia y el código nunca llega al cliente. */
const transferencia = textosDeTransferencia({ precio: 18900, moneda: 'USD' });
assert.ok(transferencia[0].startsWith('Sobre USD 18.900, el 8% da alrededor de USD 1.512. '), transferencia[0]);
for (const t of [...transferencia, TRANSFERENCIA_APARTE]) {
  assert.equal(limpiarIA(t), t, 'el filtro no la cambia');
  assert.ok(!/posnet|tarjeta|[:¿¡]/.test(t), t);
}
assert.equal(ponerTransferencia(['Hola, cómo estás?'], autos[0]), null);
assert.deepEqual(ponerTransferencia(['[TRANSFERENCIA]'], { precio: 18900 }), transferencia);
assert.deepEqual(ponerTransferencia(['Sí, qué auto tenés?', '[transferencia]'], { precio: 18900 }), ['Sí, qué auto tenés?', ...transferencia]);
assert.deepEqual(ponerTransferencia(['[TRANSFERENCIA_APARTE]'], null), [TRANSFERENCIA_APARTE]);
assert.deepEqual(ponerTransferencia(['[TRANSFERENCIA]'], null), ['Qué auto estás buscando?']);
/* Preguntar por la transferencia no dispara el speech de presentación. */
assert.equal(pedir([saludo, dice('Cuánto sale la transferencia del 320i?')]), null);
/* Cómo se paga la transferencia: la frase de Maxi, y la pregunta por tarjeta no dispara el speech. */
assert.equal(limpiarIA(TRANSFERENCIA_PAGO), TRANSFERENCIA_PAGO);
assert.deepEqual(ponerTransferencia(['[TRANSFERENCIA_PAGO]'], null), [TRANSFERENCIA_PAGO]);
assert.deepEqual(ponerTransferencia(['[TRANSFERENCIA_APARTE]'], null), [TRANSFERENCIA_APARTE]);
assert.equal(pedir([saludo, dice('Info del 320i, aceptan tarjeta?')]), null);

/* Un hola solo (Maxi, 29/12): sin auto conocido va su frase, con el nombre sólo si es de persona. */
const holaEn = (mensajes, extra = {}) => holaSolo({ canal: 'whatsapp', mensajes, ...extra });
const llega = (texto, creado = '2026-12-29 12:00:00') => ({ direccion: 'entrante', tipo: 'texto', texto, creado });
const antes = { direccion: 'saliente', tipo: 'texto', texto: 'Está en USD 16.500.', creado: '2026-10-28 17:31:00' };
assert.equal(holaEn([llega('hola')], { nombre: 'Tomás' }), 'Hola, en qué te puedo ayudar, Tomás?');
assert.equal(holaEn([llega('Holaa, cómo estás?'), llega('Buenas tardes')]), 'Hola, en qué te puedo ayudar?');
assert.equal(holaEn([llega('hola')], { nombre: 'viajesdeloco' }), 'Hola, en qué te puedo ayudar?');
assert.equal(holaEn([llega('hola'), llega('precio?')]), null);
assert.equal(holaEn([llega('Hola, tienen la Ranger?')]), null);
assert.equal(holaEn([llega('hola')], { conOrigen: true }), null, 'primer contacto desde un anuncio: va ese auto');
assert.equal(holaEn([antes, llega('hola')], { conOrigen: true }), 'Hola, en qué te puedo ayudar?', 'vuelve otro día');
assert.equal(holaEn([{ ...antes, creado: '2026-12-29 11:00:00' }, llega('hola')]), null, 'hoy ya le escribimos');
assert.equal(holaEn([llega('hola')], { anuncioVisto: Date.parse('2026-12-29T11:59:50Z') }), null, 'llegó recién por un anuncio');
assert.equal(holaEn([{ ...llega('hola'), media_id: 'x' }]), null, 'contestó una historia');
for (const [perfil, nombre] of [['Tomi • Viajar solo', 'Tomi'], ['Flavia Pérez Carli', 'Flavia'], ['JUAN PEREZ', 'Juan'],
  ['Renner - Viajes y Turismo', ''], ['Monte De Dios', ''], ['Cosecha Lo Que Siembra', ''], ['..leo..', ''], ['schutz6075', '']]) {
  assert.equal(nombreParaSaludar(perfil), nombre, perfil);
}
assert.equal(limpiarIA('Hola, en qué te puedo ayudar, Tomás?'), 'Hola, en qué te puedo ayudar, Tomás?');
console.log('speeches OK');

/* 29/12: "se lo paso al equipo" no se dice más. Las frases aprobadas salen enteras y las
   instrucciones no vuelven a pedir que se nombre al equipo. */
import { readFileSync as leerFuente } from 'node:fs';
for (const frase of ['Ya estamos con tu auto. Tenés fotos? Las que tengas.', 'Gracias por las fotos. Ya estamos con tu auto.',
  'Soy Claudio, un asistente con inteligencia artificial de Manna Selected. Si querés hablar con una persona, decime.',
  'Soy Claudio, el asistente de Manna Selected.']) assert.equal(limpiarIA(frase), frase);
const ordenes = leerFuente(new URL('../src/instrucciones.js', import.meta.url), 'utf8');
for (const orden of ['se lo pasás al equipo', 'se lo pasaste al equipo', 'a alguien del equipo cuando quiera', 'LE PASÁS TODO AL EQUIPO'])
  assert.ok(!ordenes.includes(orden), `las instrucciones vuelven a pedir nombrar al equipo: ${orden}`);
