/* TESTS DEL RETARGETING: el filtro de bajas y que un dudoso nunca salga.
   Corre con `node test/retargeting.test.js` (y en una Mac sin Node, con
   el jsc del sistema: `jsc -m test/retargeting.test.js`). Si algo falla,
   el proceso termina con error y la publicación se frena. */
import {
  esBaja, bajaEnCharla, decidirLista, lineaValida, nombreSeguro,
  mensajePara, plantillasDeCampania, plantillaParaMeta, BOTONES, LISTAS_DE_ENVIO, leerPayload, payloadDe, botonPorTexto,
} from '../src/retargeting-reglas.js';
import { limpiarIA } from '../src/filtro-ia.js';
import { mismaPregunta } from '../src/preguntas.js';
import { correrProgramadas, repartir, pedidoDe, pedidoDeHijo } from '../src/programadas.js';

const imprimir = typeof console !== 'undefined' ? (...a) => console.log(...a) : (...a) => print(...a);
let fallas = 0, total = 0;
function ok(cond, nombre) {
  total++;
  if (!cond) { fallas++; imprimir('FALLA: ' + nombre); }
}

/* LO QUE CLAUDIO NO SUPO: la misma pregunta suma, las distintas no se mezclan. */
ok(mismaPregunta('BMW 325i: tiene techo solar?', 'BMW 325i: Tiene techo solar'), 'misma pregunta');
ok(!mismaPregunta('BMW 325i: tiene techo solar?', 'BMW M240i: tiene techo solar?'), 'otro auto, otra pregunta');
ok(!mismaPregunta('BMW 325i: tiene techo solar?', 'BMW 325i: tiene cámara trasera?'), 'otro tema, otra pregunta');

/* LO PROGRAMADO EN INSTAGRAM: a la hora, en orden, nunca dos veces. */
{
  const T = Date.parse('2026-12-17T10:00:00Z');
  const una = (o) => ({ id: o.nombre, tipo: 'STORIES', clave: `programadas/${o.nombre}.mp4`, orden: 0,
    cuando: new Date(T).toISOString(), estado: 'espera', texto: '', ...o });
  const mundo = (lista, ig) => {
    const w = { lista, avisos: [], publicados: [], estados: {}, n: 0 };
    w.h = {
      sitio: 'https://x', leer: async () => w.lista, guardar: async (l) => { w.lista = l; },
      avisar: async (t) => { w.avisos.push(t); }, borrar: async () => {}, dormir: async () => {},
      ig: ig ? (c, o) => ig(w, c, o) : async (c, o) => {
        if (c === '/me/media') return { id: `c${++w.n}` };
        if (c === '/me/media_publish') { w.publicados.push(JSON.parse(o.body).creation_id); return { id: 'm' }; }
        return { status_code: w.estados[c.slice(1).split('?')[0]] ?? 'FINISHED' };
      },
    };
    return w;
  };
  const estadoDe = (w, id) => w.lista.find((p) => p.id === id).estado;

  let w = mundo([una({ nombre: 'b', orden: 2, contenedor: 'B' }), una({ nombre: 'a', orden: 1, contenedor: 'A' }),
    una({ nombre: 'luego', cuando: new Date(T + 30 * 6e4).toISOString() }),
    una({ nombre: 'lejos', cuando: new Date(T + 5 * 36e5).toISOString() })]);
  await correrProgramadas(w.h, { ahora: T });
  ok(w.publicados.join() === 'A,B', 'publica en orden');
  ok(estadoDe(w, 'a') === 'publicada' && estadoDe(w, 'luego') === 'espera', 'la de después espera');
  ok(w.lista.find((p) => p.id === 'luego').contenedor && !w.lista.find((p) => p.id === 'lejos').contenedor, 'prepara sólo la próxima');
  await correrProgramadas(w.h, { ahora: T });
  ok(w.publicados.length === 2, 'no publica dos veces');

  w = mundo([una({ nombre: 'a', contenedor: 'A' })]); w.estados.A = 'PUBLISHED';
  await correrProgramadas(w.h, { ahora: T });
  ok(!w.publicados.length && estadoDe(w, 'a') === 'publicada', 'si ya salió, sólo se anota');

  w = mundo([una({ nombre: 'a', contenedor: 'A' })]); w.estados.A = 'EXPIRED';
  await correrProgramadas(w.h, { ahora: T });
  ok(w.publicados.join() === 'c1', 'si se venció la preparada, arma otra');

  w = mundo([una({ nombre: 'a' })], async () => { throw new Error('caído'); });
  await correrProgramadas(w.h, { ahora: T });
  ok(estadoDe(w, 'a') === 'espera' && w.lista[0].error === 'caído', 'si falla, queda para la próxima vuelta');
  await correrProgramadas(w.h, { ahora: T + 4 * 36e5 });
  ok(estadoDe(w, 'a') === 'vencida' && w.avisos.length === 1, 'a las 3 horas se da por perdida y avisa');

  w = mundo([una({ nombre: 'a' })]);
  await correrProgramadas(w.h, { ahora: T, publicar: false });
  ok(!w.publicados.length && estadoDe(w, 'a') === 'espera', 'preparar no publica');
  ok(repartir([una({ nombre: 'a', estado: 'publicada' })], T).salen.length === 0, 'lo publicado no vuelve a salir');
  ok(pedidoDe(una({ nombre: 'r', tipo: 'TRIAL_REEL', texto: 'Hola' }), 'https://x').trial_params.graduation_strategy === 'MANUAL', 'reel de prueba');
  ok(!('trial_params' in pedidoDe(una({ nombre: 'h' }), 'https://x')), 'la historia no es de prueba');
  const reel = pedidoDe(una({ nombre: 'r', tipo: 'REEL', texto: 'Hola' }), 'https://x');
  ok(!('trial_params' in reel) && reel.share_to_feed && reel.caption === 'Hola', 'el reel común va a todos');
  ok(pedidoDe(una({ nombre: 'f', tipo: 'FOTO', clave: 'programadas/f.jpg' }), 'https://x').image_url === 'https://x/fotos/programadas/f.jpg', 'la foto');
  ok(pedidoDeHijo('a.mp4', 'https://x').media_type === 'VIDEO' && pedidoDeHijo('a.jpg', 'https://x').image_url, 'adentro del carrusel, foto o video');

  /* El carrusel: cada archivo en orden, después el que los junta, y uno solo publicado. */
  const car = (pedidos, malo) => async (w2, c, o) => {
    if (c === '/me/media') { pedidos.push(JSON.parse(o.body)); return { id: `c${++w2.n}` }; }
    if (c === '/me/media_publish') { w2.publicados.push(JSON.parse(o.body).creation_id); return { id: 'm' }; }
    return { status_code: c.startsWith(`/${malo}?`) ? 'ERROR' : 'FINISHED' };
  };
  const carrusel = () => una({ nombre: 'k', tipo: 'CARRUSEL', texto: 'Copy', claves: ['k-1.jpg', 'k-2.mp4', 'k-3.jpg'] });
  let ped = [];
  w = mundo([carrusel()], car(ped));
  let borradas = null; w.h.borrar = async (x) => { borradas = x; };
  await correrProgramadas(w.h, { ahora: T });
  ok(ped.length === 4 && ped[0].image_url.endsWith('k-1.jpg') && ped[1].video_url.endsWith('k-2.mp4')
    && ped[3].media_type === 'CAROUSEL' && ped[3].children.join() === 'c1,c2,c3' && ped[3].caption === 'Copy', 'carrusel en orden');
  ok(w.publicados.join() === 'c4' && borradas.length === 3, 'sale un solo carrusel y se limpian sus archivos');
  await correrProgramadas(w.h, { ahora: T });
  ok(w.publicados.length === 1, 'el carrusel no sale dos veces');
  ped = [];
  w = mundo([carrusel()], car(ped, 'c2'));
  await correrProgramadas(w.h, { ahora: T });
  ok(!w.publicados.length && ped.length === 3 && /La 2 del carrusel/.test(w.lista[0].error), 'si una falla, no sale incompleto');
}

/* ── 1. El filtro de bajas ── */
const bajas = [
  'no me escriban más', 'NO ME ESCRIBAN', 'No me molesten por favor', 'no me molestes',
  'Bastaaaa', 'basta!!', 'dejá de escribirme', 'deja de escribirme', 'dejen de mandarme mensajes',
  'borrame de la lista', 'Bórrenme', 'no me interesa más', 'Ya no me interesa', 'esto es spam',
  'SPAM', 'te voy a denunciar', 'Denuncia', 'te voy a bloquear', 'los bloqueo', 'no me contacten',
  'no quiero que me escriban', 'sacame de esta lista', 'dame de baja', 'STOP', 'no vuelvan a escribirme',
  'No me jodan más', 'nO mE eScRiBaN', 'no me escriban mas!!!', 'Dejá de molestar',
];
for (const t of bajas) ok(esBaja(t), `baja: «${t}»`);

const noBajas = [
  'Hola, me interesa el 325', 'cuánto sale?', 'tengo un auto para entregar', 'me interesa',
  'no me cierra el precio', 'no puedo esta semana, te escribo el lunes', 'basado en lo que me dijiste',
  'no me interesa el sedán, el coupé sí', 'lo puedo ver el sábado?', 'gracias!', 'escribime mañana',
  'no tengo auto para entregar', 'está bloqueado el baúl?',
];
for (const t of noBajas) ok(!esBaja(t), `no es baja: «${t}»`);

/* Sólo cuenta lo que escribió la persona, no lo nuestro. */
ok(!bajaEnCharla([{ direccion: 'saliente', texto: 'Si no te interesa más, avisame y no te escribimos' }]),
  'lo que escribimos nosotros no es una baja');
ok(bajaEnCharla([{ direccion: 'entrante', texto: 'hola' }, { direccion: 'entrante', texto: 'basta de mensajes' }]),
  'una baja en el medio de la charla cuenta');

/* ── 2. Dudoso nunca se envía ── */
const iaBuena = { es_este_auto: 'si', consulto_similar: false, decision: 'escribir', lista: 'precio',
  motivo: 'Pidió rebaja', linea: 'y el número no te cerraba', confianza: 0.95 };
const base = { canal: 'whatsapp', ultimo: new Date(Date.now() - 30 * 864e5).toISOString() };

const casosDudosos = [
  ['confianza baja', { ...base, ia: { ...iaBuena, confianza: 0.79 } }],
  ['confianza sin número', { ...base, ia: { ...iaBuena, confianza: undefined } }],
  ['la IA dice dudoso', { ...base, ia: { ...iaBuena, decision: 'dudoso' } }],
  ['solo Instagram', { ...base, canal: 'instagram', ia: iaBuena }],
  ['solo Messenger', { ...base, canal: 'messenger', ia: iaBuena }],
  ['más de 12 meses', { ...base, ultimo: new Date(Date.now() - 400 * 864e5).toISOString(), ia: iaBuena }],
  ['no se sabe qué auto', { ...base, ia: { ...iaBuena, es_este_auto: 'no_seguro' } }],
  ['sin IA', { ...base, ia: null }],
  ['línea con monto', { ...base, ia: { ...iaBuena, linea: 'y los USD 25.000 que ofreciste' } }],
  ['línea muy larga', { ...base, ia: { ...iaBuena, linea: 'y de todo lo que charlamos sobre el auto, la permuta y la visita' } }],
];
for (const [nombre, entrada] of casosDudosos) {
  const d = decidirLista(entrada);
  ok(d && d.lista === 'dudoso', `dudoso: ${nombre} (salió ${d?.lista})`);
  ok(d && !LISTAS_DE_ENVIO.includes(d.lista), `dudoso no está en una lista de envío: ${nombre}`);
}

/* Lo que bloquea gana siempre, aunque la IA diga "escribir". */
const bloqueos = [
  ['baja', { ...base, ia: iaBuena, baja: { frase: 'basta' } }],
  ['no contactar', { ...base, ia: iaBuena, noContactar: true }],
  ['equipo', { ...base, ia: iaBuena, esEquipo: true }],
  ['marketing reciente', { ...base, ia: iaBuena, marketingReciente: true }],
  ['la IA dice no', { ...base, ia: { ...iaBuena, decision: 'no_escribir', motivo_no_escribir: 'ya_compro' } }],
];
for (const [nombre, entrada] of bloqueos) {
  const d = decidirLista(entrada);
  ok(d && d.lista === 'no_escribir', `no escribir: ${nombre} (salió ${d?.lista})`);
}

/* El caso bueno sí entra a su lista. */
ok(decidirLista({ ...base, ia: iaBuena }).lista === 'precio', 'caso bueno va a precio');
ok(decidirLista({ ...base, ia: { ...iaBuena, lista: 'resto', linea: '' } }).lista === 'resto', 'resto no necesita línea');
ok(decidirLista({ ...base, ia: { ...iaBuena, es_este_auto: 'no', consulto_similar: false } }) === null,
  'si no consultó por este ni por otro 325, no entra');
ok(decidirLista({ ...base, ia: { ...iaBuena, es_este_auto: 'no', consulto_similar: true } }).lista === 'otros',
  'consultó por un 325 vendido: lista 4');

/* ── 3. La línea y el nombre ── */
ok(lineaValida('y de coordinar una visita'), 'línea buena');
ok(!lineaValida('de coordinar una visita'), 'línea sin "y"');
ok(!lineaValida('y te ofrecí 25.900'), 'línea con número');
ok(nombreSeguro('martín') === 'Martín', 'nombre normal');
ok(nombreSeguro('catainaki_ok') === null, 'usuario no es nombre');
ok(nombreSeguro('🔥Juan') === null, 'nombre con emoji no');
ok(nombreSeguro('Juan Pablo') === null, 'nombre compuesto no se arriesga');

/* ── 4. Las plantillas y el mensaje armado ── */
const camp = { prefijo: 'retarget_325i', auto_titulo: 'BMW 325i Coupé 2011', precio_texto: 'USD 25.900',
  destacado: 'Seis cilindros, 68.000 km, original de fábrica y con historial de services.' };
const pls = plantillasDeCampania(camp);
ok(pls.length === 7, 'seis de texto y una de video');
const pv = pls.find((p) => p.tipo === 'video');
ok(pv && pv.texto === 'Te mando un video' && pv.nombre === 'retarget_325i_video', 'la del video dice "Te mando un video"');
for (const p of pls.filter((x) => x.tipo !== 'video')) ok(!/video/i.test(p.texto), `el texto no habla del video: ${p.nombre}`);
const meta = plantillaParaMeta(pls[0], 'H');
ok(!meta.components.some((x) => x.type === 'HEADER') && meta.components.some((x) => x.type === 'BUTTONS'), 'el de texto: botones y sin video');
const metaV = plantillaParaMeta(pv, 'H');
ok(metaV.components[0].format === 'VIDEO' && !metaV.components.some((x) => x.type === 'BUTTONS'), 'el de video: video y sin botones');
for (const p of pls) {
  ok(!/[¿¡]/.test(p.texto), `sin signos de apertura: ${p.nombre}`);
  ok(!/^\{\{|\}\}$/.test(p.texto.trim()), `no empieza ni termina con variable: ${p.nombre}`);
  ok(p.texto.length <= 1024, `cuerpo dentro del límite: ${p.nombre}`);
}
ok(BOTONES.every((b) => b.texto.length <= 25), 'botones de hasta 25 caracteres');
const m1 = mensajePara(camp, { lista: 'precio', nombre_saludo: 'martín', linea: 'y el número no te cerraba' });
ok(m1.texto.startsWith('Hola Martín, cómo estás?') && m1.plantilla === 'retarget_325i_precio', 'mensaje con nombre');
const m2 = mensajePara(camp, { lista: 'charla_caida', nombre_saludo: null, linea: 'y de coordinar una visita' });
ok(m2.texto.startsWith('Hola, te hablo de Manna Selected') && m2.plantilla === 'retarget_325i_charla_sn', 'mensaje sin nombre');
ok(mensajePara(camp, { lista: 'dudoso' }).texto === null, 'un dudoso no tiene mensaje armado');
ok(mensajePara(camp, { lista: 'otros' }).texto === null, 'la lista 4 no tiene mensaje hasta activarla');

/* La campaña como viene de la base (con `titulo`) arma bien el texto. */
const deBase = { prefijo: 'retarget_325i', titulo: 'BMW 325i Coupé 2011', precio_texto: 'USD 25.900', destacado: camp.destacado };
const m3 = mensajePara(deBase, { lista: 'precio', nombre_saludo: 'cristian', linea: 'y de tu auto como parte de pago' });
ok(m3.texto && m3.texto.includes('del BMW 325i Coupé 2011') && !/undefined|null/.test(m3.texto), 'campaña de la base: el auto aparece');
for (const p of plantillasDeCampania(deBase)) ok(!/undefined|null/.test(p.texto), `sin undefined: ${p.nombre}`);
ok(plantillasDeCampania({ prefijo: 'x', precio_texto: 'USD 1' }).length === 0, 'sin auto no hay plantillas');

/* ── 5. Botones ── */
ok(leerPayload(payloadDe(3, 'baja'))?.boton === 'baja', 'payload de baja');
ok(leerPayload('cualquier cosa') === null, 'payload ajeno');
ok(botonPorTexto('No me interesa') === 'baja', 'botón por texto');

/* ── Filtro del bot: los mensajes reales que salieron mal (Maxi, 1/12) ── */
const filtro = [
  ['Apenas tengamos la diferencia te la pasamos. Que tengas buenas noches!', 'Apenas tengamos la diferencia te la pasamos.'],
  ['Hola, buenas tardes! Cómo estás?', 'Hola! Cómo estás?'],
  ['Sí, la podemos tomar como permuta. Tenés fotos? Las que tengas!', 'Sí, la podemos tomar como permuta. Tenés fotos? Las que tengas!'],
  ['Le pasamos todo al equipo y enseguida charlamos.', 'Con esto ya tenemos todo.'],
  ['Hola Sergio, cómo estás? Está muy cuidado, con 60.000 km reales y una preparación hecha con criterio en un taller especializado. Es de esos autos que hay que ver en persona, si querés venir a verlo avisanos y te esperamos.', 'Hola Sergio, cómo estás? Está muy cuidado, con 60.000 km reales.'],
  ['Tiene los repuestos originales y todas las facturas de las mejoras.', 'Tiene los repuestos originales y casi todas las facturas de las mejoras.'],
  ['Tiene casi todas las facturas.', 'Tiene casi todas las facturas.'],
  ['Es ese: 480 CV', 'Es ese, 480 CV'],
  ['Te esperamos a las 10:30', 'Te esperamos a las 10:30'],
  ['Hola Sergio, cómo estás? Está impecable, tiene 60.000 km reales. Muy cuidado, el dueño anterior es un fanático de BMW.', 'Hola Sergio, cómo estás? Está impecable, tiene 60.000 km reales. Muy cuidado, el dueño anterior es un fanático de BMW.'],
  ['Te gustaría venir a verlo?', 'Te gustaría venir a verlo?'],
  ['Hola José, cómo estás? Qué bueno que te interesó la GLA.', 'Hola José, cómo estás? Qué bueno que te interesó la GLA.'],
  ['Es 2018, tiene 125.000 km y todos los services oficiales. Está impecable.', 'Es 2018, tiene 125.000 km y todos los services oficiales. Está impecable.'],
  ['La estás evaluando para compra directa o tenés un vehículo para entregar?', 'La estás evaluando para compra directa o tenés un vehículo para entregar?'],
  ['Querés venir a verla?', 'Querés venir a verla?'],
  ['Acá te dejo un link para que veas más fotos y un poco más de info', ''],
  ['Hola José, cómo estás? Ahora no tenemos ningún A5.', 'Hola José, cómo estás? Ahora no tenemos ningún A5.'],
  ['Apenas entre uno, quedate tranquilo que te avisamos. Nos vamos a poner en campaña.', 'Apenas entre uno, quedate tranquilo que te avisamos. Nos vamos a poner en campaña.'],
  ['Es 2011, tiene 68.000 km reales, motor seis cilindros y tracción trasera. Está original de fábrica, sin modificaciones. El dueño anterior es un coleccionista de autos.', 'Es 2011, tiene 68.000 km reales, motor seis cilindros y tracción trasera. Está original de fábrica, sin modificaciones. El dueño anterior es un coleccionista de autos.'],
  ['Lo ideal es que vengas a ver la GLA y traigas tu Golf, así te pasamos una diferencia 100% correcta. Querés venir a verla?', 'Lo ideal es que vengas a ver la GLA y traigas tu Golf, así te pasamos una diferencia 100% correcta. Querés venir a verla?'],
  ['Lo ideal es que vengas a ver la GLA y traigas tu Golf, así lo vemos también. Querés venir a verla?', 'Lo ideal es que vengas a ver la GLA y traigas tu Golf, así lo vemos también. Querés venir a verla?'],
  ['Qué año es el Golf?', 'Qué año es el Golf?'],
  ['Y cuántos km tiene?', 'Y cuántos km tiene?'],
  ['Tenés fotos para pasarme? Pasame las que tengas!', 'Tenés fotos para pasarme? Pasame las que tengas!'],
  ['Lo ideal siempre es que vengas a ver la GLA y traigas tu Golf, así lo vemos juntos y la diferencia es más exacta. Pero pasame lo que tengas, que te paso la mejor diferencia que te puedo hacer.', 'Lo ideal siempre es que vengas a ver la GLA y traigas tu Golf, así lo vemos juntos y la diferencia es más exacta. Pero pasame lo que tengas, que te paso la mejor diferencia que te puedo hacer.'],
  ['Perfecto, pasame la versión, el año y los km y unas fotos por afuera y por adentro, así te pasamos la diferencia lo más aproximada posible.', 'Perfecto, pasame la versión, el año y los km y unas fotos por afuera y por adentro, así te pasamos la diferencia lo más aproximada posible.'],
  ['Es 2018, tiene 125.000 km y todos los services oficiales. Está impecable. Conocemos al dueño anterior, sabemos cómo la cuidó.', 'Es 2018, tiene 125.000 km y todos los services oficiales. Está impecable. Conocemos al dueño anterior, sabemos cómo la cuidó.'],
  ['Es 2018, tiene 60.000 km reales, motor seis cilindros turbo y tracción trasera. Está impecable. Muy cuidado, el dueño anterior es un fanático de BMW.', 'Es 2018, tiene 60.000 km reales, motor seis cilindros turbo y tracción trasera. Está impecable. Muy cuidado, el dueño anterior es un fanático de BMW.'],
  ['Es 2019, híbrido, tiene 98.000 km reales y todos los services oficiales. Está impecable.', 'Es 2019, híbrido, tiene 98.000 km reales y todos los services oficiales. Está impecable.'],
  ['Lo estás evaluando para compra directa o tenés un vehículo para entregar?', 'Lo estás evaluando para compra directa o tenés un vehículo para entregar?'],
  ['Hola José, gracias por escribirnos.', 'Hola José, cómo estás?'],
  ['Ya la conocés en persona?', ''],
  ['Hola! Muchas gracias por escribirnos.', 'Hola, cómo estás?'],
  ['La GLA 200 es 2018 y tiene 125.000 km, con todos los services oficiales.', 'La GLA 200 es 2018 y tiene 125.000 km, con todos los services oficiales.'],
  ['Hola Alejandro, cómo estás? Ya te pasamos la info del Lexus IS 300h. Igual andá preguntándonos qué te gustaría saber.', 'Hola Alejandro, cómo estás?'],
  ['Hola! Cómo estás? Contame qué te gustaría saber del Lexus y te pasamos toda la info.', 'Hola! Cómo estás?'],
  ['Hola Alejandro, cómo estás? El Lexus IS 300h es 2019 y tiene 98.000 km, con services oficiales.', 'Hola Alejandro, cómo estás? El Lexus IS 300h es 2019 y tiene 98.000 km, con services oficiales.'],
];
for (const [ent, sal] of filtro) ok(limpiarIA(ent) === sal, `filtro: «${ent}» → «${limpiarIA(ent)}»`);
for (const t of ['Lo charlamos con el equipo.', 'Se lo pasamos al equipo y te hablamos.', 'Le pasamos todo al equipo y enseguida charlamos.'])
  ok(!/equipo/i.test(limpiarIA(t)), `filtro sin equipo: «${limpiarIA(t)}»`);

/* 4/12, Carlos …6062: nunca prometer fotos sin mandarlas. */
for (const [ent, sal] of [['Ya te van a llegar las fotos.', ''], ['Sí, claro! Ya te van a llegar las fotos.', 'Sí, claro!'], ['Te llegan bien los mensajes?', 'Te llegan bien los mensajes?']])
  ok(limpiarIA(ent) === sal, `filtro fotos: «${ent}» → «${limpiarIA(ent)}»`);

/* 4/12, Pablo …2214: del papel que mandó no se opina. */
ok(limpiarIA('Con la cédula alcanza para los datos, pero necesitamos fotos de la camioneta.') === '', `filtro cédula: «${limpiarIA('Con la cédula alcanza para los datos, pero necesitamos fotos de la camioneta.')}»`);

imprimir(`${total - fallas}/${total} pruebas bien`);
if (fallas) { if (typeof process !== 'undefined') process.exit(1); else throw new Error(`${fallas} pruebas fallaron`); }
