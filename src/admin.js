/* EL PANEL.
   ══════════════════════════════════════════════════════════════════

   Va acá adentro y no en public/ por un motivo concreto: todo lo que
   cae en public/ es un archivo estático que Cloudflare sirve sin pasar
   por código, así que no habría forma de exigirle sesión ni de avisar
   cuando faltan los secretos. Desde el Worker, /admin es una respuesta
   como cualquier otra.

   No usa ningún framework. Son tres pantallas —entrar, la lista y la
   ficha— y meter un framework para eso sería sumar un paso de build a un
   proyecto que hoy no tiene ninguno. */

export const PANEL = `<!doctype html>
<html lang="es">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="robots" content="noindex, nofollow">
<title>Panel · Manna Motors Selected</title>
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<!-- EL PANEL COMO APP DEL CELULAR (Maxi, 29/10). Se instala desde el
     navegador con "Agregar a inicio": ícono propio y pantalla completa,
     sin barra del navegador. Es la misma página: lo que se hace ahí es
     lo mismo que en la compu. -->
<link rel="manifest" href="/admin/manifest.webmanifest">
<link rel="apple-touch-icon" href="/assets/logo/icono-app-1024.png">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-title" content="Panel Manna">
<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">
<meta name="theme-color" content="#0b0b0b">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Syncopate:wght@400;700&family=Montserrat:wght@300..800&display=swap" rel="stylesheet">
<style>
/* ── NOCHE Y DIA ─────────────────────────────────────────────────

   EL COLOR SE GUARDA EN CANALES, NO EN COLORES. La "tinta" es el color
   de lo que se escribe y y el "fondo" el de atras, pero como numeros
   sueltos: "255,255,255". Asi cualquier transparencia del panel se
   escribe rgba(var(--tinta),.14) y se da vuelta sola al cambiar de
   tema, en vez de tener que buscar y reemplazar veinte colores a mano
   cada vez que se toca algo.

   DE NOCHE DE FABRICA, porque es un panel que se mira de noche en el
   salon y porque es el que ya conocia Tomas. El de dia se elige, se
   guarda en el navegador y vuelve solo la proxima vez.

   SOLO EL PANEL. El sitio publico no se toca: ese es negro y punto. */
:root{
  --tinta:255,255,255;
  --fondo:0,0,0;
  --panel:#0a0a0c;
  --hueco:#08080a;
  --realce:#101014;
  --void:rgb(var(--fondo)); --chrome:rgb(var(--tinta));
  --linea:rgba(var(--tinta),.14);
  --apagado:rgba(var(--tinta),.55);
  --ease:cubic-bezier(.22,1,.36,1);
  --display:"Syncopate",ui-sans-serif,system-ui,sans-serif;
  --texto:"Montserrat",ui-sans-serif,system-ui,sans-serif;
  /* El color de cada canal (Maxi, 10/11: "así los identifico
     visualmente"). Más claros de noche para que se lean sobre negro. */
  --whatsapp:#3ddc84; --messenger:#4da3ff; --instagram:#ff8a3d;
}
/* De dia el fondo no es blanco puro: un blanco de verdad contra texto
   negro cansa a los diez minutos. Un gris muy claro apaga el golpe y
   deja que las tarjetas, que si son blancas, se despeguen del fondo. */
:root[data-tema="dia"]{
  --tinta:17,17,19;
  --fondo:244,244,245;
  --panel:#fff;
  --hueco:#e9e9ec;
  --realce:#ececef;
  --whatsapp:#128c4b; --messenger:#0866ff; --instagram:#e8590c;
}

*{margin:0;padding:0;box-sizing:border-box}
body{
  background:var(--void); color:var(--chrome);
  font-family:var(--texto); -webkit-font-smoothing:antialiased;
  min-height:100svh;
}
a{color:inherit}
.rotulo{
  font-size:.55rem; font-weight:600; letter-spacing:.26em;
  text-transform:uppercase; color:var(--apagado);
}

/* ── barra ── */
.barra{
  position:sticky; top:0; z-index:10;
  display:flex; align-items:center; justify-content:space-between; gap:1rem;
  padding:1rem clamp(1rem,4vw,2.5rem);
  background:rgba(var(--fondo),.86); backdrop-filter:blur(14px);
  border-bottom:1px solid var(--linea);
}
.barra img{ height:34px; width:auto; display:block }
.barra .der{ display:flex; align-items:center; gap:.6rem }
/* EN EL CELULAR. Instalado como app ocupa toda la pantalla, así que la
   barra deja lugar a la hora y a la muesca (safe-area), y abajo queda
   aire para la barra de gestos. Los botones de arriba se achican para
   que entren los tres sin cortarse. */
.barra{ padding-top:max(1rem, env(safe-area-inset-top)) }
body{ padding-bottom:env(safe-area-inset-bottom) }
@media (max-width:560px){
  .barra{ gap:.5rem; padding-left:.9rem; padding-right:.9rem }
  .barra img{ height:24px }
  .barra .der{ gap:.3rem }
  .barra .der .btn{ padding:.6em .7em; font-size:.5rem; letter-spacing:.08em }
}

/* ── botones ── */
button{ font-family:inherit; cursor:pointer }
.btn{
  appearance:none; border:1px solid var(--linea); border-radius:2px;
  background:transparent; color:var(--chrome);
  padding:.7em 1.3em; font-size:.58rem; font-weight:600;
  letter-spacing:.18em; text-transform:uppercase;
  transition:border-color .3s var(--ease), background .3s var(--ease);
}
.btn:hover{ border-color:rgba(var(--tinta),.5); background:rgba(var(--tinta),.05) }
.btn--fuerte{ background:var(--chrome); color:var(--void); border-color:var(--chrome) }
.btn--fuerte:hover{ background:rgba(var(--tinta),.85) }
.btn--peligro:hover{ border-color:#ff6b6b; color:#ff8a8a; background:rgba(255,80,80,.08) }
.btn[disabled]{ opacity:.4; cursor:not-allowed }

/* ── entrar ── */
.entrar{
  min-height:100svh; display:grid; place-content:center;
  gap:1.1rem; padding:2rem; text-align:center;
}
.entrar img{ width:132px; margin:0 auto 1rem }

input,select,textarea{
  width:100%; font-family:inherit; font-size:.9rem; color:var(--chrome);
  background:transparent; border:0; border-bottom:1px solid var(--linea);
  padding:.65rem .1rem; transition:border-color .3s var(--ease);
}
input:focus,select:focus,textarea:focus{ outline:none; border-bottom-color:var(--chrome) }
input::placeholder,textarea::placeholder{ color:rgba(var(--tinta),.28) }
select option{ background:var(--panel); color:var(--chrome) }
textarea{ resize:vertical; min-height:6rem; line-height:1.6 }

/* ── contenido ── */
.hoja{ padding:clamp(1.2rem,4vw,2.5rem); max-width:56rem; margin:0 auto }
.titulo{
  font-family:var(--display); font-size:clamp(.9rem,2vw,1.15rem);
  font-weight:700; letter-spacing:.06em; text-transform:uppercase;
}

/* ── pestañas ── */
/* Centradas como todo lo demas, y que envuelvan en el celular en vez
   de desbordar: son cuatro y el nombre mas largo es "Imagenes del
   sitio". El margen derecho de cada pestana se compensa a la
   izquierda del bloque para que el conjunto quede optico al medio. */
.pestanias{
  display:flex; gap:.3rem; flex-wrap:wrap;
  justify-content:center; margin-left:1rem;
}
.pestania{
  appearance:none; border:0; border-bottom:1px solid transparent; background:transparent;
  color:var(--apagado); padding:.4em .2em; margin-right:1rem;
  font-family:var(--display); font-size:.72rem; font-weight:700;
  letter-spacing:.06em; text-transform:uppercase;
  transition:color .3s var(--ease), border-color .3s var(--ease);
}
.pestania[aria-pressed="true"]{ color:var(--chrome); border-bottom-color:var(--chrome) }
.pestania:hover{ color:var(--chrome) }

.aclara{
  margin:1.4rem auto 1.2rem; max-width:44rem;
  font-size:.8rem; line-height:1.7; color:var(--apagado);
}

/* ── las imágenes fijas ── */
/* El par compu / celular. Son pastillas y no otra fila de pestañas a
   proposito: las pestañas de arriba cambian de que se esta hablando
   —autos, imagenes, textos— y estas cambian el punto de vista sobre lo
   mismo. Dos filas de pestañas iguales se leerian como cuatro secciones
   sueltas. */
/* Envuelve: con dos pastillas entran siempre, pero los cuatro canales
   de la bandeja no entran en un celular y se salían de la pantalla. */
.pastillas{ display:flex; flex-wrap:wrap; gap:.4rem; margin:0 0 2rem }
.pastilla{
  border:1px solid var(--linea); border-radius:100px; background:transparent;
  color:var(--apagado); padding:.5em 1.2em; font-family:inherit; font-size:.56rem;
  font-weight:600; letter-spacing:.14em; text-transform:uppercase; cursor:pointer;
  transition:background .3s var(--ease), color .3s var(--ease), border-color .3s var(--ease);
}
.pastilla[aria-pressed="true"]{
  background:var(--chrome); color:var(--void); border-color:var(--chrome);
}

.medios{ display:grid; gap:2.6rem }
.grupo-titulo{
  font-family:var(--display); font-size:.72rem; font-weight:700;
  letter-spacing:.14em; text-transform:uppercase; color:var(--chrome);
}
.grupo-nota{
  margin:.45rem auto 1rem; max-width:40rem;
  font-size:.72rem; line-height:1.6; color:var(--apagado);
}
.grupo-fotos{ display:grid; gap:.9rem; grid-template-columns:repeat(auto-fill,minmax(14rem,1fr)) }
.medio{
  border:1px solid var(--linea); border-radius:3px; overflow:hidden;
  background:var(--panel); display:flex; flex-direction:column;
}
/* Alto fijo y no aspect-ratio del lugar: como los lugares cambian de
   forma según la pantalla, la miniatura acá es sólo para reconocer la
   foto, no para prometer cómo se va a recortar. */
.medio .marco{ position:relative; height:9rem; background:var(--hueco); overflow:hidden }
.medio .marco img,
.medio .marco video{ width:100%; height:100%; object-fit:cover; display:block }
/* La pieza estira y los botones se van al fondo: las guías tienen
   largos distintos y sin esto cada "Cambiar" queda a una altura
   distinta, que se lee como si las tarjetas estuvieran desalineadas. */
.medio .pieza{
  padding:.75rem .85rem .9rem; display:flex; flex-direction:column; gap:.5rem;
  flex:1;
}
.medio h3{ font-size:.8rem; font-weight:600; line-height:1.3 }
/* La guía de qué forma entra mejor. Es una frase y no unos números
   porque ninguno de estos lugares tiene una sola forma: el fondo del
   collage es apaisado en la compu y vertical en el celular, y decir
   "3:2" ahí sería mentir. */
.medio .formato{
  font-size:.68rem; line-height:1.5; color:var(--apagado);
}
.medio .mandos{ display:flex; gap:.4rem; margin-top:auto; padding-top:.35rem }
/* El aviso de "esta es una sola para las dos". Va con el borde a la
   izquierda y no en cursiva ni en otro color: es una advertencia sobre
   el alcance de lo que estas por hacer, no una nota al pie. */
.medio .compartida{
  border-left:2px solid var(--linea); padding-left:.6rem;
  font-size:.66rem; line-height:1.5; color:var(--apagado);
}
.medio .btn{ padding:.55em .9em; font-size:.5rem; flex:1 }
.propia{
  position:absolute; left:.4rem; top:.4rem;
  background:var(--chrome); color:var(--void);
  font-size:.44rem; font-weight:700; letter-spacing:.12em; text-transform:uppercase;
  padding:.3em .6em; border-radius:100px;
}

/* ── MODO ORDENAR ──
   El temblor del iPhone. Es un giro de menos de un grado: mas que eso
   marea y se lee como un error de la pagina en vez de como "esto se
   puede mover".

   El desfase entre tarjetas lo pone el JS con animation-delay negativo,
   que arranca la animacion ya empezada en vez de esperar. */
@keyframes tiembla{
  0%,100%{ transform:rotate(-.5deg) }
  50%    { transform:rotate(.5deg) }
}
.grilla.ordenando .ficha{
  animation:tiembla .32s var(--ease) infinite;
  cursor:grab;
}
.grilla.ordenando .ficha.viajando{ opacity:.3; animation:none }
.grilla.ordenando .ficha.destino{
  outline:2px solid var(--chrome); outline-offset:3px; animation:none;
}
/* Mientras se ordena no se abre nada: la foto y el texto no deben
   tragarse el arrastre ni mostrar el cursor de mano. */
.grilla.ordenando .ficha *{ pointer-events:none }

@media (prefers-reduced-motion:reduce){
  .grilla.ordenando .ficha{ animation:none; outline:1px dashed var(--linea) }
}

/* ── lista ── */
.filtros{ display:flex; flex-wrap:wrap; gap:.4rem; margin:1.4rem 0 }
.chip{
  border:1px solid var(--linea); border-radius:100px; background:transparent;
  color:var(--apagado); padding:.45em 1em; font-size:.56rem;
  font-weight:600; letter-spacing:.14em; text-transform:uppercase;
}
.chip[aria-pressed="true"]{ background:var(--chrome); color:var(--void); border-color:var(--chrome) }

.grilla{ display:grid; gap:.8rem; grid-template-columns:repeat(auto-fill,minmax(15rem,1fr)) }
.ficha{
  border:1px solid var(--linea); border-radius:3px; overflow:hidden;
  background:var(--panel); display:flex; flex-direction:column;
  transition:border-color .3s var(--ease);
}
.ficha:hover{ border-color:rgba(var(--tinta),.32) }
.ficha .foto{ aspect-ratio:16/10; background:var(--hueco); position:relative }
.ficha .foto img{ width:100%; height:100%; object-fit:cover; display:block }
.ficha .foto .vacia{
  position:absolute; inset:0; display:grid; place-content:center;
  color:rgba(var(--tinta),.2); font-size:.6rem; letter-spacing:.2em; text-transform:uppercase;
}
.ficha .cuerpo{ padding:.9rem 1rem 1rem; display:grid; gap:.35rem }
.ficha h3{ font-size:.92rem; font-weight:600; line-height:1.35 }
.ficha .dato{ font-size:.74rem; color:var(--apagado) }
.ficha .pie{ display:flex; align-items:center; justify-content:space-between; gap:.5rem; margin-top:.5rem }

.estado{
  font-size:.5rem; font-weight:700; letter-spacing:.16em; text-transform:uppercase;
  padding:.32em .7em; border-radius:100px; border:1px solid;
}
.estado--publicado{ color:#7ee39b; border-color:rgba(126,227,155,.4) }
.estado--borrador{ color:#e3c97e; border-color:rgba(227,201,126,.4) }
.estado--vendido{ color:rgba(var(--tinta),.45); border-color:var(--linea) }
.estado--reservado{ color:#f0c83c; border-color:rgba(240,200,60,.4) }

/* ── ficha de edición ── */
.campos{ display:grid; gap:1.4rem 1.6rem; grid-template-columns:repeat(auto-fit,minmax(11rem,1fr)); margin-top:1.6rem }
.campo{ display:grid; gap:.4rem }
.ancho{ grid-column:1 / -1 }

.fotos{ display:grid; gap:.7rem; grid-template-columns:repeat(auto-fill,minmax(9rem,1fr)); margin-top:1rem }
.miniatura{ position:relative; aspect-ratio:16/10; border:1px solid var(--linea); border-radius:3px; overflow:hidden; background:var(--hueco) }
.miniatura img{ width:100%; height:100%; object-fit:cover; display:block }
.miniatura .portada{
  position:absolute; left:.4rem; top:.4rem; background:var(--chrome); color:var(--void);
  font-size:.46rem; font-weight:700; letter-spacing:.12em; text-transform:uppercase;
  padding:.28em .6em; border-radius:100px;
}
.miniatura .mandos{ position:absolute; right:.4rem; bottom:.4rem; display:flex; gap:.3rem }
.mini-btn{
  width:1.7rem; height:1.7rem; display:grid; place-content:center;
  border:0; border-radius:3px; background:rgba(0,0,0,.7); color:#fff; font-size:.8rem;
}
.mini-btn:hover{ background:rgba(0,0,0,.9) }

/* EL MAS ES UNA BALDOSA MAS DE LA GRILLA, no una caja aparte debajo.
   Asi el lugar donde se agregan fotos es el mismo lugar donde estan las
   fotos, y la grilla no cambia de forma cuando se sube la primera. */
.mas{
  display:grid; place-content:center; gap:.4rem;
  aspect-ratio:16/10; border:1px dashed var(--linea); border-radius:3px;
  background:transparent; color:var(--apagado); cursor:pointer;
  font-family:inherit; font-size:.58rem; letter-spacing:.14em; text-transform:uppercase;
  transition:border-color .3s var(--ease), color .3s var(--ease), background .3s var(--ease);
}
.mas span{ font-size:1.6rem; line-height:1; font-weight:300 }
.mas:hover,.mas.encima{ border-color:var(--chrome); color:var(--chrome); background:rgba(var(--tinta),.04) }

/* Mientras se arrastra: la que viaja se apaga y la de destino marca el
   borde, que es lo que dice donde va a caer. */
.miniatura{ cursor:grab }
.miniatura.viajando{ opacity:.3 }
.miniatura.destino{ outline:2px solid var(--chrome); outline-offset:2px }

/* LA QUE TODAVIA NO SUBIO NO SE MARCA. Tenia un cartel "Sin subir"
   encima y sobraba: la foto se ve, se puede arrastrar y se puede quitar
   igual que las demas, y el unico momento en que no esta subida es el
   rato entre elegirla y apretar Guardar. El cartel no pedia hacer nada
   —la subida ya pasa sola al guardar— y quedaba tapando la foto. */

/* LA BALDOSA QUE TODAVIA ESTA TRABAJANDO.

   Aparece en el instante en que se eligen los archivos, una por foto y
   antes de procesar ninguna. Eso es lo que contesta la pregunta de
   "¿agarro o no agarro?": se ven seis huecos apenas se sueltan seis
   fotos, aunque la primera tarde un segundo en aparecer.

   El giro es un borde con un solo lado claro. No hay imagen ni SVG: es
   la unica forma de que no sume un pedido mas justo cuando la conexion
   esta ocupada subiendo. */
.miniatura.cargando{
  display:grid; place-content:center; gap:.5rem;
  background:var(--realce); cursor:default;
}
.giro{
  width:1.5rem; height:1.5rem; border-radius:50%;
  border:2px solid rgba(var(--tinta),.16);
  border-top-color:var(--chrome);
  animation:girar .8s linear infinite;
  margin:0 auto;
}
@keyframes girar{ to{ transform:rotate(360deg) } }
.miniatura .archivo{
  max-width:100%; padding:0 .5rem; text-align:center;
  font-size:.5rem; letter-spacing:.08em; color:var(--apagado);
  white-space:nowrap; overflow:hidden; text-overflow:ellipsis;
}
@media (prefers-reduced-motion:reduce){ .giro{ animation-duration:2.4s } }

/* El mas se apaga mientras hay fotos en curso: elegir otra tanda arriba
   de una que todavia no termino confunde la cuenta. */
.mas[disabled]{ opacity:.35; cursor:not-allowed }

.aviso{
  position:fixed; left:50%; bottom:1.4rem; transform:translateX(-50%);
  background:var(--chrome); color:var(--void); border-radius:3px;
  padding:.7em 1.3em; font-size:.62rem; font-weight:600;
  letter-spacing:.1em; text-transform:uppercase; z-index:50;
  opacity:0; pointer-events:none; transition:opacity .3s var(--ease);
}
.aviso.se-ve{ opacity:1 }
.aviso.mal{ background:#ff6b6b; color:#fff }

/* ── la bandeja ──
   Las conversaciones de WhatsApp, Instagram y Messenger.

   ACÁ SE VEN DATOS DE PERSONAS, así que la pantalla muestra lo mínimo
   que declaramos en /privacidad/: con quién se habla, por qué canal y
   qué se dijo. No hay lugar para nada más, y si alguna vez hiciera
   falta un dato de más, primero se cambia la política.

   El teléfono y el usuario se muestran —hay que poder reconocer a quien
   escribió— pero no viajan en ninguna dirección: la lista y el chat se
   navegan por el id interno. */
/* ── EL INTERRUPTOR DE LA IA ─────────────────────────────────────
   Un punto de luz, una frase y un boton. El punto dice el estado de un
   vistazo y la frase lo dice con palabras, porque un color solo no
   alcanza: hay gente que no distingue verde de gris. */
.logo--dia{ display:none }
:root[data-tema="dia"] .logo--noche{ display:none }
:root[data-tema="dia"] .logo--dia{ display:block }

.interruptor{
  display:flex; align-items:center; gap:.85rem; max-width:52rem; margin-inline:auto;
  border:1px solid var(--linea); border-radius:4px; background:var(--panel);
  padding:.85rem 1rem; margin:0 0 1.4rem;
}
.interruptor-luz{
  width:.5rem; height:.5rem; border-radius:50%; flex:none;
  background:var(--apagado); transition:background .3s var(--ease);
}
.interruptor.viva .interruptor-luz{
  background:#4ade80; box-shadow:0 0 0 3px rgba(74,222,128,.18);
}
.interruptor-texto{ display:grid; gap:.15rem; margin-right:auto; min-width:0 }
.interruptor-texto strong{ font-size:.78rem; font-weight:600 }
.interruptor-texto small{ font-size:.68rem; color:var(--apagado); line-height:1.4 }
.interruptor .btn{ flex:none }

/* ── LA BANDEJA ──────────────────────────────────────────────────
   SIN UN RECUADRO POR FILA. Antes cada chat era una tarjeta con borde:
   con veinte conversaciones eran veinte rectangulos compitiendo entre
   si, y el ojo no sabia donde parar. Ahora son filas separadas por una
   linea finita, como cualquier bandeja de mensajes, y lo que marca cual
   estas mirando es el fondo al pasar por arriba.

   LA INICIAL EN UN CIRCULO reemplaza a la pastilla del canal: da un
   punto de anclaje a la izquierda para recorrer la lista de un vistazo,
   que es para lo que sirve una bandeja. */
.bandeja{
  display:grid; max-width:52rem; margin-inline:auto;
  border:1px solid var(--linea); border-radius:4px; overflow:hidden;
}
/* Es un <button> y no un <div> con click: se abre con el teclado y el
   lector de pantalla lo anuncia como algo que se puede abrir.

   TRES COLUMNAS: la inicial, el contenido y la hora. El contenido va en
   el medio con min-width:0, que es lo que permite que un nombre largo o
   un mensaje largo se corten con puntos suspensivos en vez de empujar
   la hora fuera de la pantalla del celular. */
.chat{
  appearance:none; width:100%; min-width:0; font-family:inherit; color:inherit;
  border:0; border-top:1px solid var(--linea); border-radius:0;
  background:transparent; cursor:pointer; text-align:left;
  padding:.95rem 1rem; display:grid; gap:0 .85rem;
  grid-template-columns:auto minmax(0,1fr) auto;
  grid-template-areas:"ini nombre hora" "ini texto texto" "ini meta meta";
  align-items:center; transition:background .2s var(--ease);
}
.bandeja .chat:first-child{ border-top:0 }
.chat:hover,
.chat:focus-visible{ background:rgba(var(--tinta),.045); outline:0 }

/* LA INICIAL EN UN CIRCULO. Reemplaza a la pastilla del canal como
   ancla visual de la izquierda: con veinte conversaciones, el ojo
   recorre una columna de circulos mucho mas rapido que una de textos.
   En blanco y negro como el resto del panel, no en colores. */
.chat-inicial{
  grid-area:ini; width:2.2rem; height:2.2rem; border-radius:50%;
  display:grid; place-items:center; flex:none;
  border:1px solid var(--linea); background:var(--panel);
  font-size:.8rem; font-weight:600; text-transform:uppercase;
  color:var(--apagado);
}
.chat:hover .chat-inicial{ color:var(--chrome); border-color:rgba(var(--tinta),.3) }

.chat .nombre{
  grid-area:nombre; font-size:.84rem; font-weight:600; min-width:0;
  overflow:hidden; text-overflow:ellipsis; white-space:nowrap;
}
/* El adelanto es una linea y se corta: la bandeja sirve para elegir a
   quien contestar, no para leer la conversacion por encima. */
.chat .adelanto{
  grid-area:texto; font-size:.76rem; line-height:1.55; color:var(--apagado);
  overflow:hidden; text-overflow:ellipsis; white-space:nowrap;
  margin-top:.15rem;
}
/* EL CANAL Y LA CLASE, EN TEXTO Y NO EN PASTILLAS. Tres pastillas por
   fila eran tres rectangulos por fila: mucho dibujo para un dato que se
   mira de reojo. Una linea gris abajo dice lo mismo y no compite. */
.chat .meta{
  grid-area:meta; display:flex; align-items:center; gap:.4rem; flex-wrap:wrap;
  margin-top:.35rem;
  font-size:.58rem; font-weight:600; letter-spacing:.1em;
  text-transform:uppercase; color:var(--apagado);
}
.chat .meta .punto{ opacity:.45 }
/* Lo publico va marcado y lo privado no: lo que necesita un cuidado
   extra es lo que lo lee cualquiera, y marcar los dos es no marcar
   ninguno. */
.chat .meta .publico{ color:var(--chrome) }
/* El canal, cada uno con su color: se distingue de reojo sin leer. */
.canal-whatsapp{ color:var(--whatsapp) }
.canal-messenger{ color:var(--messenger) }
.canal-instagram{ color:var(--instagram) }
/* Cuando la sigue una persona, el bot no escribe ahi. Es el unico
   estado que cambia que hacer, asi que es el unico que lleva marco. */
.chat .meta .espera{
  color:var(--chrome); border:1px solid var(--linea);
  border-radius:100px; padding:.25em .55em; letter-spacing:.08em;
}
.cuando{
  grid-area:hora; align-self:start;
  font-size:.62rem; letter-spacing:.06em; color:var(--apagado);
  font-variant-numeric:tabular-nums; white-space:nowrap;
}

/* LA MARCA DE "ACÁ CONTESTA UNA PERSONA". Va llena y no apagada a
   propósito: mientras está prendida la IA no responde, y eso es algo
   que tiene que saltar a la vista en la lista sin abrir el chat. */
.espera{
  background:var(--chrome); color:var(--void);
  font-size:.46rem; font-weight:700; letter-spacing:.12em; text-transform:uppercase;
  padding:.3em .6em; border-radius:100px; white-space:nowrap;
}

/* ── un chat abierto ── */
.hilo{ display:grid; gap:.5rem; max-width:44rem; margin:1.8rem auto 0 }
.globo{
  border:1px solid var(--linea); border-radius:3px; background:var(--panel);
  padding:.65rem .8rem; display:grid; gap:.3rem; max-width:min(31rem,88%);
}
/* Lo que mandamos nosotros va a la derecha, sobre un fondo apenas
   despegado del panel. Ese fondo TIENE QUE SEGUIR AL TEMA: escrito a
   mano en negro, de día quedaba texto oscuro sobre un rectángulo
   oscuro y las respuestas de la IA no se leían. */
.globo--saliente{ margin-left:auto; background:var(--realce) }
/* EL HIJO SE VE COMO HIJO: corrido a la derecha y con una línea que lo
   ata al de arriba. Sin eso son dos tarjetas iguales y nada dice que
   una manda sobre la otra. */
.interruptor--hijo{
  margin-left:2rem; border-left:2px solid var(--linea); border-radius:0 3px 3px 0;
}
.globo p{ font-size:.82rem; line-height:1.6; white-space:pre-wrap; overflow-wrap:anywhere }
/* Un mensaje que no es texto. No guardamos el archivo —solo que llegó y
   de qué tipo— así que esto dice exactamente eso y no finge una vista
   previa que no tenemos. */
.globo .adjunto{ font-size:.78rem; line-height:1.5; color:var(--apagado) }
/* QUIÉN ESCRIBIÓ Y CUÁNDO. Que diga "IA" cuando contestó la IA no es un
   detalle: nos comprometimos a que se pueda ver después quién respondió
   cada cosa. */
.globo .firma{
  display:flex; gap:.5rem; align-items:baseline;
  font-size:.46rem; font-weight:700; letter-spacing:.12em; text-transform:uppercase;
  color:rgba(var(--tinta),.34);
}
/* DE QUIÉN ES ESTA CONVERSACIÓN: el canal y el teléfono o usuario.
   Tiene el tamaño de un .rotulo pero NO va en mayúsculas: un usuario de
   Instagram en mayúsculas es otro texto del que escribió la persona, y
   un dato de contacto hay que poder leerlo tal como es para reconocerlo
   y para buscarlo cuando pide que lo borremos. */
.quien{
  font-size:.62rem; letter-spacing:.06em; color:var(--apagado);
  font-variant-numeric:tabular-nums;
}
.nota{
  border-left:2px solid var(--linea); padding-left:.7rem; margin:1.2rem 0 0;
  max-width:44rem; margin-inline:auto; font-size:.74rem; line-height:1.6; color:var(--apagado);
}

/* ── contestar ──
   Va pegado abajo del hilo y no flotando: la conversación se lee de
   arriba abajo y el cuadro para escribir es el final de esa lectura,
   no un elemento aparte. */
.responder{
  display:grid; gap:.6rem; max-width:44rem; margin:1.4rem auto 0;
}
.responder textarea{
  width:100%; resize:vertical; min-height:4.4rem;
  background:var(--void); border:1px solid var(--linea); border-radius:3px;
  color:inherit; font:inherit; font-size:.85rem; line-height:1.6; padding:.7rem .8rem;
}
.responder textarea:focus{ outline:0; border-color:var(--chrome) }
.responder .pie{ display:flex; align-items:center; gap:.8rem; flex-wrap:wrap }
/* El aviso de las 24 horas. No es decorativo: pasado ese plazo Instagram
   rechaza el mensaje, y conviene saberlo ANTES de escribir tres
   renglones, no después de que falle el envío. */
.responder .plazo{
  font-size:.66rem; line-height:1.5; color:var(--apagado); margin-right:auto;
}

/* ── el embudo ──
   Hasta dónde llega la gente, por mes. Es una tabla y no un gráfico:
   son pocos números, y lo que importa es poder leer "de 40 visitas, 6
   cerraron" sin interpretar barras. */
.embudo{ max-width:52rem; margin:0 auto 2.4rem; overflow-x:auto }
.embudo-cabeza{ display:flex; align-items:center; gap:.8rem; flex-wrap:wrap; margin-bottom:.9rem }
.embudo-cabeza input{ font:inherit; font-size:.74rem; padding:.35em .6em;
  background:var(--panel); color:var(--chrome); border:1px solid var(--linea); border-radius:3px }
.embudo table{ width:100%; border-collapse:collapse; font-size:.74rem; font-variant-numeric:tabular-nums }
.embudo th, .embudo td{ padding:.5rem .6rem; border-bottom:1px solid var(--linea); text-align:right; white-space:nowrap }
.embudo th:first-child, .embudo td:first-child{ text-align:left }
.embudo th{ font-size:.5rem; font-weight:600; letter-spacing:.18em; text-transform:uppercase; color:var(--apagado) }
/* El porcentaje es contra el paso anterior, que es donde se ve la fuga. */
.embudo .pct{ display:block; font-size:.6rem; color:var(--apagado) }

/* LA MARCA DE LA ETAPA EN LA LISTA. Apagada a propósito: la que tiene
   que saltar a la vista es la de "espera a una persona". */
.etapa-marca{
  font-size:.46rem; font-weight:700; letter-spacing:.12em; text-transform:uppercase;
  color:var(--apagado); white-space:nowrap;
}
.etapa-marca--perdido{ text-decoration:line-through }
.filtros-bandeja{ display:flex; gap:.5rem; margin:1rem 0 .6rem }
.filtros-bandeja .btn[aria-pressed="true"]{ background:var(--chrome); color:var(--void) }
.tasar{ font-size:.5rem; font-weight:700; letter-spacing:.12em; text-transform:uppercase;
  color:#e3c97e; border:1px solid rgba(227,201,126,.45); border-radius:3px; padding:.1em .45em }

/* Los mandos del embudo adentro de un chat. */
.marcar{ display:flex; gap:1rem 1.4rem; flex-wrap:wrap; align-items:end; margin:1.4rem auto 0; max-width:44rem }
.marcar select{ font:inherit; font-size:.78rem; padding:.4em .6em;
  background:var(--panel); color:var(--chrome); border:1px solid var(--linea); border-radius:3px }
.marcar label.tilde{ display:flex; gap:.45rem; align-items:center; font-size:.78rem }

/* ── los números de Instagram ──
   ══════════════════════════════════════════════════════════════════

   Tres bloques y en este orden: la cuenta, el público, las
   publicaciones. Es el orden en el que se pregunta —cómo vengo, a quién
   le llego, qué funcionó— y no el orden en el que la API los devuelve. */

/* ── la agenda: tablero de vidrio (Maxi, 31/10) ──
   Fondo oscuro con luces cálidas y tarjetas translúcidas, como un
   tablero. Se ve igual con el panel claro u oscuro: es su propio mundo. */
.tablero{
  position:relative; margin:1rem auto 0; max-width:72rem; padding:1.4rem;
  border-radius:22px; color:#f4efe9; overflow:hidden;
  background:
    radial-gradient(60% 50% at 15% 10%, rgba(214,150,92,.45), transparent 70%),
    radial-gradient(50% 45% at 90% 20%, rgba(120,140,170,.35), transparent 70%),
    radial-gradient(70% 60% at 60% 100%, rgba(150,110,80,.40), transparent 70%),
    #1b1714;
  box-shadow:0 20px 60px rgba(0,0,0,.35);
}
.tablero a{ color:#ffd9b0; text-decoration:none; border-bottom:1px solid rgba(255,217,176,.35) }
.tab-cabeza{ display:flex; align-items:center; justify-content:space-between; gap:1rem; margin-bottom:1rem }
.tab-titulo{ font-family:var(--display); font-size:1.5rem; font-weight:700; letter-spacing:.14em; text-transform:uppercase }
.tab-sub{ font-size:.78rem; opacity:.7; text-transform:capitalize }
.tab-refrescar{ width:2.4rem; height:2.4rem; border-radius:50%; border:1px solid rgba(255,255,255,.25);
  background:rgba(255,255,255,.08); color:inherit; font-size:1.1rem; cursor:pointer; backdrop-filter:blur(10px) }
.tab-chips{ display:flex; gap:.4rem; flex-wrap:wrap; margin-bottom:1.2rem }
.tab-chips button{ border:1px solid rgba(255,255,255,.22); background:rgba(255,255,255,.07); color:inherit;
  border-radius:999px; padding:.45rem .95rem; font-size:.78rem; cursor:pointer; backdrop-filter:blur(12px) }
.tab-chips button[aria-pressed="true"]{ background:#f4efe9; color:#1b1714; border-color:#f4efe9 }
.tab-chips button span:not(:empty){ display:inline-block; min-width:1.2rem; margin-left:.3rem; padding:0 .35rem;
  border-radius:999px; background:#e0884a; color:#fff; font-size:.68rem; font-weight:700 }
.vidrio{ background:rgba(255,255,255,.08); border:1px solid rgba(255,255,255,.16); border-radius:16px;
  backdrop-filter:blur(16px); -webkit-backdrop-filter:blur(16px) }
.semana-nav{ display:flex; align-items:center; justify-content:space-between; margin-bottom:.8rem; font-size:.85rem }
.semana-nav button{ border:1px solid rgba(255,255,255,.22); background:rgba(255,255,255,.07); color:inherit;
  border-radius:999px; padding:.3rem .8rem; cursor:pointer }
.semana-nav{ justify-content:center; gap:1rem }
.semana-nav button{ width:2rem; height:2rem; padding:0; font-size:1rem; line-height:1 }
.semana-nav span{ font-size:.78rem; letter-spacing:.14em; text-transform:uppercase; opacity:.8; min-width:8rem; text-align:center }
/* EL CALENDARIO (Maxi, 2/11: "algo lindo, tipo dashboard glass, más
   prolijo"). Cuatro números arriba, la semana en una tira de botones y
   cada visita en un renglón de vidrio alineado: hora, quién, qué viene a
   ver, qué trae y cómo está. Lo que hay que saber, abajo y en chiquito. */
.kpis{ display:grid; grid-template-columns:repeat(4, minmax(0,1fr)); gap:.7rem; margin-bottom:1.3rem }
.kpi{ padding:.85rem 1rem; border-radius:14px; background:rgba(255,255,255,.06); border:1px solid rgba(255,255,255,.12);
  backdrop-filter:blur(14px); -webkit-backdrop-filter:blur(14px) }
.kpi b{ display:block; font-family:var(--display); font-size:1.7rem; line-height:1.1 }
.kpi span{ font-size:.68rem; letter-spacing:.08em; text-transform:uppercase; opacity:.65 }
.kpi:first-child b{ color:#ffb27a }
.semana{ display:grid; grid-template-columns:repeat(7, minmax(0,1fr)); gap:.4rem; margin-bottom:1.6rem;
  padding:.35rem; border-radius:16px; background:rgba(0,0,0,.18); border:1px solid rgba(255,255,255,.08) }
.dia{ display:flex; flex-direction:column; align-items:center; gap:.1rem; padding:.55rem .2rem; border:0; border-radius:12px;
  background:transparent; color:inherit; font:inherit; cursor:pointer; transition:background .15s ease }
.dia:hover:not(:disabled){ background:rgba(255,255,255,.08) }
.dia:disabled{ cursor:default; opacity:.45 }
.dia--paso{ opacity:.45 }
.dia--hoy .dia-num{ color:#ffb27a }
.dia--elegido{ background:#f4efe9 !important; color:#1b1714 }
.dia--elegido .dia-num{ color:#1b1714 }
.dia-nombre{ font-size:.6rem; letter-spacing:.16em; text-transform:uppercase; opacity:.7 }
.dia-num{ font-family:var(--display); font-size:1.25rem; font-weight:700; line-height:1.1 }
.dia-cuenta{ min-width:1.2rem; height:1.2rem; padding:0 .3rem; border-radius:999px; font-size:.62rem; font-weight:700;
  line-height:1.2rem; background:rgba(224,136,74,.9); color:#fff }
.dia-cuenta:empty{ background:transparent }
.jornada{ margin-bottom:1.6rem }
.jornada-titulo{ display:flex; align-items:baseline; gap:.6rem; margin:0 0 .7rem; font-size:.78rem; font-weight:600;
  letter-spacing:.14em; text-transform:uppercase }
.jornada-titulo em{ font-style:normal; color:#ffb27a }
.jornada-titulo span{ margin-left:auto; font-weight:400; letter-spacing:.06em; opacity:.55; text-transform:none }
.visitas{ display:grid; gap:.55rem }
.vis{ display:grid; grid-template-columns:4.4rem minmax(12rem,1.3fr) minmax(8rem,1fr) minmax(9rem,1.3fr) auto;
  align-items:center; gap:.4rem 1rem; padding:.85rem 1.1rem; border-radius:14px;
  background:rgba(255,255,255,.07); border:1px solid rgba(255,255,255,.12);
  backdrop-filter:blur(16px); -webkit-backdrop-filter:blur(16px); transition:background .15s ease, border-color .15s ease }
.vis:hover{ background:rgba(255,255,255,.1); border-color:rgba(255,255,255,.2) }
.vis-hora{ font-family:var(--display); font-size:1.15rem; font-weight:700 }
.vis-hora span{ white-space:nowrap; font-family:inherit; font-size:.6rem; letter-spacing:.1em; text-transform:uppercase; font-weight:600; opacity:.55 }
.vis-quien{ display:flex; align-items:center; gap:.6rem; min-width:0 }
.vis-quien > div{ min-width:0 }
.vis-quien b{ display:block; font-size:.9rem; font-weight:600; overflow:hidden; text-overflow:ellipsis; white-space:nowrap }
.vis-quien small{ font-size:.62rem; letter-spacing:.1em; text-transform:uppercase; opacity:.55 }
.vis-ini{ flex:none; width:2rem; height:2rem; border-radius:50%; display:grid; place-items:center; font-size:.8rem; font-weight:700;
  background:rgba(255,178,122,.18); color:#ffcf9f; border:1px solid rgba(255,178,122,.35) }
.vis-dato{ min-width:0 }
.vis-dato small{ display:block; font-size:.58rem; letter-spacing:.14em; text-transform:uppercase; opacity:.5; margin-bottom:.1rem }
.vis-dato b{ display:block; font-size:.84rem; font-weight:500; line-height:1.3 }
.vis-dato i{ font-style:normal; opacity:.5 }
.vis-lado{ justify-self:end; display:grid; justify-items:end; gap:.35rem }
.vis-sacar{ border:1px solid rgba(255,255,255,.2); background:transparent; color:inherit; border-radius:999px;
  padding:.22rem .6rem; font:inherit; font-size:.64rem; opacity:.7; cursor:pointer; white-space:nowrap }
.vis-sacar:hover{ opacity:1; background:rgba(255,255,255,.1) }
.vis-botones{ display:flex; gap:.3rem; flex-wrap:wrap; justify-content:flex-end }
.vis-sacar--vino{ border-color:rgba(120,220,160,.55); color:#9be8b8 }
.vis-sacar--cancelo{ border-color:rgba(255,255,255,.3) }
.vis-sacar--novino{ border-color:rgba(255,130,130,.55); color:#ffadad }
.vis-sacar--mover{ border-color:rgba(140,180,255,.5); color:#b9d0ff }
.vis-fecha{ background:rgba(255,255,255,.06); color:inherit; border:1px solid rgba(255,255,255,.2); border-radius:8px; padding:.25rem .4rem; font:inherit; font-size:.8rem; color-scheme:dark }
.vis--novino{ opacity:.85 }
.vis-estado--novino{ color:#ffadad }
.vis-estado{ display:inline-flex; align-items:center; gap:.4rem; padding:.3rem .65rem; border-radius:999px;
  font-size:.66rem; font-weight:600; letter-spacing:.04em; white-space:nowrap; border:1px solid currentColor }
.vis-estado::before{ content:''; width:6px; height:6px; border-radius:50%; background:currentColor }
.vis-estado--ok{ color:#8fd6a8; background:rgba(143,214,168,.1) }
.vis-estado--confirmar{ color:#f0c83c; background:rgba(240,200,60,.1) }
.vis-estado--sinhora{ color:rgba(244,239,233,.65); background:rgba(255,255,255,.05) }
.vis-claves{ grid-column:2 / -1; display:flex; flex-wrap:wrap; gap:.35rem; margin:.15rem 0 0; padding:0; list-style:none }
.vis-claves li{ padding:.25rem .6rem; border-radius:999px; font-size:.72rem; line-height:1.3;
  background:rgba(0,0,0,.22); border:1px solid rgba(255,255,255,.08) }
.semana-libre{ padding:2.5rem 1rem; text-align:center; opacity:.6; font-size:.88rem }
.lista-tab{ display:grid; gap:.7rem; grid-template-columns:repeat(auto-fill, minmax(18rem,1fr)) }
.tarjeta{ padding:.9rem 1rem; font-size:.84rem; line-height:1.5 }
.tarjeta--hacer{ background:rgba(46,158,91,.22); border-color:rgba(90,210,140,.6) }
.tarjeta-cabeza{ display:flex; justify-content:space-between; gap:.5rem; font-size:.66rem; letter-spacing:.1em;
  text-transform:uppercase; opacity:.7; margin-bottom:.35rem }
.tarjeta-num{ font-family:var(--display); font-size:1rem; font-weight:700; opacity:1; color:#ffd9b0 }
.tarjeta-texto{ white-space:pre-wrap; overflow-wrap:anywhere }
.tarjeta-acciones{ margin-top:.7rem; display:flex; justify-content:flex-end }
.tarjeta-acciones button{ border:1px solid rgba(255,255,255,.25); background:rgba(255,255,255,.08); color:inherit;
  border-radius:999px; padding:.3rem .8rem; font-size:.72rem; cursor:pointer }
.nosupo-form{ margin-top:.7rem; display:flex; flex-direction:column; gap:.5rem }
.nosupo-form textarea{ width:100%; box-sizing:border-box; min-height:4rem; resize:vertical; background:rgba(255,255,255,.06); color:inherit;
  border:1px solid rgba(255,255,255,.2); border-radius:8px; padding:.5rem .6rem; font:inherit; font-size:1rem }
.nosupo-form textarea::placeholder{ color:inherit; opacity:.7 }
.nosupo-form .tarjeta-acciones{ margin-top:0; gap:.5rem; flex-wrap:wrap }
.tab-vacio{ padding:2rem; text-align:center; opacity:.65; font-size:.9rem }
.resumen-tab{ padding:1.2rem 1.4rem; white-space:pre-wrap; font-size:.88rem; line-height:1.6; max-width:48rem }
@media (max-width:760px){
  .tablero{ padding:1rem; border-radius:16px }
  .kpis{ grid-template-columns:repeat(2, minmax(0,1fr)) }
  .semana{ gap:.15rem; padding:.25rem }
  .dia-nombre{ font-size:.52rem; letter-spacing:.06em }
  .dia-num{ font-size:1rem }
  .vis{ grid-template-columns:3.6rem 1fr auto; padding:.8rem }
  .vis-dato{ grid-column:2 / -1 }
  .vis-lado{ grid-column:3; grid-row:1 }
  .vis-claves{ grid-column:1 / -1 }
}

.seccion-rotulo{
  font-family:var(--display); font-size:.72rem; font-weight:700;
  letter-spacing:.14em; text-transform:uppercase; color:var(--chrome);
  margin:2.6rem 0 1rem;
}
.seccion-rotulo:first-of-type{ margin-top:1.4rem }
.seccion-nota{
  margin:-.6rem auto 1.2rem; max-width:44rem;
  font-size:.72rem; line-height:1.6; color:var(--apagado);
}

/* LOS NÚMEROS GRANDES. Pocos y grandes: son los que se miran de reojo
   para saber si la semana viene bien. */
.cifras{
  display:grid; gap:.6rem;
  grid-template-columns:repeat(auto-fit,minmax(10rem,1fr));
}
.cifra{
  border:1px solid var(--linea); border-radius:3px; background:var(--panel);
  padding:1rem 1.1rem; display:grid; gap:.3rem;
}
.cifra .n{
  font-family:var(--display); font-size:1.5rem; font-weight:700;
  letter-spacing:.02em; color:var(--chrome); font-variant-numeric:tabular-nums;
}
.cifra .q{
  font-size:.5rem; font-weight:700; letter-spacing:.16em;
  text-transform:uppercase; color:var(--apagado);
}

/* EL PÚBLICO, EN BARRAS Y NO EN TORTA. Lo que importa es comparar
   tramos entre sí —cuánto pesa 45-54 contra 25-34— y una barra se
   compara de un vistazo; una torta hay que descifrarla. */
.publico{ display:grid; gap:2rem; grid-template-columns:repeat(auto-fit,minmax(16rem,1fr)) }

/* LOS RANKINGS. Misma barra que el público: una sola serie, un solo
   color. Pintar cada barra de un tono distinto segun su largo seria
   decir dos veces lo mismo y gastar el unico canal libre que queda.

   DOS GRAFICOS Y NO UNO CON DOS ESCALAS. Envios y alcance se miden en
   ordenes distintos —decenas contra decenas de miles— y meterlos en un
   mismo eje inventa una relacion que no esta en los datos. */
.rankings{ display:grid; gap:2.4rem; grid-template-columns:repeat(auto-fit,minmax(18rem,1fr)) }
.ranking .barra-fila .arriba span:first-child{
  overflow:hidden; text-overflow:ellipsis; white-space:nowrap; max-width:14rem;
}
.publico h3{
  font-size:.5rem; font-weight:700; letter-spacing:.16em;
  text-transform:uppercase; color:var(--apagado); margin:0 0 .8rem;
}
.barra-fila{ display:grid; gap:.35rem; margin-bottom:.6rem }
.barra-fila .arriba{
  display:flex; justify-content:space-between; gap:.8rem;
  font-size:.72rem; color:var(--chrome);
}
.barra-fila .arriba b{ font-weight:600; font-variant-numeric:tabular-nums; color:var(--apagado) }
/* EL display:block EN LOS DOS NO ES DECORATIVO. Son <span>, o sea
   elementos en línea, y a un elemento en línea el alto y el ancho no le
   aplican: la barra existía en el marcado y no se dibujaba. El riel se
   salvaba por ser hijo de una grilla; el relleno no. */
.barra-riel{
  display:block; height:4px; background:rgba(var(--tinta),.07);
  border-radius:100px; overflow:hidden;
}
.barra-fill{ display:block; height:100%; background:var(--chrome); border-radius:100px }

/* LA TABLA DE PUBLICACIONES.
   Tabla y no tarjetas: son veinte filas de los mismos siete números, y
   lo que se hace con eso es COMPARAR. En tarjetas, comparar la columna
   de envíos entre dos reels obliga a buscarla en cada una. */
.tabla-envoltura{ overflow-x:auto; margin-top:.4rem }
.tabla{ width:100%; border-collapse:collapse; min-width:46rem }
.tabla th{
  text-align:right; padding:.5rem .6rem; border-bottom:1px solid var(--linea);
  font-size:.46rem; font-weight:700; letter-spacing:.14em;
  text-transform:uppercase; color:var(--apagado); white-space:nowrap;
}
.tabla th:first-child{ text-align:left }
/* La tabla se ordena por la columna que toques. Viene por fecha, que es
   como uno la lee, pero la pregunta real suele ser "cual anduvo mejor"
   y eso es ordenar por envios. */
.tabla th[data-orden]{ cursor:pointer; user-select:none }
.tabla th[data-orden]:hover{ color:var(--chrome) }
.tabla th[aria-sort]{ color:var(--chrome) }
.tabla td{
  padding:.7rem .6rem; border-bottom:1px solid rgba(var(--tinta),.06);
  text-align:right; font-size:.8rem; font-variant-numeric:tabular-nums;
  color:var(--chrome); white-space:nowrap;
}
.tabla td:first-child{ text-align:left; white-space:normal }
.tabla tr:hover td{ background:rgba(var(--tinta),.025) }
/* Un número que no vino no es un cero: es que Instagram no lo da para
   ese tipo de publicación. Se dibuja distinto para no leerlo mal. */
.tabla .nada{ color:rgba(var(--tinta),.2) }

/* LOS ENVÍOS VAN DESTACADOS. De todas las columnas, es la que decide a
   quién le llega el reel — y es la que nadie mira. */
.tabla .envios{ color:var(--chrome); font-weight:600 }
.tabla th.envios{ color:var(--chrome) }

.pieza{ display:flex; align-items:center; gap:.7rem; min-width:16rem }
.pieza img,
.pieza .sinfoto{
  width:3rem; height:3rem; object-fit:cover; border-radius:3px;
  background:var(--hueco); flex:none; border:1px solid var(--linea);
}
.pieza .texto{ display:grid; gap:.2rem; min-width:0 }
.pieza .texto a{
  color:var(--chrome); text-decoration:none; font-size:.76rem; line-height:1.35;
  display:-webkit-box; -webkit-line-clamp:2; -webkit-box-orient:vertical;
  overflow:hidden;
}
.pieza .texto a:hover{ text-decoration:underline }
.pieza .texto small{ font-size:.56rem; letter-spacing:.1em; color:var(--apagado) }

/* ── la barra de progreso ──
   Lo que tarda tiene que decir que esta trabajando y cuanto falta. Una
   pantalla quieta diez segundos se lee como rota, y el que mira
   recarga o aprieta de nuevo — que es justo lo que no hay que hacer. */
.barra-estado{ display:grid; gap:.45rem; max-width:30rem; margin:0 auto 1.4rem }
.barra-estado-texto{
  font-size:.56rem; font-weight:600; letter-spacing:.14em;
  text-transform:uppercase; color:var(--apagado);
}
.barra-estado .barra-fill{ transition:width .4s var(--ease) }

/* PROBAR LA IA: EL VEREDICTO PRIMERO, DESPUES EL TEXTO.
   Lo que se viene a buscar acá es una sola cosa — a este le escribe o no
   le escribe. Eso va arriba, corto y en mayusculas. El texto que
   hubiera mandado va abajo, en tipografia mas chica: importa, pero
   recien cuando ya se sabe de que lado cayo. */
.probar{ margin:1.6rem auto 0; max-width:52rem; border-top:1px solid var(--linea); padding-top:1.2rem }
.probar .nota{ margin:.5rem 0 0 }
.decision{
  border:1px solid var(--linea); border-radius:3px; background:var(--panel);
  padding:.75rem .85rem; margin:.7rem 0 0; display:grid; gap:.4rem;
}
.decision .quien{
  display:flex; flex-wrap:wrap; gap:.5rem; align-items:baseline;
  font-size:.56rem; font-weight:700; letter-spacing:.14em;
  text-transform:uppercase;
}
.decision .veredicto{ color:var(--apagado) }
/* Le escribe: lleno. No le escribe: apenas marcado. En este panel lo
   relleno es lo que pasa y lo tenue es lo que no. */
.decision .veredicto--si{
  color:var(--void); background:var(--chrome);
  padding:.25em .55em; border-radius:100px;
}
.decision .dijo{ font-size:.8rem; color:var(--apagado); font-style:italic }
.decision .diria{ font-size:.85rem; line-height:1.5; white-space:pre-wrap }
.decision .diria--no{ opacity:.45 }
/* De cuando es lo que se esta viendo. Un dato viejo a la vista le gana
   a uno nuevo dentro de quince segundos, pero solo si dice su fecha. */
.leido{
  font-size:.56rem; letter-spacing:.1em; color:var(--apagado);
  margin:-.6rem 0 1.4rem;
}

/* ── GASTO DE LA IA (Maxi, 24/11) ── */
.gi-cifras{ display:grid; gap:.8rem; grid-template-columns:repeat(auto-fit, minmax(10rem,1fr)); margin:1rem 0 1.2rem }
.gi-cifra{ padding:1rem; border-radius:16px; background:rgba(0,0,0,.2); border:1px solid rgba(255,255,255,.1) }
.gi-cifra span{ display:block; font-size:.62rem; letter-spacing:.08em; text-transform:uppercase; opacity:.65 }
.gi-cifra b{ display:block; font-family:var(--display); font-size:1.6rem; margin:.25rem 0 .1rem }
.gi-cifra small{ font-size:.68rem; opacity:.7 }
.gi-cifra--mal{ border-color:#ff8f7a; background:rgba(255,120,95,.14) }
.gi-cifra--ojo{ border-color:#f0c83c; background:rgba(240,200,60,.1) }
.gi-alerta{ padding:.8rem 1rem; border-radius:14px; background:rgba(255,120,95,.18); border:1px solid #ff8f7a; margin-top:1rem; font-size:.82rem }
.gi-fila{ display:grid; grid-template-columns:4.2rem 1fr 4.6rem; gap:.7rem; align-items:center; width:100%; padding:.35rem 0; border:0; background:none; color:inherit; font:inherit; font-size:.76rem; text-align:left; cursor:pointer }
.gi-riel{ height:.8rem; border-radius:999px; background:rgba(255,255,255,.08); overflow:hidden }
.gi-riel i{ display:block; height:100%; border-radius:999px; background:#ffd9b0; transition:width .5s ease }
.gi-fila em{ font-style:normal; text-align:right; font-variant-numeric:tabular-nums }
.gi-detalle{ margin:.1rem 0 .7rem 4.9rem; font-size:.72rem; opacity:.85 }
.gi-detalle div{ display:flex; justify-content:space-between; gap:1rem; padding:.12rem 0 }
.gi-saldo{ display:flex; gap:.5rem; flex-wrap:wrap; align-items:center; margin:1.2rem 0 .5rem; font-size:.78rem }
.gi-saldo input{ width:7rem; padding:.45rem .7rem; border-radius:10px; border:1px solid rgba(255,255,255,.25); background:rgba(0,0,0,.2); color:inherit; font:inherit; font-size:16px }
.gi-nota{ font-size:.68rem; opacity:.65; line-height:1.6 }

/* ── RETARGETING (Maxi, 24/11) ── el mismo vidrio de la agenda */
.rt .tab-sub{ text-transform:none }
.rt-cabeza-acc{ display:flex; gap:.5rem; align-items:center }
.rt-btn{ border:1px solid rgba(255,255,255,.25); background:rgba(255,255,255,.08); color:inherit; border-radius:999px;
  padding:.5rem 1rem; font:inherit; font-size:.76rem; cursor:pointer; backdrop-filter:blur(12px); transition:background .2s var(--ease), transform .2s var(--ease) }
.rt-btn:hover{ background:rgba(255,255,255,.16) }
.rt-btn:active{ transform:scale(.97) }
.rt-btn:disabled{ opacity:.4; cursor:default }
.rt-btn--claro{ background:#f4efe9; color:#1b1714; border-color:#f4efe9; font-weight:600 }
.rt-btn--claro:hover{ background:#fff }
.rt-btn--naranja{ background:#e0884a; border-color:#e0884a; color:#fff; font-weight:600 }
.rt-btn--chico{ padding:.28rem .7rem; font-size:.68rem }
.rt-grilla{ display:grid; gap:1rem; grid-template-columns:repeat(auto-fill, minmax(19rem,1fr)) }
.rt-camp{ position:relative; overflow:hidden; border-radius:18px; cursor:pointer; text-align:left; color:inherit; font:inherit; padding:0;
  background:rgba(255,255,255,.07); border:1px solid rgba(255,255,255,.14); backdrop-filter:blur(16px);
  transition:transform .3s var(--ease), border-color .3s var(--ease), background .3s var(--ease); animation:rtSube .5s var(--ease) both }
.rt-camp:hover{ transform:translateY(-3px); border-color:rgba(255,217,176,.45); background:rgba(255,255,255,.1) }
.rt-camp-foto{ height:9.5rem; background:#000 center/cover no-repeat; position:relative }
.rt-camp-foto::after{ content:''; position:absolute; inset:0; background:linear-gradient(180deg, transparent 35%, rgba(27,23,20,.92)) }
.rt-camp-titulo{ position:absolute; left:1rem; right:1rem; bottom:.7rem; z-index:1; font-family:var(--display); font-size:1rem;
  font-weight:700; letter-spacing:.08em; text-transform:uppercase }
.rt-camp-cuerpo{ padding:.9rem 1rem 1rem; display:grid; gap:.7rem }
.rt-camp-fila{ display:flex; justify-content:space-between; align-items:center; gap:.5rem; font-size:.7rem; opacity:.8 }
.rt-mini{ display:grid; grid-template-columns:repeat(4,1fr); gap:.4rem }
.rt-mini div{ padding:.45rem .5rem; border-radius:10px; background:rgba(0,0,0,.2); border:1px solid rgba(255,255,255,.08) }
.rt-mini b{ display:block; font-family:var(--display); font-size:1.05rem }
.rt-mini span{ font-size:.55rem; letter-spacing:.08em; text-transform:uppercase; opacity:.6 }
.rt-estado{ display:inline-flex; align-items:center; gap:.4rem; padding:.28rem .65rem; border-radius:999px; font-size:.64rem;
  font-weight:600; letter-spacing:.04em; border:1px solid currentColor; white-space:nowrap }
.rt-estado::before{ content:''; width:6px; height:6px; border-radius:50%; background:currentColor }
.rt-estado--simulacro{ color:#9cc7ff; background:rgba(156,199,255,.1) }
.rt-estado--esperando_meta{ color:#f0c83c; background:rgba(240,200,60,.1) }
.rt-estado--enviando{ color:#8fd6a8; background:rgba(143,214,168,.1); animation:rtLate 1.6s ease-in-out infinite }
.rt-estado--terminada{ color:rgba(244,239,233,.6) }
.rt-vacio{ padding:3rem 1rem; text-align:center; opacity:.7; font-size:.9rem; line-height:1.7 }
.rt-volver{ border:0; background:none; color:#ffd9b0; font:inherit; font-size:.78rem; cursor:pointer; padding:0; margin-bottom:1rem }
.rt-hero{ display:grid; grid-template-columns:minmax(0,1.6fr) minmax(12rem,1fr); gap:1rem; margin-bottom:1.2rem }
.rt-hero-info{ padding:1.1rem 1.2rem; display:grid; gap:.7rem; align-content:start }
.rt-hero-auto{ font-family:var(--display); font-size:1.3rem; font-weight:700; letter-spacing:.08em; text-transform:uppercase }
.rt-hero-precio{ font-size:.95rem; color:#ffcf9f }
.rt-hero-acc{ display:flex; flex-wrap:wrap; gap:.45rem }
.rt-video{ border-radius:16px; overflow:hidden; background:#000; border:1px solid rgba(255,255,255,.14); display:grid; place-items:center; min-height:12rem }
.rt-video video{ width:100%; max-height:22rem; display:block; object-fit:contain; background:#000 }
.rt-video .rt-vacio{ padding:1.5rem }
.rt-progreso{ padding:.9rem 1.1rem; margin-bottom:1.2rem; display:grid; gap:.55rem }
.rt-riel{ height:8px; border-radius:999px; background:rgba(255,255,255,.1); overflow:hidden }
.rt-riel span{ display:block; height:100%; border-radius:999px; background:linear-gradient(90deg,#e0884a,#ffcf9f); transition:width .6s var(--ease) }
.rt-progreso-txt{ display:flex; justify-content:space-between; gap:1rem; font-size:.74rem; opacity:.85; flex-wrap:wrap; align-items:center }
.rt-kpis{ display:grid; grid-template-columns:repeat(6, minmax(0,1fr)); gap:.6rem; margin-bottom:1.2rem }
.rt-kpi{ padding:.75rem .85rem; border-radius:14px; background:rgba(255,255,255,.06); border:1px solid rgba(255,255,255,.12); cursor:pointer;
  text-align:left; color:inherit; font:inherit; transition:background .2s var(--ease), border-color .2s var(--ease) }
.rt-kpi:hover{ background:rgba(255,255,255,.1) }
.rt-kpi[aria-pressed="true"]{ background:#f4efe9; color:#1b1714; border-color:#f4efe9 }
.rt-kpi b{ display:block; font-family:var(--display); font-size:1.5rem; line-height:1.1 }
.rt-kpi span{ font-size:.6rem; letter-spacing:.08em; text-transform:uppercase; opacity:.7 }
.rt-kpi small{ display:block; font-size:.58rem; opacity:.55; margin-top:.15rem }
.rt-barra-lista{ display:flex; justify-content:space-between; align-items:center; gap:1rem; flex-wrap:wrap; padding:.8rem 1rem; margin-bottom:.9rem }
.rt-barra-lista p{ margin:0; font-size:.8rem; line-height:1.5; opacity:.9 }
.rt-barra-lista b{ color:#ffcf9f }
.rt-personas{ display:grid; gap:.7rem }
.rt-p{ display:grid; grid-template-columns:minmax(0,1fr) minmax(0,1.05fr); gap:1rem; padding:1rem 1.1rem; border-radius:16px;
  background:rgba(255,255,255,.07); border:1px solid rgba(255,255,255,.12); backdrop-filter:blur(16px); animation:rtSube .45s var(--ease) both }
.rt-p--sacado{ opacity:.45 }
.rt-p-cabeza{ display:flex; align-items:center; gap:.7rem; margin-bottom:.6rem }
.rt-p-cabeza b{ font-size:.95rem }
.rt-p-cabeza small{ display:block; font-size:.62rem; letter-spacing:.08em; text-transform:uppercase; opacity:.55 }
.rt-conf{ margin-left:auto; font-size:.62rem; padding:.2rem .5rem; border-radius:999px; background:rgba(0,0,0,.25); border:1px solid rgba(255,255,255,.1); white-space:nowrap }
.rt-dato{ font-size:.8rem; line-height:1.5; margin:.35rem 0 }
.rt-dato small{ display:block; font-size:.56rem; letter-spacing:.14em; text-transform:uppercase; opacity:.5 }
.rt-cita{ border-left:2px solid #e0884a; padding:.15rem 0 .15rem .6rem; font-style:italic; opacity:.9 }
.rt-p-acc{ display:flex; flex-wrap:wrap; gap:.4rem; margin-top:.7rem; align-items:center }
.rt-p-acc select{ background:rgba(0,0,0,.3); color:inherit; border:1px solid rgba(255,255,255,.2); border-radius:999px; padding:.28rem .6rem; font:inherit; font-size:.68rem }
.rt-wa{ border-radius:14px; padding:.7rem; background:#0b141a; border:1px solid rgba(255,255,255,.08); align-self:start }
.rt-burbuja{ max-width:22rem; border-radius:10px 10px 10px 4px; overflow:hidden; background:#202c33; color:#e9edef; box-shadow:0 1px 2px rgba(0,0,0,.4) }
.rt-burbuja-video{ height:7rem; background:#111 center/cover; display:grid; place-items:center; font-size:1.6rem; color:#fff; position:relative }
.rt-burbuja-video video{ position:absolute; inset:0; width:100%; height:100%; object-fit:cover; opacity:.85 }
.rt-burbuja-video span{ position:relative; z-index:1; width:2.6rem; height:2.6rem; border-radius:50%; background:rgba(0,0,0,.55); display:grid; place-items:center; font-size:1rem }
.rt-burbuja-texto{ padding:.55rem .7rem .4rem; font-size:.8rem; line-height:1.45; white-space:pre-wrap }
.rt-burbuja-texto mark{ background:rgba(224,136,74,.25); color:#ffd9b0; border-radius:4px; padding:0 .15rem }
.rt-burbuja-hora{ text-align:right; font-size:.6rem; opacity:.5; padding:0 .6rem .4rem }
.rt-burbuja-boton{ border-top:1px solid rgba(255,255,255,.08); text-align:center; padding:.45rem; font-size:.78rem; color:#53bdeb }
.rt-sin-msj{ font-size:.78rem; opacity:.65; padding:.6rem; text-align:center }
.rt-linea{ display:flex; gap:.4rem; margin-top:.5rem }
.rt-linea input{ flex:1; min-width:0; background:rgba(0,0,0,.3); color:inherit; border:1px solid rgba(255,255,255,.2); border-radius:999px; padding:.35rem .75rem; font:inherit; font-size:.74rem }
.rt-envio{ font-size:.66rem; padding:.22rem .55rem; border-radius:999px; border:1px solid currentColor }
.rt-envio--enviado,.rt-envio--entregado{ color:#9cc7ff } .rt-envio--leido{ color:#8fd6a8 } .rt-envio--respondido{ color:#ffcf9f }
.rt-envio--fallido{ color:#ff8f8f } .rt-envio--salteado{ color:rgba(244,239,233,.6) }
.rt-ajustes{ padding:1rem 1.1rem; margin-top:1.4rem; display:grid; gap:.9rem }
.rt-ajustes h3{ margin:0; font-size:.7rem; letter-spacing:.14em; text-transform:uppercase; opacity:.7 }
.rt-ajustes-fila{ display:flex; flex-wrap:wrap; gap:.6rem; align-items:center; font-size:.8rem }
.rt-ajustes input[type=number]{ width:5rem; background:rgba(0,0,0,.3); color:inherit; border:1px solid rgba(255,255,255,.2); border-radius:999px; padding:.35rem .7rem; font:inherit }
.rt-plantillas{ display:grid; gap:.6rem; grid-template-columns:repeat(auto-fill, minmax(15rem,1fr)) }
.rt-plantilla{ padding:.7rem .8rem; border-radius:12px; background:rgba(0,0,0,.22); border:1px solid rgba(255,255,255,.08); font-size:.72rem; line-height:1.45; white-space:pre-wrap }
.rt-plantilla b{ display:block; font-size:.62rem; letter-spacing:.06em; opacity:.7; margin-bottom:.3rem; white-space:normal }
.rt-modal{ position:fixed; inset:0; z-index:50; display:grid; place-items:center; background:rgba(0,0,0,.6); backdrop-filter:blur(6px); padding:1rem; animation:rtAparece .25s ease both }
.rt-modal-caja{ width:min(32rem,100%); max-height:85vh; overflow:auto; border-radius:20px; padding:1.3rem; color:#f4efe9;
  background:radial-gradient(60% 50% at 15% 10%, rgba(214,150,92,.4), transparent 70%), #1b1714; border:1px solid rgba(255,255,255,.14) }
.rt-modal-caja h3{ margin:0 0 .4rem; font-family:var(--display); letter-spacing:.1em; text-transform:uppercase; font-size:1rem }
.rt-modal-caja p{ font-size:.82rem; opacity:.8; line-height:1.5 }
.rt-autos{ display:grid; gap:.45rem; margin:1rem 0 }
.rt-auto{ display:flex; justify-content:space-between; gap:1rem; padding:.7rem .9rem; border-radius:12px; cursor:pointer; text-align:left;
  background:rgba(255,255,255,.07); border:1px solid rgba(255,255,255,.12); color:inherit; font:inherit; font-size:.84rem }
.rt-auto:hover{ background:rgba(255,255,255,.14) }
.rt-auto span{ opacity:.6 }
.rt-chips-hist{ margin-bottom:1rem }
@keyframes rtSube{ from{ opacity:0; transform:translateY(10px) } to{ opacity:1; transform:none } }
@keyframes rtAparece{ from{ opacity:0 } to{ opacity:1 } }
@keyframes rtLate{ 50%{ opacity:.55 } }
@media (max-width:860px){
  .rt-hero{ grid-template-columns:1fr }
  .rt-kpis{ grid-template-columns:repeat(3, minmax(0,1fr)) }
  .rt-p{ grid-template-columns:1fr }
}

.oculto{ display:none !important }
.vacio{ padding:4rem 1rem; text-align:center; color:var(--apagado); font-size:.85rem }
</style>
</head>
<body>

<!-- ENTRAR -->
<section class="entrar" id="pantallaEntrar">
  <img src="/assets/logo/logo-apilado-blanco.svg" alt="Manna Motors Selected">
  <p class="rotulo">Panel de administración</p>
  <form id="formEntrar" style="display:grid;gap:1.2rem;width:min(20rem,84vw);margin:0 auto">
    <input type="password" id="clave" placeholder="Contraseña" autocomplete="current-password" required>
    <button class="btn btn--fuerte" type="submit">Entrar</button>
  </form>
</section>

<!-- PANEL -->
<div id="pantallaPanel" class="oculto">
  <header class="barra">
    <!-- Dos archivos y no un filtro CSS: el logo tiene version negra
         dibujada, y una inversion por filtro le cambiaria los grises
         del isotipo. El que no corresponde se esconde por CSS. -->
    <img class="logo logo--noche" src="/assets/logo/logo-horizontal-blanco.svg" alt="Manna Motors Selected">
    <img class="logo logo--dia" src="/assets/logo/logo-horizontal-negro.svg" alt="" aria-hidden="true">
    <div class="der">
      <!-- NOCHE O DIA. Dice a donde vas, no donde estas: un boton que
           dice "Noche" cuando ya es de noche no se sabe si informa o
           promete. El icono acompana pero no manda, por si el ancho del
           celular se come el texto. -->
      <button class="btn" id="tema" type="button" aria-live="polite">
        <span aria-hidden="true">☀</span> <span id="temaTexto">Modo día</span>
      </button>
      <button class="btn" id="verSitio" type="button">Ver el sitio</button>
      <button class="btn" id="salir" type="button">Salir</button>
    </div>
  </header>

  <!-- LISTA -->
  <main class="hoja" id="vistaLista">
    <div style="display:flex;align-items:center;justify-content:space-between;gap:1rem;flex-wrap:wrap">
      <div class="pestanias">
        <button class="pestania" type="button" id="pesAvisos" aria-pressed="false">Agenda</button>
        <button class="pestania" type="button" id="pesAutos" aria-pressed="true">Autos</button>
        <button class="pestania" type="button" id="pesMedios" aria-pressed="false">Imágenes del sitio</button>
        <button class="pestania" type="button" id="pesBandeja" aria-pressed="false">Mensajes</button>
        <button class="pestania" type="button" id="pesNumeros" aria-pressed="false">Instagram</button>
        <button class="pestania" type="button" id="pesRetargeting" aria-pressed="false">Retargeting</button>
        <button class="pestania" type="button" id="pesGasto" aria-pressed="false">Gasto IA</button>
      </div>
      <div style="display:flex;gap:.5rem;flex-wrap:wrap">
        <button class="btn" id="fotosWA" type="button" title="Arma la foto que usa WhatsApp en la vista previa de cada auto">Fotos para WhatsApp</button>
        <button class="btn" id="ordenar" type="button">Ordenar</button>
        <button class="btn oculto" id="cancelarOrden" type="button">Cancelar</button>
        <button class="btn btn--fuerte oculto" id="guardarOrden" type="button">Guardar orden</button>
        <button class="btn btn--fuerte" id="nuevo" type="button">Cargar un auto</button>
      </div>
    </div>
    <div class="filtros" id="filtros"></div>
    <div class="grilla" id="grilla"></div>
    <div class="vacio oculto" id="sinAutos">Todavía no hay autos cargados.</div>

    <!-- LOS AVISOS DEL BOT PARA MAXI (31/10): hoy en el salón, mañana,
         el resumen, las consultas que esperan respuesta, lo que pasa al
         equipo. Lo más nuevo arriba. -->
    <section id="zonaAvisos" class="oculto">
      <div class="tablero">
        <div class="tab-cabeza">
          <div>
            <div class="tab-titulo">Agenda</div>
            <div class="tab-sub" id="tabHoy"></div>
          </div>
          <button class="tab-refrescar" type="button" id="tabRefrescar" title="Actualizar">↻</button>
        </div>
        <nav class="tab-chips" id="tabChips">
          <button type="button" data-v="calendario" aria-pressed="true">Calendario</button>
          <button type="button" data-v="hacer">Para hacer <span></span></button>
          <button type="button" data-v="responder">Responder <span></span></button>
          <button type="button" data-v="tasar">Para tasar <span></span></button>
          <button type="button" data-v="consultas">Consultas <span></span></button>
          <button type="button" data-v="nosupo">No supo contestar <span></span></button>
          <button type="button" data-v="resumen">Resumen</button>
          <button type="button" data-v="todo">Todo</button>
        </nav>
        <div id="tabCuerpo"></div>
      </div>
    </section>

    <!-- LAS IMÁGENES FIJAS DE LA HOME -->
    <section id="zonaMedios" class="oculto">
      <p class="aclara">
        Las fotos fijas de la página de inicio, en el orden en el que
        aparecen. Casi todas se ven con una forma distinta en la compu y
        en el celular —el fondo del collage es apaisado en una y vertical
        en la otra— así que cada pantalla lleva su propio archivo:
        elegí cuál estás cambiando acá abajo. Debajo de cada una dice qué
        forma le queda mejor. El video del collage además admite .mp4.
      </p>

      <div class="pastillas" id="pantallas">
        <button class="pastilla" type="button" data-pantalla="compu" aria-pressed="true">Computadora</button>
        <button class="pastilla" type="button" data-pantalla="celular" aria-pressed="false">Celular</button>
      </div>
      <div class="medios" id="medios"></div>
      <input type="file" id="archivoMedio" accept="image/*" hidden>
    </section>

    <!-- LOS NUMEROS DE INSTAGRAM.
         Tres bloques, en el orden en que uno pregunta: como vengo, a
         quien le llego, que funciono. No en el orden en que la API los
         devuelve. -->
    <section id="zonaNumeros" class="oculto">
      <p class="aclara">
        Lo que Instagram sabe de la cuenta, leido directo de su API.
        Tarda unos segundos: son muchas consultas, una por publicacion.
      </p>

      <div class="barra-estado oculto" id="progresoNum">
        <span class="barra-estado-texto" id="progresoNumTexto"></span>
        <span class="barra-riel"><span class="barra-fill" id="progresoNumFill" style="width:0%"></span></span>
      </div>
      <p class="leido oculto" id="leidoNum"></p>

      <h2 class="seccion-rotulo">La cuenta</h2>
      <div class="cifras" id="cifras"></div>

      <h2 class="seccion-rotulo">Tu publico</h2>
      <p class="seccion-nota">
        Quienes te siguen. Es contra esto que se mide si un reel le llego
        a quien tenia que llegarle.
      </p>
      <div class="publico" id="publico"></div>

      <h2 class="seccion-rotulo">Que anduvo mejor</h2>
      <p class="seccion-nota">
        Las diez mejores de cada cosa. Son dos graficos y no uno porque
        envios y alcance se cuentan en ordenes distintos: juntarlos en un
        mismo eje inventaria una relacion que no existe.
      </p>
      <div class="rankings" id="rankings"></div>

      <h2 class="seccion-rotulo">Las publicaciones</h2>
      <p class="seccion-nota">
        De todas las columnas, mira <strong>envios</strong>: es la que
        decide a quien le llega el reel, y es la que nadie mira. Las
        celdas apagadas son metricas que Instagram no da para ese tipo de
        publicacion, no ceros.
      </p>
      <div class="tabla-envoltura">
        <table class="tabla" id="tablaMedia"></table>
      </div>
      <div class="vacio oculto" id="sinNumeros">No se pudieron leer las estadisticas.</div>
    </section>

    <!-- LOS MENSAJES DE WHATSAPP, INSTAGRAM Y MESSENGER -->
    <!-- CUÁNTO GASTA LA IA POR DÍA. Las cuentas las hace src/gasto.js. -->
    <section id="zonaGasto" class="oculto">
      <div class="tablero rt">
        <div class="tab-cabeza">
          <div>
            <div class="tab-titulo">Gasto de la IA</div>
            <div class="tab-sub">Lo que consume Claudio, en dólares, por día.</div>
          </div>
          <button class="rt-btn rt-btn--chico" type="button" id="giRefrescar">Actualizar</button>
        </div>
        <div id="giCuerpo"></div>
        <form class="gi-saldo" id="giSaldo">
          <label for="giMonto">Saldo que ves hoy en la cuenta de la IA: USD</label>
          <input id="giMonto" type="number" min="0" step="0.01" inputmode="decimal" required>
          <button class="rt-btn rt-btn--claro" type="submit">Guardar</button>
        </form>
        <p class="gi-nota">Es una estimación con los precios publicados; la cifra oficial está en la consola de Anthropic. Cuenta desde que se publicó este contador. Cada vez que cargues plata, poné acá el saldo nuevo.</p>
      </div>
    </section>

    <!-- RETARGETING (Maxi, 24/11): una tarjeta por campaña, cada una con
         sus listas. Mismo tablero de vidrio que la agenda. Nada sale sin
         que Maxi apruebe la lista y apague el simulacro. -->
    <section id="zonaRetargeting" class="oculto">
      <div class="tablero rt">
        <div class="tab-cabeza">
          <div>
            <div class="tab-titulo">Retargeting · Campañas</div>
            <div class="tab-sub" id="rtSub">Cada auto es una campaña. Nada sale sin tu OK.</div>
          </div>
          <div class="rt-cabeza-acc">
            <button class="rt-btn rt-btn--claro" type="button" id="rtNueva">+ Nueva campaña</button>
            <button class="tab-refrescar" type="button" id="rtRefrescar" title="Actualizar">↻</button>
          </div>
        </div>
        <div id="rtCuerpo"></div>
      </div>
    </section>

    <section id="zonaBandeja" class="oculto">
      <!-- SIN EXPLICACION NI FILTROS NI EMBUDO.
           Esto era una parrafada, cuatro pastillas de canal y una tabla
           de embudo. Se fue todo: lo unico que se hace en esta pantalla
           es leer lo que entro y contestarlo, y cada cosa de mas en el
           camino es una cosa de mas que leer antes de llegar ahi.

           El embudo se saco porque medía un pedazo: las ventas se
           cierran por WhatsApp, asi que contar etapas sobre lo que pasa
           en Instagram daba un numero que parecia el embudo y no lo era.
           Un dato parcial leido como total confunde mas que no tenerlo.

           Y el boton de traer el historial tambien: lo nuevo entra solo
           por el webhook y lo viejo se trae por detras sin que nadie
           apriete nada. -->

      <!-- CÓMO CONTESTA EL BOT, POR CANAL.
           Borrador: escribe y espera a que alguien lo mande desde acá.
           Automático: contesta solo, dentro del horario si hay uno.
           Arranca todo en borrador y se prende canal por canal. -->
      <!-- EL INTERRUPTOR DE LA IA, Y NADA MAS.
           Aca habia cinco controles: un selector por canal, dos de
           horario y un boton de guardar. Con la IA apagada estaban todos
           grises, y con la IA prendida eran cinco decisiones para lo que
           en la practica es una sola: contesta sola, si o no.

           Lo unico que hay que poder tocar con urgencia es apagarla. Si
           el bot empieza a decir cualquier cosa, el que lo ve no es el
           que programa: tiene que frenarlo desde el telefono, sin
           buscar. Por eso queda un punto de luz, una frase y un boton.

           El punto dice el estado de un vistazo y la frase lo dice con
           palabras, porque un color solo no alcanza. Y el boton nombra
           lo que va a pasar al apretarlo, no lo que esta pasando: un
           boton que dice "Apagada" no se sabe si informa o promete. -->
      <div class="interruptor" id="interruptorIA" hidden>
        <span class="interruptor-luz"></span>
        <span class="interruptor-texto">
          <strong id="estadoIA">La IA está apagada</strong>
          <small id="detalleIA">Contestás vos. No sale ningún mensaje solo.</small>
        </span>
        <button class="btn" id="palancaIA" type="button">Prender</button>
      </div>

      <!-- WHATSAPP DE DÍA, ADENTRO DEL DE ARRIBA. Con la IA apagada no
           se ve: no decide nada y leerlo al lado de "La IA está apagada"
           hace dudar de cuál de los dos manda. Con la IA prendida
           aparece sangrado, que es lo que muestra que depende de ella. -->
      <div class="interruptor interruptor--hijo" id="interruptorWA" hidden>
        <span class="interruptor-texto">
          <strong id="estadoWA">WhatsApp de día: lo atienden ustedes</strong>
          <small id="detalleWA">De 8 a 20 la IA no contesta WhatsApp. De noche sí.</small>
        </span>
        <button class="btn" id="palancaWA" type="button">Prender de día</button>
      </div>

      <details id="cajaAprendido" hidden>
        <summary>Lo que le enseñaste al bot en las charlas</summary>
        <ul id="listaAprendido"></ul>
      </details>

      <div class="barra-estado oculto" id="progreso">
        <span class="barra-estado-texto" id="progresoTexto"></span>
        <span class="barra-riel"><span class="barra-fill" id="progresoFill" style="width:0%"></span></span>
      </div>

      <!-- PARA TASAR: los autos que dejaron para evaluar, en permuta o en
           consignación. La IA los marca sola; este botón los deja solos
           en la lista.
           IMPORTANTES: la misma lista que la etiqueta de WhatsApp, pero la
           lleva el servidor: sigue completa aunque se corten las etiquetas. -->
      <div class="nota oculto" id="etiquetasCortadas" role="status"></div>
      <div class="filtros-bandeja">
        <button class="btn" type="button" id="filtroImportantes" aria-pressed="false">Importantes</button>
        <button class="btn" type="button" id="filtroTasar" aria-pressed="false">Para tasar</button>
      </div>

      <div class="bandeja" id="chats"></div>
      <div class="vacio oculto" id="sinChats">Todavía no entró ningún mensaje.</div>

      <!-- PROBAR LA IA SIN MANDAR NADA.
           La IA contesta sola, y lo que manda ya no se puede revisar
           antes. Esto corre la misma decision sobre las conversaciones
           que ya estan guardadas y muestra que haria con cada una: a
           quien le escribiria, a quien no, y con que texto.

           Esta aca abajo y no arriba a propósito: es una herramienta
           para revisar, no algo que haga falta todos los dias. -->
      <div class="probar">
        <button class="btn" id="probarIA" type="button">Probar la IA sin mandar nada</button>
        <p class="nota">
          Decide sobre los últimos diez mensajes que ya entraron. No le
          escribe a nadie y no cambia nada.
        </p>
        <div id="decisiones"></div>
      </div>

      <!-- EL BORRADO A PEDIDO.
           Está acá y no escondido en la ficha de cada chat porque el
           pedido llega por afuera —alguien escribe pidiendo que borremos
           sus datos— y hay que poder cumplirlo buscando por telefono o
           usuario, sin tener que encontrar primero la conversación. -->
      <p class="nota">
        Si alguien pide que borremos sus datos, hay diez días hábiles
        para hacerlo. Se borra todo lo que tengamos de esa persona en los
        tres canales, y no se puede deshacer.
      </p>
      <div style="margin-top:.9rem">
        <button class="btn btn--peligro" id="olvidar" type="button">Borrar los datos de una persona</button>
      </div>
    </section>
  </main>

  <!-- FICHA -->
  <main class="hoja oculto" id="vistaFicha">
    <div style="display:flex;align-items:center;justify-content:space-between;gap:1rem;flex-wrap:wrap">
      <h1 class="titulo" id="tituloFicha">Auto nuevo</h1>
      <div style="display:flex;gap:.5rem;flex-wrap:wrap">
        <button class="btn" id="volver" type="button">Volver</button>
        <!-- LA DIRECCION DE ESTE AUTO, PARA MANDARLA POR WHATSAPP. Solo
             aparece cuando el auto ya existe y esta publicado o vendido:
             la de un borrador no lleva a ningun lado todavia. -->
        <button class="btn oculto" id="copiarLink" type="button">Copiar link</button>
        <button class="btn btn--peligro oculto" id="borrar" type="button">Borrar</button>
        <button class="btn btn--fuerte" id="guardar" type="button">Guardar</button>
      </div>
    </div>

    <form id="formAuto" class="campos" autocomplete="off">
      <label class="campo"><span class="rotulo">Grupo</span>
        <select name="grupo" required>
          <option value="alta-gama">Alta Gama</option>
          <option value="evolution">Línea Evolution</option>
          <option value="deportivos">Deportivos</option>
          <option value="urbanos">Urbanos</option>
        </select></label>
      <label class="campo"><span class="rotulo">Estado</span>
        <select name="estado">
          <option value="borrador">Borrador</option>
          <option value="publicado">Publicado</option>
          <option value="reservado">Reservado</option>
          <option value="vendido">Vendido</option>
        </select></label>
      <label class="campo"><span class="rotulo">Marca</span>
        <input name="marca" placeholder="Mercedes-Benz" required></label>
      <label class="campo"><span class="rotulo">Modelo</span>
        <input name="modelo" placeholder="AMG GLE 63 Coupé" required></label>
      <label class="campo"><span class="rotulo">Año</span>
        <input name="anio" type="number" inputmode="numeric" placeholder="2023"></label>
      <label class="campo"><span class="rotulo">Kilómetros</span>
        <input name="km" type="number" inputmode="numeric" placeholder="18000"></label>
      <label class="campo"><span class="rotulo">Precio</span>
        <input name="precio" type="number" inputmode="numeric" placeholder="95000"></label>
      <label class="campo"><span class="rotulo">Moneda</span>
        <select name="moneda"><option value="USD">USD</option><option value="ARS">ARS</option></select></label>
      <label class="campo"><span class="rotulo">Motor</span>
        <input name="motor" placeholder="4.0 V8 biturbo"></label>
      <label class="campo"><span class="rotulo">Transmisión</span>
        <input name="transmision" placeholder="Automática 9G"></label>
      <label class="campo"><span class="rotulo">Combustible</span>
        <input name="combustible" placeholder="Nafta"></label>
      <label class="campo"><span class="rotulo">Color</span>
        <input name="color" placeholder="Blanco"></label>
      <label class="campo ancho"><span class="rotulo">Descripción</span>
        <textarea name="descripcion" placeholder="Historia, service, detalles."></textarea></label>
    </form>

    <section style="margin-top:2.4rem" id="zonaFotos">
      <div style="display:flex;align-items:baseline;gap:.8rem;flex-wrap:wrap">
        <h2 class="rotulo">Fotos</h2>
        <span class="rotulo" style="color:rgba(var(--tinta),.32);letter-spacing:.1em">
          Arrastralas para cambiar el orden · la primera es la portada
        </span>
      </div>
      <div class="fotos" id="fotos"></div>
      <input type="file" id="archivo" accept="image/*" multiple hidden>
    </section>
  </main>

  <!-- UNA CONVERSACIÓN -->
  <main class="hoja oculto" id="vistaChat">
    <div style="display:flex;align-items:center;justify-content:space-between;gap:1rem;flex-wrap:wrap">
      <div>
        <h1 class="titulo" id="tituloChat">Conversación</h1>
        <!-- El canal y el teléfono o usuario. Van acá, en el cuerpo de la
             página, y nunca en la dirección: la URL de este chat es su
             id interno y nada más. -->
        <p class="quien" id="quienChat" style="margin-top:.5rem"></p>
        <!-- De qué anuncio de Meta vino, si vino de uno. -->
        <p class="quien oculto" id="anuncioChat" style="margin-top:.3rem"></p>
      </div>
      <div style="display:flex;gap:.5rem;flex-wrap:wrap">
        <button class="btn" id="volverChat" type="button">Volver</button>
        <button class="btn" id="aHumano" type="button">Que siga una persona</button>
        <button class="btn btn--peligro" id="borrarChat" type="button">Borrar</button>
      </div>
    </div>

    <!-- HASTA DÓNDE LLEGÓ. La etapa es la más alta que alcanzó y no se
         baja si después se enfría: para eso está "se perdió". -->
    <div class="marcar">
      <label class="campo"><span class="rotulo">Qué vino a hacer</span>
        <select id="tipoChat">
          <option value="">Sin marcar</option>
          <option value="comprador">Comprar</option>
          <option value="vendedor">Vender su auto</option>
          <option value="permuta">Cambiar el suyo</option>
          <option value="ruido">Ruido</option>
        </select></label>
      <label class="campo"><span class="rotulo">Hasta dónde llegó</span>
        <select id="etapaChat">
          <option value="">Sin marcar</option>
          <option value="consulta">Consultó</option>
          <option value="charla">Charla real</option>
          <option value="precio">Tiene el número por escrito</option>
          <option value="visita">Visita agendada</option>
          <option value="vino">Vino al salón</option>
          <option value="cerrado">Cerró (seña o consignación)</option>
        </select></label>
      <label class="tilde"><input type="checkbox" id="perdidoChat"> Se perdió</label>
    </div>

    <p class="nota oculto" id="notaChat"></p>
    <div class="hilo" id="hilo"></div>

    <!-- CONTESTAR, por cualquiera de los tres canales. -->
    <form class="responder oculto" id="responder" autocomplete="off">
      <textarea id="respuesta" rows="3"
                placeholder="Escribí tu respuesta. Cada párrafo sale como un mensaje aparte, con 10 segundos entre uno y otro."></textarea>
      <!-- Lo que el bot sugiere además del texto: la ficha de qué auto va
           y si lo tiene que seguir una persona. Se ve antes de mandar. -->
      <p class="nota oculto" id="sugeridoFotos" style="margin:0"></p>
      <p class="nota oculto" id="sugeridoDerivar" style="margin:0"></p>
      <div class="pie">
        <span class="plazo" id="plazo"></span>
        <!-- ESCRIBE, NO MANDA. Deja el texto en el cuadro de arriba y
             lo manda una persona si le gusta. Una respuesta equivocada a
             un cliente no se puede deshacer. -->
        <button class="btn" type="button" id="sugerir">Que escriba la IA</button>
        <button class="btn btn--fuerte" type="submit" id="enviar">Enviar</button>
        <!-- MESSENGER, MIENTRAS META NO APRUEBE pages_messaging (Maxi, 11/11):
             desde la app no se le puede escribir a un cliente, así que se
             contesta en la bandeja de Meta. Abre la bandeja de la página, sin
             datos del cliente en la dirección. -->
        <a class="btn oculto" id="enMeta" target="_blank" rel="noopener"
           href="https://business.facebook.com/latest/inbox/messenger?asset_id=1292696420590917">Responder en Meta</a>
      </div>
    </form>
  </main>
</div>

<div class="aviso" id="aviso"></div>
<script src="/admin/panel.js"></script>
</body>
</html>`;
