/* LAS PLANTILLAS DE WHATSAPP: LO ÚNICO QUE PODEMOS ESCRIBIR PRIMERO.
   ══════════════════════════════════════════════════════════════════

   WhatsApp deja contestar libremente durante 24 horas desde el último
   mensaje de la persona. Pasadas esas 24 horas no se puede escribir
   cualquier cosa: sólo un texto que Meta aprobó de antemano. Eso es una
   plantilla.

   POR ESO ESTÁN ACÁ Y NO SUELTAS EN EL PANEL. El texto aprobado tiene
   que ser idéntico al que se manda; si alguien lo edita en el camino,
   Meta rechaza el envío. Escritas en el código, el texto que se aprueba
   y el que sale son el mismo y se revisan juntos.

   LAS VARIABLES VAN NUMERADAS, no con nombres: {{1}}, {{2}}. Es lo que
   pide Meta. El `ejemplo` de cada una no es decoración —sin ejemplos la
   revisión rechaza la plantilla— y además deja ver de un vistazo cómo
   queda el mensaje armado.

   LA CATEGORÍA LA DECIDE META AL FINAL. Acá va la que corresponde:
   'UTILITY' cuando el mensaje continúa algo que la persona pidió o
   acordó (una visita, un dato, una cotización) y 'MARKETING' cuando lo
   empezamos nosotros para volver a ofrecerle algo. Meta puede
   recategorizar; si lo hace, cambia el precio del envío, no el texto.

   NADA DE PRECIOS NI CONDICIONES ACÁ. Vale lo que dicen las condiciones
   de uso: lo que se cierra, se cierra con una persona. Estas plantillas
   abren la charla y nada más. */

export const PLANTILLAS = [
  {
    nombre: 'seguimiento_sin_respuesta',
    categoria: 'MARKETING',
    porque: 'No contestó más.',
    texto: 'Hola {{1}}, ¿cómo va? Te escribo de Manna Selected por el {{2}} '
         + 'que estuviste mirando. ¿Lo seguís buscando o ya resolviste?',
    ejemplo: ['Martín', 'BMW 330i'],
  },
  {
    nombre: 'visita_sin_fecha',
    categoria: 'MARKETING',
    porque: 'No eligió día para venir.',
    texto: 'Hola {{1}}! Te escribo por lo que hablamos del {{2}}. '
         + '¿Qué día te quedaría bien para pasar a verlo?',
    ejemplo: ['Martín', 'BMW 330i'],
  },
  {
    nombre: 'pendientes_para_maxi',
    categoria: 'UTILITY',
    porque: 'Aviso interno a Maxi (dueño) de que tiene novedades del negocio para ver, cuando pasaron 24 h.',
    texto: 'Hola Maxi! Tenés novedades del negocio: {{1}}. Respondé este mensaje y te mando el detalle completo.',
    ejemplo: ['la lista del día y un cliente de Instagram que quiere comprar'],
  },
  {
    nombre: 'visita_agendada',
    categoria: 'UTILITY',
    porque: 'Aviso interno al equipo de una visita confirmada.',
    texto: 'Nueva visita agendada.\n\nDía y hora: {{1}}\nCliente: {{2}}\nAuto y condiciones: {{3}}\n'
         + 'Para tener en cuenta: {{4}}\n\nYa está en la agenda del panel.',
    ejemplo: ['jueves 12/11 16:00 h', 'Martín Pérez', 'BMW 330i, permuta con su auto', 'Viene desde Mar del Plata'],
  },
  {
    nombre: 'consulta_equipo',
    categoria: 'UTILITY',
    porque: 'Aviso interno al equipo de una consulta de un cliente que necesita que conteste una persona.',
    texto: 'Hola, hay un cliente para atender: {{1}} (contacto: {{2}}) necesita a alguien del equipo por esto: '
         + 'tiene una consulta que la IA no sabe: "{{3}}". Respondé a este mensaje (deslizándolo) con la respuesta '
         + 'y se la paso yo. Es por el {{4}}. Escribile por WhatsApp o desde el panel.',
    ejemplo: ['Carlos', '+5491100000000', 'Pregunta si el auto tiene techo solar. Tiene?', 'BMW 325i Coupé 2011'],
  },
  {
    nombre: 'aviso_visita_equipo',
    categoria: 'UTILITY',
    porque: 'Aviso interno al equipo de que un cliente confirmó que viene, como en Manna Motors.',
    texto: 'Hola, {{1}} (contacto: {{2}}) confirmó que viene {{3}} a ver el {{4}}. '
         + 'Detalle de la charla: {{5}}. Te aviso para que lo estén esperando.',
    ejemplo: ['Carlos', '+5491100000000', 'hoy, lunes 28/12', 'BMW 325i 2011', 'paga de contado'],
  },
  {
    nombre: 'visita_hola',
    categoria: 'UTILITY',
    porque: 'Abre la charla con quien tiene una visita agendada y hace más de 24 horas que no escribe.',
    texto: 'Hola, cómo estás? Todo bien?',
    ejemplo: [],
  },
  {
    nombre: 'visita_manana',
    categoria: 'UTILITY',
    porque: 'Confirma la visita del día siguiente cuando la ventana de 24 h ya cerró. Sin modelo, la variable va "auto".',
    texto: 'Mañana te esperamos con el {{1}} listo!',
    ejemplo: ['BMW 320i'],
  },
  {
    nombre: 'visita_lunes',
    categoria: 'UTILITY',
    porque: 'Lo mismo que visita_manana, para una visita del lunes confirmada el sábado.',
    texto: 'El lunes te esperamos con el {{1}} listo!',
    ejemplo: ['BMW 320i'],
  },
  {
    nombre: 'visita_hora',
    categoria: 'UTILITY',
    porque: 'Pregunta a qué hora puede venir, cuando la visita todavía no tiene hora confirmada.',
    texto: 'Sabés a qué hora podés venir?',
    ejemplo: [],
  },
  {
    nombre: 'visita_no_vino',
    categoria: 'UTILITY',
    porque: 'No vino a la visita acordada.',
    texto: 'Hola {{1}}, hoy te estábamos esperando para ver el {{2}}. ¿Te surgió algo? '
         + 'Si querés lo pasamos para otro día, decime cuál te queda mejor.',
    ejemplo: ['Martín', 'BMW 330i'],
  },
  {
    nombre: 'dato_pendiente',
    categoria: 'UTILITY',
    porque: 'Quedó debiendo un dato que la persona pidió.',
    texto: 'Hola {{1}}, perdón la demora. Ya tengo lo que me preguntaste del {{2}}, '
         + '¿te lo paso por acá?',
    ejemplo: ['Martín', 'BMW 330i'],
  },
  {
    nombre: 'cotizacion_lista',
    categoria: 'UTILITY',
    porque: 'Está lista la tasación del auto que entrega.',
    texto: 'Hola {{1}}, ya tengo la cotización aproximada de tu {{2}}. ¿Te la paso por acá?',
    ejemplo: ['Martín', 'Golf 2015'],
  },
  {
    nombre: 'volver_mas_adelante',
    categoria: 'MARKETING',
    porque: 'Había pedido que lo contactemos más adelante.',
    texto: 'Hola {{1}}, ¿cómo estás? Te escribo como habíamos quedado, por el {{2}}. '
         + '¿Pudiste pensarlo?',
    ejemplo: ['Martín', 'BMW 330i'],
  },
  {
    nombre: 'auto_vendido',
    categoria: 'MARKETING',
    porque: 'Se vendió el auto que consultó.',
    texto: 'Hola {{1}}, te quería avisar que el {{2}} que consultaste ya se vendió. '
         + 'Entró un {{3}} bastante parecido, ¿querés que te pase fotos?',
    ejemplo: ['Martín', 'BMW 330i', 'BMW 320i'],
  },
  {
    nombre: 'bajo_de_precio',
    categoria: 'MARKETING',
    porque: 'Bajó de precio el auto que consultó.',
    texto: 'Hola {{1}}, te cuento que el {{2}} que consultaste bajó de precio. '
         + '¿Te paso los detalles?',
    ejemplo: ['Martín', 'BMW 330i'],
  },
  /* POSVENTA (Maxi, 29/10). A las 48 horas de la compra, un gracias y
     "acá estamos"; a las 72, el pedido de reseña en tres mensajes, con el
     texto de Maxi. Van como plantillas porque a esa altura la ventana de
     24 horas casi siempre se cerró. */
  {
    nombre: 'posventa_gracias',
    categoria: 'UTILITY',
    porque: 'A las 48 horas de la compra: gracias y que estamos presentes.',
    texto: 'Hola {{1}}! Cómo va todo con el auto? Te escribo para agradecerte de nuevo '
         + 'por confiar en Manna Selected. Cualquier cosa que necesites, acá estamos.',
    ejemplo: ['Esteban'],
  },
  {
    nombre: 'posventa_resena_1',
    categoria: 'MARKETING',
    porque: 'A las 72 horas: saludo y agradecimiento de Maxi.',
    texto: 'Hola {{1}}! Buen día! Acá Maxi. Cómo andás? Nos encantó acompañarte en la '
         + 'elección de tu auto y quiero agradecerte en nombre de todos por habernos '
         + 'elegido y confiar en nosotros.',
    ejemplo: ['Esteban'],
  },
  {
    nombre: 'posventa_resena_2',
    categoria: 'MARKETING',
    porque: 'A las 72 horas: el pedido de reseña en Google.',
    texto: 'Si te llevaste una buena experiencia, nos encantaría que la compartieras en '
         + 'una reseña de Google. Para nosotros vale muchísimo y nos ayuda a que más '
         + 'personas nos conozcan 🚀\n\nTe paso el link acá, es un minutito 👇\n'
         + '⭐ https://g.page/r/CU6D8dSEquSgEAE/review',
    ejemplo: [],
  },
  {
    nombre: 'posventa_resena_3',
    categoria: 'MARKETING',
    porque: 'A las 72 horas: el cierre.',
    texto: 'Gracias de corazón! Un abrazo grande de todo el equipo de Manna Selected.',
    ejemplo: [],
  },
  {
    nombre: 'retomar_charla',
    categoria: 'MARKETING',
    porque: 'A las 48 horas de una charla importante que quedó sin respuesta, con el nombre de la persona.',
    texto: 'Hola {{1}}, cómo estás? Quería retomar la charla que tuvimos el {{2}}.',
    ejemplo: ['Ana', 'sábado'],
  },
  {
    nombre: 'retomar_charla_sn',
    categoria: 'MARKETING',
    porque: 'Lo mismo, cuando no tenemos un nombre que usar.',
    texto: 'Hola, cómo estás? Quería retomar la charla que tuvimos el {{1}}.',
    ejemplo: ['sábado'],
  },
];

/* EL IDIOMA ES UNO SOLO Y ES EL DE ACÁ. 'es_AR' y no 'es': el texto está
   escrito en argentino —"avisame", "te queda mejor"— y una plantilla
   aprobada como español neutro invita a que alguien la traduzca mal
   después. */
export const IDIOMA = 'es_AR';

/* Lo que Meta espera recibir por cada plantilla. */
export const comoLasPideMeta = (p) => ({
  name: p.nombre,
  category: p.categoria,
  language: IDIOMA,
  components: [{
    type: 'BODY',
    text: p.texto,
    /* Sin variables no va el ejemplo: Meta lo rechaza vacío. */
    ...(p.ejemplo.length ? { example: { body_text: [p.ejemplo] } } : {}),
  }],
});

/* El texto final de una plantilla, con sus variables puestas: es lo que
   se guarda en la charla, igual a lo que le llega a la persona. */
export const textoDe = (nombre, valores = []) => {
  const p = PLANTILLAS.find((x) => x.nombre === nombre);
  return p ? p.texto.replace(/\{\{(\d+)\}\}/g, (_, i) => valores[i - 1] ?? '') : '';
};
