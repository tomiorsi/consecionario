/* TESTS DE LA CONFIRMACIÓN DE VISITAS (22/12): que el texto libre y la plantilla digan
   lo mismo, que salga la plantilla del día correcto, que sin modelo diga "auto" y que
   ningún texto de cliente lleve ¿, ¡ ni dos puntos.
   Corre con `node test/confirmaciones.test.js`. Si algo falla, el proceso termina con error. */
import { pasosDeConfirmacion, PREGUNTA_HORA, esTextoDeConfirmacion } from '../src/confirmaciones.js';
import { PLANTILLAS, textoDe } from '../src/plantillas.js';

let total = 0;
let fallas = 0;
const ok = (cond, msg) => {
  total++;
  if (!cond) { fallas++; console.log(`✗ ${msg}`); }
};

const base = { cuandoEs: 'mañana', auto: 'AUTO DE PRUEBA 1', pideHora: true, escribioHace23h: false, pausa: 14000 };

/* 1. WhatsApp, mañana, con modelo, ventana cerrada, sin hora: plantilla + pregunta de hora. */
{
  const pasos = pasosDeConfirmacion({ ...base, canal: 'whatsapp' });
  ok(pasos.length === 2, `mañana con hora pendiente: dos pasos (hay ${pasos.length})`);
  ok(pasos[0].plantilla === 'visita_manana', `mañana usa visita_manana (usa ${pasos[0]?.plantilla})`);
  ok(pasos[0].valores[0] === 'AUTO DE PRUEBA 1', 'la variable es el modelo');
  ok(pasos[0].texto === 'Mañana te esperamos con el AUTO DE PRUEBA 1 listo!', `texto libre de mañana: «${pasos[0].texto}»`);
  ok(pasos[1].plantilla === 'visita_hora' && pasos[1].texto === PREGUNTA_HORA, 'la segunda parte es la pregunta de la hora');
  ok(pasos[1].espera === 14000, 'la pregunta de la hora va con la pausa entre partes');
}

/* 2. El lunes: visita_lunes, con su propio texto. */
{
  const pasos = pasosDeConfirmacion({ ...base, canal: 'whatsapp', cuandoEs: 'el lunes', pideHora: false });
  ok(pasos.length === 1 && pasos[0].plantilla === 'visita_lunes', 'el lunes usa visita_lunes');
  ok(pasos[0].texto === 'El lunes te esperamos con el AUTO DE PRUEBA 1 listo!', `texto libre del lunes: «${pasos[0].texto}»`);
}

/* 3. Sin modelo (null o vacío): "con el auto listo", como lo dictó Maxi el 17/12. */
for (const auto of [null, '', '   ']) {
  const pasos = pasosDeConfirmacion({ ...base, canal: 'whatsapp', auto, pideHora: false });
  ok(pasos[0].valores[0] === 'auto', `sin modelo (${JSON.stringify(auto)}) la variable es "auto"`);
  ok(pasos[0].texto === 'Mañana te esperamos con el auto listo!', `sin modelo: «${pasos[0].texto}»`);
}

/* 4. Sin hora pedida (ya tiene hora confirmada): sólo la confirmación. */
{
  const pasos = pasosDeConfirmacion({ ...base, canal: 'whatsapp', pideHora: false });
  ok(pasos.length === 1, `hora confirmada: un solo paso (hay ${pasos.length})`);
}

/* 5. Instagram con la ventana abierta: texto libre, sin plantillas. */
{
  const pasos = pasosDeConfirmacion({ ...base, canal: 'instagram', escribioHace23h: true });
  ok(pasos.length === 2, 'Instagram con ventana abierta: confirmación y pregunta de la hora');
  ok(pasos.every((p) => !p.plantilla), 'Instagram nunca usa plantillas');
}

/* 6. Instagram con la ventana cerrada: no sale la pregunta de la hora. */
{
  const pasos = pasosDeConfirmacion({ ...base, canal: 'instagram', escribioHace23h: false });
  ok(pasos.length === 1 && !pasos[0].plantilla, 'Instagram sin ventana: sólo texto, sin pregunta de hora');
}

/* 7. Espacios y saltos de línea en el modelo: se colapsan. */
{
  const pasos = pasosDeConfirmacion({ ...base, canal: 'whatsapp', auto: 'BMW   320i\n Turbo', pideHora: false });
  ok(pasos[0].valores[0] === 'BMW 320i Turbo', `modelo colapsado: «${pasos[0].valores[0]}»`);
}

/* 8. Lo que sale por la ventana cerrada (plantilla) y lo que sale abierta (texto libre)
      tiene que ser idéntico: si no, la charla guarda una cosa y la persona recibe otra. */
for (const cuandoEs of ['mañana', 'el lunes']) {
  for (const auto of ['AUTO DE PRUEBA 1', null]) {
    const pasos = pasosDeConfirmacion({ ...base, canal: 'whatsapp', cuandoEs, auto });
    for (const p of pasos) {
      ok(textoDe(p.plantilla, p.valores ?? []) === p.texto,
        `${p.plantilla} (${cuandoEs}, ${auto ?? 'sin modelo'}): el texto de la plantilla es el libre`);
    }
  }
}

/* 9. Cada plantilla usada existe, tiene tantos ejemplos como variables y no lleva ¿ ¡ ni dos puntos. */
for (const nombre of ['visita_manana', 'visita_lunes', 'visita_hora']) {
  const p = PLANTILLAS.find((x) => x.nombre === nombre);
  ok(Boolean(p), `la plantilla ${nombre} está en plantillas.js`);
  if (!p) continue;
  const variables = (p.texto.match(/\{\{\d+\}\}/g) || []).length;
  ok(variables === p.ejemplo.length, `${nombre}: ${variables} variables y ${p.ejemplo.length} ejemplos`);
  ok(p.categoria === 'UTILITY', `${nombre} va como UTILITY`);
  ok(!/[¿¡:]/.test(p.texto), `${nombre} no lleva ¿, ¡ ni dos puntos`);
}

/* Reconocer la confirmación cuando un envío falla (1/1). */
for (const cuandoEs of ['mañana', 'el lunes']) {
  const [primero] = pasosDeConfirmacion({ canal: 'whatsapp', cuandoEs, auto: 'BMW 325i', pideHora: true, escribioHace23h: false, pausa: 1 });
  ok(esTextoDeConfirmacion(primero.texto), `reconoce la confirmación de ${cuandoEs}`);
}
ok(!esTextoDeConfirmacion(PREGUNTA_HORA), 'la pregunta de la hora no es la confirmación');
ok(!esTextoDeConfirmacion('Dale, mañana te esperamos.'), 'otra frase no es la confirmación');

console.log(`${total - fallas}/${total} pruebas bien`);
if (fallas) process.exit(1);
