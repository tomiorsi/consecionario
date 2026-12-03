-- ⚠️ NO BORRAR ESTE ÍNDICE (3/12/2026).
--
-- Cloudflare avisó que D1 estaba por llegar al límite de uso. Casi todo
-- venía de una sola consulta de src/index.js —la que busca el último
-- mensaje entrante de cada chat de "Importante" para ver si dijo que no—,
-- que corre sola cada pocos minutos. Sin este índice leía ~25.000 filas
-- por vez (más de 4 millones por día). Con el índice lee ~600.
--
-- Ya está creado en la base de producción (manna-autos). Queda escrito
-- acá para que se sepa que existe y por qué. Si alguna vez se arma la
-- base de cero, correr:
--   npx wrangler d1 execute manna-autos --remote --file esquema/014-indice-ultimo-mensaje.sql
--
-- La consulta tiene que seguir filtrando por conversacion_id, direccion
-- y buscando el MAX(id), en ese orden, para que el índice sirva. Hay una
-- nota igual al lado de la consulta en src/index.js.

CREATE INDEX IF NOT EXISTS mensajes_ultimo_por_direccion
  ON mensajes (conversacion_id, direccion, id);
