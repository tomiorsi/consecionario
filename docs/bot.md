# El bot de mensajes

Contesta por WhatsApp, Instagram y Messenger como Manna Selected, con la voz de Maxi. Arranca en **borrador**: escribe la respuesta en el panel y la manda una persona. Cada canal se puede pasar a **automático** desde el panel (pestaña Mensajes), con un horario opcional.

## Qué hace

- Si la persona escribió desde un anuncio de Meta, sabe de qué anuncio vino (título y texto, que Meta manda con el mensaje) y lo usa para entender por qué escribe. El panel lo muestra arriba del chat.
- **Los audios se pasan a texto** con Whisper de Cloudflare (Workers AI, binding `AI` en `wrangler.jsonc`), y el bot contesta como si los hubieran escrito. El audio no se guarda: sólo el texto. Si uno no se puede pasar a texto, se pasa a una persona. Corre en Cloudflare, ya declarado; no se usa OpenAI.
- **Las fotos se miran:** cada foto que manda un cliente la mira Claude (Anthropic, ya declarado) y deja una línea con lo que muestra (qué auto, de qué lado, los km del odómetro). El bot no pregunta lo que ya se ve. La foto no se guarda, sólo la línea, y nunca lleva patentes ni datos de personas.
- Lee la conversación entera, incluidas las fotos y los audios que mandó el cliente (sabe que llegaron, aunque no los ve).
- Conoce todo el stock publicado: precio, km, motor, caja, color, descripción y cuántas fotos tiene cada auto.
- Contesta en varios mensajes cortos, con 10 segundos entre uno y otro, como una persona. Si va el link de un auto del garage, entra antes del último mensaje y se espera 12 segundos para que el chat muestre la foto. No repite un link que ya mandó en esa conversación.
- La primera parte sale en el momento; el resto lo manda una cola de envíos por conversación (`Envios` en `src/index.js`, un Durable Object de Cloudflare). Se crea sola la primera vez que se publica: está en `wrangler.jsonc`.
- Si alguien quiere entregar su auto, pide solo los datos y las fotos que faltan.
- Pasa la conversación a una persona si piden hablar con alguien, si piden borrar sus datos, si quieren negociar, señar o pagar, o si hay un reclamo. En automático lo hace solo y deja de contestar ese chat.
- Qué dice y cómo lo dice está en `src/instrucciones.js`. Para cambiar el bot, se cambia ese archivo.

## Para publicarlo (Tomás)

**La web se publica sola al subir a `main`** (`.github/workflows/publicar.yml`). Por eso el orden importa: la columna de la base va antes.

0. La columna nueva del anuncio de Meta del que vino cada conversación:
   ```
   npx wrangler d1 execute manna-autos --remote --file=esquema/012-anuncio.sql
   ```
1. Las llaves que faltan, con `wrangler secret put` (nunca en el código ni en un chat):
   - `WHATSAPP_TOKEN`: token del usuario del sistema de la cuenta de WhatsApp Business, con `whatsapp_business_messaging`.
   - `META_PAGE_TOKEN`: el token con el que se habla con la página. **Ojo: hoy es de un usuario del sistema (`manna-hub`), no de la página.** Por eso nada se le pide a `/me`: el número de la página va escrito en `META_PAGINA_ID` (`wrangler.jsonc`). **Y hay un segundo token que no se carga: se deriva.** El de la página se pide con el del usuario del sistema (`/{pagina}?fields=access_token`) y es el único que la página acepta para actuar como ella —suscribirla a los webhooks, mandar un mensaje, comentar—; con el otro contesta `(#210) A page access token is required`. Queda en memoria del Worker, nunca en D1. Ver `fbComoPagina` en `src/index.js`. Permisos: `pages_messaging` (privados y respuesta privada a un comentario), `pages_manage_engagement` (contestar y dar me gusta abajo de la publicación) y `pages_read_engagement` (leer las publicaciones y sus comentarios).
   - `META_IG_TOKEN` ya está. Dura 60 días, pero **se renueva solo cada 7** (`cuidarLlaves` en `src/index.js`); el renovado queda cifrado en `estado.ig_llave`. Si igual se muere (cambio de contraseña, permiso revocado), avisa en el panel y hay que generar otro a mano; el que se carga a mano siempre gana. Para mandar hace falta `instagram_business_manage_messages`.
   - En la consola de Anthropic (console.anthropic.com → Settings → Privacy), habilitar la **búsqueda web** para la organización. El bot la usa para averiguar si el auto que ofrece el cliente es manual o automático. Si no está habilitada, contesta igual sin buscar.
   - `META_MESSENGER_TOKEN` (opcional, 26/12/2026): el token de la página generado por una persona administradora en la app de Meta (Messenger → Configuración de la API → Conectar la página → Generar). Con él Meta deja contestar los privados de Messenger a clientes reales sin esperar la aprobación de `pages_messaging`; con el que sale del usuario del sistema, no. Sólo se usa para esos privados (`fbPrivado` en `src/index.js`). Hay que regenerarlo cada unos 90 días.
2. Subir a `main` (se publica solo). La cola de envíos (Durable Object `Envios`) se crea sola con esa publicación. Si el código llega antes que la columna del anuncio, funciona igual y empieza a guardar el anuncio cuando la columna esté.

## Para probar sin la revisión de Meta

Con la app en modo desarrollo, Meta deja mandar mensajes solo a quienes tienen un rol en la app. Para probar con las cuentas personales de Maxi:

- **WhatsApp:** en la app, WhatsApp → Configuración de la API, agregar su número en la lista de destinatarios ("To") y confirmarlo con el código que llega.
- **Instagram:** en Roles de la app, agregar su cuenta personal como Probador de Instagram y aceptar la invitación desde Instagram (Configuración → Apps y sitios web → Invitaciones de evaluadores).
- **Messenger:** agregar su perfil de Facebook como Evaluador en Roles de la app, aceptar, y suscribir la página a los eventos `messages` del webhook.
- **Comentarios de Facebook:** el mismo webhook, con el campo `feed` suscrito. Ojo que `feed` trae todo lo que pasa en la página —publicaciones, me gusta, reacciones, borrados—: el Worker se queda sólo con los comentarios nuevos (`item: comment`, `verb: add`).

Después le escribe al negocio desde esas cuentas y prueba los borradores en el panel.

## Antes del modo automático

- Hay un interruptor general en el código: `CONTESTA_SOLA` en `src/index.js`. Hoy está en `false` (lo decidió Tomás): no sale ningún mensaje solo, elija lo que elija el panel. Para prenderlo se cambia esa palabra, y después se elige canal por canal en el panel.
- El bot no se anuncia como asistente, pero si le preguntan dice la verdad (decisión de Tomás del 21/10). **Ojo:** `CLAUDE.md` (regla 6) y `/privacidad/` todavía dicen que la IA se identifica. Antes de prender el automático hay que poner de acuerdo las tres cosas: la política, las respuestas en Meta y el código.
- Los comentarios de Instagram **y de Facebook**: el bot decide si escribirle por privado (sólo si pide algo) y si poner me gusta. Un privado por publicación, y un aviso público abajo del comentario una vez que salió. A un elogio se le agradece abajo, sin privado: una vez por persona y publicación, hasta 40 por día (`TOPE_GRACIAS_POR_DIA`). Los dos canales hacen lo mismo; lo único que cambia es a qué API se le pide (`igLlamar` o `fbLlamar`).
- **El id del que comenta en Facebook no es el del privado.** El aviso del comentario trae uno y Messenger usa otro (el PSID). Meta dice los dos juntos una sola vez: al mandar la respuesta privada, que contesta con el `recipient_id`. Ahí `emparejarConElPrivado` corrige la conversación; sin eso, cuando la persona contesta se abre una charla nueva y el bot la lee como a un desconocido.
- **Lo viejo se trae a mano**, como en Instagram: `/api/admin/facebook/traer`, que el panel llama solo al entrar. Recorre las publicaciones del muro y las de anuncio (`/me/ads_posts`), que son las que más comentarios tienen y no figuran en el muro.
- Frenos: espera 8 segundos a que la persona termine de escribir, nunca se contesta a sí mismo, máximo 5 mensajes en 10 minutos por chat, y se calla en los chats que pasaron a una persona.
- Para clientes reales hace falta que Meta apruebe los permisos de envío (revisión de la app). Qué falta pedir, con qué texto y por qué está trabado hoy: `docs/revision-de-meta.md`.
