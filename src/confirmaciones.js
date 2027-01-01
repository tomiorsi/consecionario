/* LOS PASOS DE LA CONFIRMACIÓN DEL DÍA ANTERIOR (ver `confirmarVisitasDeManana`).
   Pura: no toca la base ni a Meta, así se prueba sola (test/confirmaciones.test.js).

   - Por WhatsApp va siempre la plantilla del día, con el modelo. La cola (Envios)
     manda el texto libre si la persona escribió en las últimas 23 h, y la plantilla
     si no. El texto de los dos casos es el mismo: el test lo verifica.
   - Por Instagram y Messenger no hay plantillas: sólo texto libre, y eso lo filtra
     quien llama (ventana de 23 h).
   - La pregunta de la hora va si la visita no tiene hora confirmada.
   Sin modelo, la frase es "con el auto listo" (Maxi, 17/12). */

export const PREGUNTA_HORA = 'Sabés a qué hora podés venir?';

/* Para saber si un envío que falló era la confirmación. */
export const esTextoDeConfirmacion = (t) => /^(Mañana|El lunes) te esperamos con el .+ listo!/i.test(String(t ?? ''));

const limpio = (t) => String(t ?? '').replace(/\s+/g, ' ').trim();

export function pasosDeConfirmacion({ canal, cuandoEs, auto, pideHora, escribioHace23h, pausa }) {
  const esLunes = cuandoEs === 'el lunes';
  const cuando = esLunes ? 'El lunes' : 'Mañana';
  const modelo = limpio(auto) || 'auto';
  const libre = `${cuando} te esperamos con el ${modelo} listo!`;
  const plantilla = esLunes ? 'visita_lunes' : 'visita_manana';
  const pasos = [canal === 'whatsapp'
    ? { plantilla, valores: [modelo], texto: libre, espera: 0 }
    : { texto: libre, espera: 0 }];
  if (pideHora && (canal === 'whatsapp' || escribioHace23h)) {
    pasos.push(canal === 'whatsapp'
      ? { plantilla: 'visita_hora', valores: [], texto: PREGUNTA_HORA, espera: pausa }
      : { texto: PREGUNTA_HORA, espera: pausa });
  }
  return pasos;
}
