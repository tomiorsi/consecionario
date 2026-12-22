/* TESTS DEL ACERCAMIENTO A LAS 48 HORAS. Corre con `node test/acercamientos.test.js`.
   Si algo falla, el proceso termina con error y no se publica. Los datos son de prueba. */
import assert from 'node:assert/strict';
import {
  elegirAcercamientos, primerNombre, diaDeLaCharla, esSaludo, pideQueNoEscriban, enHorario,
} from '../src/acercamientos.js';
import { PLANTILLAS, textoDe } from '../src/plantillas.js';

// Martes 22/12/2026, 11:40 en Buenos Aires.
const AHORA = new Date('2026-12-22T14:40:00Z');
// Sábado 19/12, 19:28 en Buenos Aires: último mensaje nuestro, sin respuesta (64 horas antes).
const SABADO = '2026-12-19 22:28:30';

const charla = (cambios = {}) => ({
  id: 1,
  canal: 'whatsapp',
  externo_id: '5491100000000',
  nombre: 'Lucía Prueba',
  humano: 1,
  perdido: 0,
  importante: true,
  tieneVisitaFutura: false,
  nota: 'Para tasar (permuta): auto de prueba. Fotos: faltan',
  mensajes: [{ id: 50, direccion: 'saliente', tipo: 'audio', texto: '[audio]', creado: SABADO }],
  ...cambios,
});

const elegir = (conversaciones, extra = {}) => elegirAcercamientos({ ahora: AHORA, conversaciones, ...extra });

let ok = 0;
let total = 0;
function prueba(nombre, fn) {
  total++;
  try {
    fn();
    ok++;
  } catch (e) {
    console.log(`FALLA: ${nombre}\n  ${e.message}`);
    process.exitCode = 1;
  }
}

prueba('sale a la charla sin respuesta de 64 horas, con nombre y día', () => {
  const r = elegir([charla()]);
  assert.equal(r.length, 1);
  assert.equal(r[0].plantilla, 'retomar_charla');
  assert.deepEqual(r[0].valores, ['Lucía', 'sábado']);
  assert.equal(r[0].humano, true);
});

prueba('el texto que sale es el aprobado, con nombre y con día', () => {
  assert.equal(
    textoDe('retomar_charla', ['Lucía', 'sábado']),
    'Hola Lucía, cómo estás? Quería retomar la charla que tuvimos el sábado.',
  );
  assert.equal(
    textoDe('retomar_charla_sn', ['sábado']),
    'Hola, cómo estás? Quería retomar la charla que tuvimos el sábado.',
  );
});

prueba('las plantillas nuevas: MARKETING, sin ¿ ni ¡, y una muestra por variable', () => {
  for (const nombre of ['retomar_charla', 'retomar_charla_sn']) {
    const p = PLANTILLAS.find((x) => x.nombre === nombre);
    assert.ok(p, `falta la plantilla ${nombre}`);
    assert.equal(p.categoria, 'MARKETING');
    assert.ok(!/[¿¡]/.test(p.texto), `${nombre} tiene signo de apertura`);
    const variables = new Set(p.texto.match(/\{\{\d+\}\}/g));
    assert.equal(variables.size, p.ejemplo.length, `${nombre}: variables y ejemplos no coinciden`);
  }
});

prueba('no sale antes de las 48 horas', () => {
  assert.deepEqual(elegir([charla({ mensajes: [{ id: 50, direccion: 'saliente', tipo: 'texto', texto: 'Hola', creado: '2026-12-21 14:40:00' }] })]), []);
});

prueba('no sale después de las 96 horas', () => {
  assert.deepEqual(elegir([charla({ mensajes: [{ id: 50, direccion: 'saliente', tipo: 'texto', texto: 'Hola', creado: '2026-12-18 12:00:00' }] })]), []);
});

prueba('no sale de noche aunque ya pasaron 48 horas', () => {
  const noche = new Date('2026-12-23T00:30:00Z'); // 21:30 en Buenos Aires
  const r = elegirAcercamientos({ ahora: noche, conversaciones: [charla({ mensajes: [{ id: 50, direccion: 'saliente', tipo: 'texto', texto: 'Hola', creado: '2026-12-21 00:30:00' }] })] });
  assert.deepEqual(r, []);
});

prueba('sale si lo último de la persona fue sólo un saludo', () => {
  const r = elegir([charla({ mensajes: [
    { id: 60, direccion: 'entrante', tipo: 'texto', texto: 'Hola!', creado: SABADO },
    { id: 50, direccion: 'saliente', tipo: 'texto', texto: 'Hola', creado: '2026-12-19 21:00:00' },
  ] })]);
  assert.equal(r.length, 1);
});

prueba('no sale si la persona contestó algo que no es un saludo', () => {
  assert.deepEqual(elegir([charla({ mensajes: [
    { id: 60, direccion: 'entrante', tipo: 'texto', texto: 'Me interesa, cuánto piden?', creado: SABADO },
  ] })]), []);
});

prueba('no sale si la persona pidió que no le escriban', () => {
  assert.deepEqual(elegir([charla({ mensajes: [
    { id: 60, direccion: 'entrante', tipo: 'texto', texto: 'no me escriban más', creado: '2026-12-19 21:00:00' },
    { id: 50, direccion: 'saliente', tipo: 'texto', texto: 'Hola', creado: SABADO },
  ] })]), []);
});

prueba('no sale si la nota dice que el auto no se toma', () => {
  assert.deepEqual(elegir([charla({ nota: 'Más de 150.000 km: no se toma' })]), []);
});

prueba('no sale a quien no cumple las demás condiciones', () => {
  const casos = {
    instagram: charla({ canal: 'instagram' }),
    perdido: charla({ perdido: 1 }),
    sinImportancia: charla({ importante: false }),
    visitaFutura: charla({ tieneVisitaFutura: true }),
    sinMensajes: charla({ mensajes: [] }),
  };
  for (const [motivo, c] of Object.entries(casos)) {
    assert.deepEqual(elegir([c]), [], `debería no salir: ${motivo}`);
  }
});

prueba('no sale a quien ya recibió el acercamiento', () => {
  assert.deepEqual(elegir([charla()], { ya: [1] }), []);
});

prueba('sin un nombre usable, usa la plantilla sin nombre', () => {
  for (const nombre of ['+54 9 11', 'trabajando', '']) {
    const r = elegir([charla({ nombre })]);
    assert.equal(r[0].plantilla, 'retomar_charla_sn', `nombre: "${nombre}"`);
    assert.deepEqual(r[0].valores, ['sábado']);
  }
});

prueba('no manda más de 10 por vuelta', () => {
  const muchas = Array.from({ length: 20 }, (_, i) => charla({ id: 100 + i }));
  assert.equal(elegir(muchas).length, 10);
});

prueba('primerNombre: primer nombre real, o null', () => {
  assert.equal(primerNombre('Cecilia Ejemplo'), 'Cecilia');
  assert.equal(primerNombre('Ana'), 'Ana');
  assert.equal(primerNombre('trabajando'), null);
  assert.equal(primerNombre('A Ejemplo'), null);
  assert.equal(primerNombre('+54 9 11 0000-0000'), null);
  assert.equal(primerNombre(null), null);
});

prueba('diaDeLaCharla: el día en Buenos Aires', () => {
  assert.equal(diaDeLaCharla(new Date('2026-12-19T22:28:30Z')), 'sábado');
  assert.equal(diaDeLaCharla(new Date('2026-12-20T01:00:00Z')), 'sábado'); // 22:00 del sábado en Buenos Aires
});

prueba('esSaludo: saludos sí, pedidos no', () => {
  assert.equal(esSaludo('Hola!'), true);
  assert.equal(esSaludo('holaaa'), true);
  assert.equal(esSaludo('hola cómo andas'), true);
  assert.equal(esSaludo('buen día'), true);
  assert.equal(esSaludo('Buenas tardes!'), true);
  assert.equal(esSaludo('hola, cuánto cuesta'), false);
  assert.equal(esSaludo('quiero el auto'), false);
  assert.equal(esSaludo('👋'), false);
});

prueba('pideQueNoEscriban: sólo cuando lo piden', () => {
  assert.equal(pideQueNoEscriban(['dale', 'no me escriban más']), true);
  assert.equal(pideQueNoEscriban(['cuánto cuesta?']), false);
  assert.equal(pideQueNoEscriban(['me baja el precio?']), false);
});

prueba('enHorario: de 10 a 19 en Buenos Aires', () => {
  assert.equal(enHorario(new Date('2026-12-22T13:00:00Z')), true);  // 10:00
  assert.equal(enHorario(new Date('2026-12-22T12:30:00Z')), false); // 09:30
  assert.equal(enHorario(new Date('2026-12-22T22:00:00Z')), false); // 19:00
});

console.log(`${ok}/${total} pruebas bien`);
