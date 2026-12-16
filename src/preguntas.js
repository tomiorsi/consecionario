/* CUÁNDO DOS PREGUNTAS SON LA MISMA, para no repetirlas en la lista de lo que
   Claudio no supo contestar. La parte de antes de ":" es el auto: si no es el
   mismo, no son la misma pregunta. Ante la duda quedan separadas. */
const VACIAS = new Set(['el', 'la', 'los', 'las', 'un', 'una', 'de', 'del', 'al', 'que', 'y', 'o', 'en', 'se',
  'su', 'es', 'tiene', 'tienen', 'con', 'para', 'por', 'lo', 'le', 'si', 'auto']);
const plano = (t) => String(t ?? '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
const palabras = (t) => new Set(plano(t).split(/[^a-z0-9]+/).filter((w) => w && !VACIAS.has(w))
  .map((w) => (w.length > 4 ? w.replace(/s$/, '') : w)));
const partir = (t) => {
  const i = String(t).indexOf(':');
  return i < 0 ? ['', String(t)] : [plano(String(t).slice(0, i)).trim(), String(t).slice(i + 1)];
};

export function mismaPregunta(a, b) {
  const [autoA, temaA] = partir(a);
  const [autoB, temaB] = partir(b);
  if (autoA !== autoB) return false;
  const x = palabras(temaA);
  const y = palabras(temaB);
  if (!x.size || !y.size) return plano(temaA).trim() === plano(temaB).trim();
  const comunes = [...x].filter((w) => y.has(w)).length;
  return comunes / (x.size + y.size - comunes) >= 0.7;
}
