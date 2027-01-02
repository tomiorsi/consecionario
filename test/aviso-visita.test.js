/* TESTS DEL AVISO DE VISITA AL EQUIPO (28/12): el texto tiene que salir como en
   Manna Motors y la diferencia sólo si la dijimos nosotros. Corre con
   `node test/aviso-visita.test.js`. Los datos son inventados. */
import { PLANTILLA_AVISO, cuandoViene, partesDelAviso, conDiferencia, conNota, intentosDelAviso, PLANTILLA_CONSULTA, partesDeLaConsulta, sinPromesas, dijoQueViene, autoQueNombro, horaEscrita, esConfirmacion, valeDesde, revisarConfirmacion, avisaAlMomento } from '../src/aviso-visita.js';
import { PLANTILLAS, textoDe } from '../src/plantillas.js';

let fallas = 0, total = 0;
const ok = (cond, msg) => { total++; if (!cond) { fallas++; console.log(`✗ ${msg}`); } };
const igual = (a, b, msg) => ok(JSON.stringify(a) === JSON.stringify(b), `${msg}: ${JSON.stringify(a)}`);
const HOY = '2026-12-28';

igual(cuandoViene('2026-12-28', HOY), 'hoy, lunes 28/12', 'hoy sin hora');
igual(cuandoViene('2026-12-29 11:00', HOY), 'mañana, martes 29/12 a las 11:00', 'mañana con hora');
igual(cuandoViene('2027-01-02 10:00', HOY), 'el sábado 2/1 a las 10:00', 'otro día');

const wa = { canal: 'whatsapp', externo_id: '5491100000000', nombre: 'Ana' };
const partes = partesDelAviso({ chat: wa, visita: '2026-12-28', hoy: HOY, auto: 'Toyota Corolla 2015', detalle: 'paga de contado.' });
igual(textoDe(PLANTILLA_AVISO, partes),
  'Hola, Ana (contacto: +5491100000000) confirmó que viene hoy, lunes 28/12 a ver el Toyota Corolla 2015. '
  + 'Detalle de la charla: paga de contado. Te aviso para que lo estén esperando.', 'como en Motors');
igual(partesDelAviso({ chat: { canal: 'whatsapp', externo_id: '5491100000000', nombre: '-' }, visita: HOY, hoy: HOY }),
  ['un cliente', '+5491100000000', 'hoy, lunes 28/12', 'auto', 'sin más datos'], 'sin nombre, auto ni detalle');
igual(partesDelAviso({ chat: { canal: 'instagram', externo_id: '1', nombre: 'ejemplo.ar' }, visita: HOY, hoy: HOY }).slice(0, 2),
  ['@ejemplo.ar', 'Instagram @ejemplo.ar'], 'instagram');
ok(partesDelAviso({ chat: wa, visita: HOY, hoy: HOY, detalle: 'una\nlínea\ty    otra' })[4] === 'una línea y otra',
  'sin saltos de línea');

const nuestro = 'Entregando el tuyo ponés USD 8.500 de diferencia.';
igual(conDiferencia('entrega su auto.', 8500, [nuestro]),
  'entrega su auto. Le pasamos: pone USD 8.500 de diferencia', 'diferencia dicha');
igual(conDiferencia('entrega su auto', 6000, ['son 6 mil arriba']),
  'entrega su auto. Le pasamos: pone USD 6.000 de diferencia', 'dicha como 6 mil');
igual(conDiferencia('entrega su auto', 9000, [nuestro]), 'entrega su auto', 'número que no dijimos');
igual(conDiferencia('entrega su auto', 850, [nuestro]), 'entrega su auto', 'no vale un pedazo de otro número');
igual(conDiferencia('paga de contado.', null, []), 'paga de contado', 'sin diferencia');

/* Lo que falta hacer va al final del detalle y entra aunque el resumen sea largo. */
igual(conNota('paga de contado.', 'Ya le mandé la confirmación'), 'paga de contado. Ya le mandé la confirmación', 'con nota');
igual(conNota('', null), '', 'sin nada');
ok(conNota('x'.repeat(900), 'escribile vos').endsWith('. escribile vos'), 'la nota no se corta');

/* A confirmar no puede decir "confirmó que viene". */
igual(intentosDelAviso(partes).map((i) => i.plantilla), [PLANTILLA_AVISO, 'visita_agendada'], 'firme, con respaldo');
const neutra = intentosDelAviso(partes, true);
igual(neutra.map((i) => i.plantilla), ['visita_agendada'], 'a confirmar, una sola');
const dicho = textoDe(neutra[0].plantilla, neutra[0].valores);
ok(dicho.includes('sin confirmar') && !dicho.includes('confirmó que viene'), 'no afirma que confirmó');

const p = PLANTILLAS.find((x) => x.nombre === PLANTILLA_AVISO);
ok(p && p.categoria === 'UTILITY' && p.ejemplo.length === 5, 'plantilla con sus cinco ejemplos');
ok(p && !/^\{\{|\}\}$/.test(p.texto), 'Meta no deja empezar ni terminar en variable');

/* La consulta que no sabe, como en Motors. */
const consulta = partesDeLaConsulta({ chat: wa, pregunta: 'Tiene techo?\nLo "mira" mucho', auto: 'Toyota Corolla 2015' });
igual(textoDe(PLANTILLA_CONSULTA, consulta),
  'Hola, hay un cliente para atender: Ana (contacto: +5491100000000) necesita a alguien del equipo por esto: '
  + 'tiene una consulta que la IA no sabe: "Tiene techo? Lo \'mira\' mucho". Respondé a este mensaje (deslizándolo) con la respuesta '
  + 'y se la paso yo. Es por el Toyota Corolla 2015. Escribile por WhatsApp o desde el panel.', 'aviso de consulta');
igual(partesDeLaConsulta({ chat: wa, pregunta: '' }).slice(2), ['una consulta', 'auto que consultó'], 'sin datos');
ok(!/^\{\{|\}\}$/.test(PLANTILLAS.find((x) => x.nombre === PLANTILLA_CONSULTA).texto), 'no empieza ni termina en variable');

/* Cuando no sabe, ni lo promete ni rellena. */
igual(sinPromesas(['Hola, cómo estás?', 'Ya te confirmo.']), [], 'saludo y promesa: nada');
igual(sinPromesas(['Lo consulto y te aviso.']), [], 'promesa sola');
igual(sinPromesas(['Hola Ana, cómo estás?']), [], 'saludo solo');
igual(sinPromesas(['Está en USD 16.500.', 'Lo del techo lo consulto.']), ['Está en USD 16.500.'], 'queda el precio');
igual(sinPromesas(['Sí, tiene Bluetooth.']), ['Sí, tiene Bluetooth.'], 'una respuesta corta no es un saludo');

/* Cuándo avisa en el momento (hora de Buenos Aires = UTC menos 3). */
const alas = (utc) => Date.parse(utc);
ok(avisaAlMomento('2026-12-31 10:00', false, alas('2026-12-28T12:00:00Z')), 'firme: avisa');
ok(avisaAlMomento('2026-12-28', true, alas('2026-12-28T12:00:00Z')), 'hoy sin confirmar: avisa');
ok(!avisaAlMomento('2026-12-29', true, alas('2026-12-28T15:00:00Z')), 'mañana antes de las 14: lo lleva el aviso del día');
ok(avisaAlMomento('2026-12-29', true, alas('2026-12-28T21:11:00Z')), 'mañana después de las 14: avisa');
ok(avisaAlMomento('2026-12-29', true, alas('2026-12-29T01:00:00Z')), 'mañana a las 22: avisa');
ok(!avisaAlMomento('2026-12-30', true, alas('2026-12-28T21:11:00Z')), 'pasado mañana: todavía no');

/* La confirmación es la respuesta del cliente (Maxi, 1/1). */
const ahora = alas('2027-01-01T20:00:00Z');
ok(esConfirmacion('2027-01-02 10:00', false, ahora), 'firme para mañana: confirma');
ok(!esConfirmacion('2027-01-01', true, ahora), 'hoy sin cerrar: no dice confirmó');
ok(esConfirmacion('2027-01-01 18:00', false, ahora), 'hoy cerrado: confirma');
ok(!esConfirmacion('2027-01-02', true, ahora), 'mañana sin cerrar: todavía no');
ok(!esConfirmacion('2027-01-05 10:00', false, ahora), 'más adelante: todavía no');
igual(valeDesde('2027-01-01T17:00:18.588Z'), '2027-01-01 17:00:18', 'vale lo que escriba después de la confirmación');

const probar = async ({ mensajes, confirma = true, visita = '2027-01-02 10:00', extra = {}, veces = 1, cuando = ahora }) => {
  let agenda = [{ chat: 7, visita, confirmacion: '2027-01-01T17:00:00.000Z', ...extra }];
  const avisos = [];
  let leidas = 0;
  const manos = {
    agenda: async () => structuredClone(agenda), guardar: async (a) => { agenda = a; },
    mensajes: async () => mensajes, leer: async () => { leidas++; return { confirma }; },
    avisar: async (v, nota) => avisos.push(nota),
  };
  for (let i = 0; i < veces; i++) await revisarConfirmacion(manos, 7, cuando);
  return { avisos, leidas, agenda };
};
const pregunta = { direccion: 'saliente', texto: 'Mañana te esperamos con el auto listo!', creado: '2027-01-01 17:00:00' };
const si = { direccion: 'entrante', texto: 'Dale, ahí estaré', creado: '2027-01-01 17:30:00' };
const vieja = { direccion: 'entrante', texto: '10.00 am', creado: '2026-12-23 23:07:00' };

let r = await probar({ mensajes: [vieja, pregunta, si] });
igual(r.avisos, ['Contestó "Dale, ahí estaré"'], 'confirma: un aviso con lo que dijo');
igual(r.agenda[0].avisoConfirmada, '2027-01-01', 'queda anotado');
r = await probar({ mensajes: [pregunta, si], veces: 2 });
igual(r.avisos.length, 1, 'no avisa dos veces');
r = await probar({ mensajes: [vieja, pregunta] });
igual([r.avisos.length, r.leidas], [0, 0], 'no contestó: no viene, no se avisa ni se lee');
r = await probar({ mensajes: [pregunta, si], confirma: false });
igual([r.avisos.length, r.agenda[0].avisoConfirmada], [0, undefined], 'contesta otra cosa: nada');
r = await probar({ mensajes: [pregunta, si], extra: { avisoConfirmada: '2027-01-01' } });
igual([r.avisos.length, r.leidas], [0, 0], 'ya avisada');
r = await probar({ mensajes: [pregunta, si], visita: '2027-01-05 10:00', extra: { confirmacion: undefined } });
igual([r.avisos.length, r.leidas], [0, 0], 'la visita es más adelante');

/* El sábado sale la confirmación del lunes: la respuesta del sábado vale. */
const sabado = alas('2027-01-02T18:00:00Z');
const delSabado = { direccion: 'entrante', texto: 'Dale, el lunes voy', creado: '2027-01-02 17:30:00' };
r = await probar({ mensajes: [delSabado], visita: '2027-01-04', cuando: sabado,
  extra: { confirmacion: '2027-01-02T17:00:18.588Z' } });
igual(r.avisos, ['Contestó "Dale, el lunes voy"'], 'lunes confirmado el sábado');
r = await probar({ mensajes: [delSabado], visita: '2027-01-04', cuando: sabado, extra: { confirmacion: undefined } });
igual(r.avisos.length, 0, 'lunes sin confirmación mandada: todavía no');
r = await probar({ mensajes: [si], visita: '2026-12-31', extra: { confirmacion: '2026-12-30T17:00:00.000Z' } });
igual([r.avisos.length, r.leidas], [0, 0], 'una visita que ya pasó');

/* Sólo si lo dijo (Maxi, 2/1): el que vende su X5 no venía, y menos por una RAM. */
const x5 = ['Tengo un bmw x5 2011', 'Nono', 'Yo estoy en flores', '20 minutis', 'Esta semana justo me voy de vacaciones', 'De una muchas gracias Maxi']
  .map((texto) => ({ direccion: 'entrante', texto }));
for (const frase of ['Yo estoy en flores', '20 minutis', 'Esta semana justo me voy de vacaciones', 'Paso hoy a las 12', null]) {
  ok(!dijoQueViene(frase, x5), `no es venir: ${frase}`);
}
const viene = [{ direccion: 'entrante', texto: 'Dale, mañana paso a las 11' }, { direccion: 'saliente', texto: 'Venís el viernes' }];
ok(dijoQueViene('mañana paso a las 11', viene), 'lo dijo con sus palabras');
ok(!dijoQueViene('Venís el viernes', viene), 'lo dijimos nosotros, no él');
ok(!dijoQueViene('Mañana te paso las fotos', [{ direccion: 'entrante', texto: 'Mañana te paso las fotos' }]), 'mandar fotos no es venir');
const enVenta = [{ marca: 'RAM', modelo: '1500 Rebel Mild-Hybrid' }, { marca: 'BMW', modelo: '325i Coupé' }, { marca: 'BMW', modelo: '320i' }];
igual(autoQueNombro('RAM 1500 Rebel Mild-Hybrid 2024', enVenta, x5), null, 'la RAM no se nombró');
igual(autoQueNombro('BMW 325i Coupé 2011', enVenta, x5), null, 'decir BMW no alcanza si hay dos');
igual(autoQueNombro('RAM 1500 Rebel Mild-Hybrid 2024', enVenta, [{ texto: 'voy a ver la RAM' }]), 'RAM 1500 Rebel Mild-Hybrid 2024', 'la nombró');
igual(autoQueNombro('BMW 325i Coupé 2011', enVenta, [{ texto: 'paso a ver el 325i' }]), 'BMW 325i Coupé 2011', 'nombró el modelo');

/* La hora cerrada tiene que estar escrita. */
ok(!horaEscrita('12:00', x5), 'nadie dijo las 12');
for (const [hora, texto] of [['11:00', 'mañana paso a las 11'], ['10:00', '10.00 am'], ['17:30', 'llego 17:30'], ['17:00', 'tipo 5 voy'], ['12:00', 'al mediodía estoy'], ['16:00', '16hs'], ['11:00', '11']]) {
  ok(horaEscrita(hora, [{ texto }]), `hora escrita: ${texto}`);
}
ok(!horaEscrita('14:00', [{ texto: 'cambiarle la nafta 2 veces por mes' }]), 'un número suelto no es la hora');

console.log(fallas ? `${fallas} fallas de ${total}` : `${total} pruebas OK`);
process.exit(fallas ? 1 : 0);
