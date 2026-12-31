/* TESTS DE IMPORTANTES (23/12): quién sale a los 7 días, quién queda y que el que
   vuelve a entrar recupere la etiqueta. Corre con `node test/importantes.test.js`. */
import { guardarImportantes, sacarSinRespuesta, estadoEtiquetas, aMs,
  vinoDelAnuncioDeConsignacion, HABLA_DE_PERMUTA } from '../src/importantes.js';

let fallas = 0, total = 0;
const ok = (cond, msg) => { total++; if (!cond) { fallas++; console.log(`✗ ${msg}`); } };
const igual = (a, b, msg) => ok(JSON.stringify(a) === JSON.stringify(b), `${msg}: ${JSON.stringify(a)}`);
const manos = (e) => ({ leer: async (c) => e[c] ?? null, guardar: async (c, v) => { e[c] = v; } });
const AHORA = Date.parse('2026-12-31T12:00:00Z');
const hace = (dias) => new Date(AHORA - dias * 864e5).toISOString();
const deD1 = (dias) => hace(dias).slice(0, 19).replace('T', ' ');

/* Entrar anota la fecha; el que ya estaba conserva la suya y el que salió se olvida. */
{
  const e = { importantes_desde: { 1: hace(3), 9: hace(5) } };
  await guardarImportantes(manos(e), [1, 2, 2], AHORA);
  igual(e.importantes, [1, 2], 'sin repetidos');
  igual(e.importantes_desde, { 1: hace(3), 2: hace(0) }, 'fechas');
}
/* El sacado que vuelve deja de estar sacado y se le puede volver a etiquetar. */
{
  const e = { importantes_sacados: [5, 6], etiquetas_puestas: ['5|Importante', '5|-Importante', '5|Visita posible', '6|-Importante'] };
  await guardarImportantes(manos(e), [5], AHORA);
  igual(e.importantes_sacados, [6], 'sale de sacados');
  igual(e.etiquetas_puestas, ['5|Visita posible', '6|-Importante'], 'se vuelve a etiquetar');
}
/* Los 7 días. */
{
  const datos = {
    1: { ultimo: deD1(8), respondio: false },  // sale
    2: { ultimo: deD1(8), respondio: true },   // lo atendieron
    3: { ultimo: deD1(1), respondio: false },  // escribió ayer
    4: { ultimo: deD1(8), respondio: false },  // entró hace 6 días
    5: { ultimo: deD1(20), respondio: false }, // sin fecha: empieza hoy
    6: null,                                   // chat borrado
  };
  const e = { importantes: [1, 2, 3, 4, 5, 6],
    importantes_desde: { 1: hace(8), 2: hace(8), 3: hace(8), 4: hace(6), 6: hace(8) } };
  igual(await sacarSinRespuesta(manos(e), async (id) => datos[id], AHORA), [1, 6], 'salen');
  igual(e.importantes, [2, 3, 4, 5], 'quedan');
  igual(e.importantes_sacados, [1, 6], 'anotados como sacados');
  igual(e.importantes_vencidos, [1, 6], 'para sacar la etiqueta');
  ok(e.importantes_desde[5] === hace(0), 'el que no tenía fecha empieza hoy');
}
/* Si entra uno mientras se revisa, no se pierde. */
{
  const e = { importantes: [1], importantes_desde: { 1: hace(8) } };
  await sacarSinRespuesta(manos(e), async () => { e.importantes = [1, 7]; return { ultimo: deD1(8), respondio: false }; }, AHORA);
  igual(e.importantes, [7], 'el que entró queda');
}
ok(aMs('2026-12-31 12:00:00') === AHORA, 'la fecha de D1 es UTC');
ok(estadoEtiquetas(null, AHORA).cortadas, 'sin constancia: cortadas');
ok(estadoEtiquetas({ cuando: hace(1) }, AHORA).cortadas, 'un día sin avisar: cortadas');
ok(!estadoEtiquetas({ cuando: new Date(AHORA - 20 * 60e3).toISOString() }, AHORA).cortadas, '20 minutos: andando');

/* Consignación o permuta. */
const anuncio = (titulo, texto = '') => JSON.stringify({ id: '1', titulo, texto });
ok(vinoDelAnuncioDeConsignacion(anuncio('Vendé tu auto como corresponde!')), 'anuncio de consignaciones');
ok(vinoDelAnuncioDeConsignacion(anuncio('Manna', 'Dejanos tu auto en consignación')), 'consignación en el texto');
ok(!vinoDelAnuncioDeConsignacion(anuncio('BMW 320i', 'Tomamos tu usado')), 'anuncio de un auto');
ok(!vinoDelAnuncioDeConsignacion(null) && !vinoDelAnuncioDeConsignacion('roto{'), 'sin anuncio o roto');
for (const t of ['Aceptan permuta?', 'lo doy en parte de pago', 'cuánto es la diferencia', 'entrego mi Gol', 'Toman usados?']) {
  ok(HABLA_DE_PERMUTA.test(t), `es permuta: ${t}`);
}
for (const t of ['Tengo un 118i sport automático', 'Todos servicios oficiales', 'Ofrecen evaluación gratuita?', 'caja de cambios al día']) {
  ok(!HABLA_DE_PERMUTA.test(t), `no habla de permuta: ${t}`);
}

console.log(`importantes: ${total - fallas}/${total} bien`);
if (fallas) throw new Error(`${fallas} fallas`);
