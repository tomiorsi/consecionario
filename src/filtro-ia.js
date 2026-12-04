/* FILTRO DE LO QUE MANDA EL BOT (despedidas, dos puntos, "el equipo", palabras prohibidas).
   Lo prueban los tests con los mensajes reales que salieron mal: si alguien lo rompe,
   no se publica. */
export function limpiarIA(t) {
  return String(t ?? '')
      .replace(/,?\s*\b((?<!\b(?:las?|los?|todo|todas?|todos) )que (tengas|tengan|termines|terminen|pases|pasen) (un |una |muy )?(buen|buena|buenas|buenos|lindo|linda|lindos|lindas|excelente|feliz|gran|bien)\b[^.!?\n]*|buen(os)? d[ií]as?|buenas (tardes|noches)|hasta (ma[ñn]ana|luego|pronto|la pr[oó]xima)|buen fin de semana|un gusto, hasta pronto)\b\s*[!.,]?/gi,
        (_m, ..._r) => { const antes = String(_r[_r.length - 1]).slice(0, _r[_r.length - 2]).trimEnd();
          return antes && !/[.!?,]$/.test(antes) ? '! ' : ' '; })
      .replace(/\s*:\s+/g, ', ')
    /* NUNCA "CON LA CÉDULA ALCANZA PARA LOS DATOS" (Maxi, 4/12, Pablo …2214: no había mandado
       ninguna cédula). Del papel que mandó no se opina. */
    .replace(/[^.!?\n]*\bcon (la|esa) c[eé]dula (ya )?(alcanza|nos alcanza|est[aá])[^.!?\n]*[.!?]?/gi, '')
    /* NUNCA "YA TE VAN A LLEGAR LAS FOTOS" (Maxi, 4/12, Carlos …6062): si las pide, se
       le mandan. Prometerlas sin mandarlas no va más. */
    .replace(/[^.!?\n]*\b((ya|ahora|enseguida|en breve) te (van a llegar|llegan|est[aá]n llegando)|te (van a llegar|llegan|est[aá]n llegando) (las |los )?(fotos|videos|im[aá]genes)|te las (mando|paso) en un rato)\b[^.!?\n]*[.!?]?/gi, '')
    .replace(/\b(ya )?(le|se lo|se la) pas(amos|o) (todo )?al equipo y (enseguida |en un rato |apenas podamos )?(charlamos|hablamos|te hablamos|lo charlamos)\b/gi, (m) => /^[A-ZÁÉÍÓÚ]/.test(m) ? 'Con esto ya tenemos todo' : 'con esto ya tenemos todo')
    .replace(/(?<!\bcasi )\btodas las facturas\b/gi, (m) => (/^T/.test(m) ? 'Casi todas' : 'casi todas') + m.slice(5))
    .replace(/\s*(,|\by\b)?\s*(con )?(una |la )?preparaci[oó]n (est[aá] )?hecha con criterio[^.!?\n]*/gi, '')
    .replace(/[^.!?\n]*\b(criterio|taller(es)? especializados?|de esos autos que hay que ver)\b[^.!?\n]*[.!?]?\s*/gi, '')
    .replace(/\b(lo )?charlamos con el equipo\b/gi, (m) => /^[A-ZÁÉÍÓÚ]/.test(m) ? 'Lo charlamos' : 'lo charlamos')
    .replace(/[^.!?\n]*\b(el|al|del) equipo\b[^.!?\n]*[.!?]?\s*/gi, '')
    .replace(/[^.!?\n]*\b(ya )?(lo|la) (conoc[eé]s|viste)\b[^.!?\n]*\b(en persona|alguna vez)\b[^.!?\n]*[.!?]?\s*/gi, '')
    .replace(/[,!.]?\s*(muchas )?gracias por escribirnos\b[.!]?/gi, ', cómo estás?')
    .replace(/[^.!?\n]*\b(te dejo|te paso|te mando) (un|el) link\b[^.!?\n]*[.!?]?\s*/gi, '')
    /* Instagram igual que WhatsApp (Maxi, 2/12): nada de prometer info sin darla. */
    .replace(/[^.!?\n]*\b(and[aá] pregunt[aá]ndonos|contame qu[eé] te gustar[ií]a saber|ya te pasamos (toda )?la info|te pasamos toda la info)\b[^.!?\n]*[.!?]?\s*/gi, '')
      .replace(/\s+([,.!?])/g, '$1').replace(/^[,.!\s]+/, '').replace(/[ \t]{2,}/g, ' ').trim();
}
