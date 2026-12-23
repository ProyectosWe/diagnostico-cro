# WE ARE · Diagnóstico CRO (extensión de Chrome)

App del proceso de CRO del Área de Proyectos. Recorre un sitio como un cliente, **en celular y en computadora**, y en la misma pasada revisa qué mide GA4 y Google Tag Manager en cada paso. Al final arma un informe con dónde se corta el recorrido, los hallazgos de medición y el anexo técnico.

Parte de la extensión de eventos GA4/GTM (repo `ac0rrea/Diagnostico-de-medicion`, v0.6.0) y suma lo de la extensión de recorrido de compra (`ProyectosWe/recorrido-compra`): simulación de dispositivos, capturas por paso, errores de JavaScript y pedidos que fallan.

## Instalar (una sola vez)

1. Descargar el zip `weare-diagnostico-cro-vX.Y.Z.zip` y descomprimirlo en una carpeta que no se vaya a borrar.
2. Abrir `chrome://extensions` y activar **Modo de desarrollador** (arriba a la derecha).
3. Tocar **Cargar descomprimida** y elegir la carpeta descomprimida.
4. Fijar la extensión con el ícono de la pieza de rompecabezas.

Se puede tener instalada junto a la extensión de eventos: tiene su propio ID.

## Usar

1. Abrir el sitio en una pestaña y tocar el ícono. Se abre el panel lateral.
2. Elegir los dispositivos (por defecto, celular y computadora) y tocar **Recorrido automático**.
   - Antes de cada dispositivo borra las cookies y datos **solo de ese sitio**, para entrar como un cliente nuevo (se puede apagar).
   - Mientras corre, Chrome muestra el aviso "comenzó a depurar este navegador". Es esperable: no tocar **Cancelar**. Si se cancela, el recorrido sigue sin simular el dispositivo.
   - **E-commerce:** home, banner, buscador, categoría, producto, agregar al carrito, carrito e inicio del checkout, y al final quita el producto. **Por defecto frena en el inicio del checkout.** Seguir con envío y pago con datos de prueba es una opción aparte, apagada y con confirmación, porque deja un carrito abandonado y puede disparar mails de recupero. La compra de prueba es otra opción más, también apagada.
   - **Leads y contratación:** localidad, planes, WhatsApp o teléfono, clic en contratar y formulario. El mapa de formularios se hace una sola vez (en el primer dispositivo). **Nunca envía el formulario** salvo que se active esa opción.
3. El panel muestra el resultado de cada dispositivo: hasta dónde llegó, dónde se cortó, errores de JavaScript y pedidos fallidos.
4. **Descargar informe** genera un HTML con el veredicto, el recorrido por dispositivo con capturas de los pasos clave, los hallazgos, los próximos pasos y el anexo técnico (eventos, etiquetas, errores y pedidos fallidos, que son internos).
5. **Copiar resumen** deja el resultado listo para pegar en la conversación con Claude o en la corrida de Murph.

Un paso cortado no es necesariamente un problema del sitio: puede ser algo que la herramienta no supo resolver. Se confirma a mano antes de concluir. Un 403 o un "sin stock" al agregar al carrito con stock disponible suele ser la tienda bloqueando al navegador automático.

## Revisión visual y de errores (desde la v1.1.0)

En cada paso clave del recorrido (home, banner, categoría, producto, carrito, planes, contratar, formulario) la app revisa cómo se ve la página, antes de sacar la captura. Marca solo lo que se mide:

| Qué detecta | Cómo lo mide |
| --- | --- |
| Banner que no ocupa lugar o se ve sin imagen | Alto del bloque del banner/slider contra su contenido; imagen del banner que no carga |
| Imágenes que no cargan | `naturalWidth` en cero en una imagen ya cargada |
| Imágenes pixeladas | Ancho real de la imagen menor al 60% de los píxeles que ocupa en pantalla |
| Imágenes pesadas | Más de 4 veces los píxeles que se muestran y más de 1800 px de ancho |
| Imágenes estiradas | Proporción distinta a la original sin `object-fit` |
| Desborde horizontal | La página es más ancha que la pantalla (y qué elementos lo causan) |
| Carteles que tapan | Elemento fijo que cubre más de la mitad de la pantalla |
| Página vacía | Casi sin texto ni imágenes |
| Errores de la consola | Excepciones de JavaScript, `console.error` y errores del navegador (se ignoran los de terceros) |
| Pedidos que fallan | Códigos 4xx/5xx y pedidos caídos del propio sitio |

Los umbrales están en `lib/visual.js` (`LIMITS`) para ajustarlos con el feedback. Lo que depende del gusto o del diseño no se marca. Es una revisión automática: se confirma a mano antes de arreglar.

El informe se arma en dos partes: **Parte 01 · Lo que se ve roto** (para Diseño y Desarrollo, con dónde verlo y la captura) y **Parte 02 · Conversión** (tres capas). Si falta GA4, Tag Manager o Clarity, el informe cuenta qué se vio y qué sumaría conectarlos, en vez de quedar vacío. El diseño es el mismo del informe de medición (`lib/style.js`).

## Publicar una versión nueva (para quien mantiene la extensión)
1. Subir `version` en `extension/manifest.json`, correr `npm test` y `./build-zip.sh`.
2. Copiar el zip a `releases/` y sumar las novedades en `releases/LEEME.md`.
3. Actualizar `latest.json` (raíz del repo, en la rama `main`) con la versión, `notes` y `zipUrl`. Desde ese momento las extensiones del equipo muestran el aviso de versión nueva (se revisa cada 6 horas).
4. Dejar el aviso con los pasos en la tarea del Starter Kit en el HUB.

## Feedback

Arriba del panel lateral hay dos links: **Abrir el panel CRO** (donde se importa la corrida y se arma el informe) y **Dar feedback** (formulario del equipo para errores, mejoras y dudas). La guía de uso para el equipo está en el starter kit.

## Qué revisa

### E-commerce

| Nivel | Eventos | Si faltan |
| --- | --- | --- |
| Críticos | view_item, add_to_cart, begin_checkout, purchase | Alerta roja |
| Recomendados | view_item_list, select_item, view_cart, remove_from_cart, add_shipping_info, add_payment_info | Alerta naranja |
| Buenas prácticas | search (o view_search_results) | Sugerencia |
| Sugerencias opcionales | sign_up, login, add_to_wishlist, view_promotion, select_promotion | Sin peso en el diagnóstico ni en los hallazgos |

En Tiendanube, la integración nativa de GA4 mide sola view_item_list, select_item, view_item, add_to_cart, remove_from_cart, view_cart, begin_checkout, add_shipping_info, add_payment_info y purchase, así que todos se pueden exigir. Favoritos, promociones, login y registro dependen del tema o de configuración manual.

### Leads y contratación

| Nivel | Eventos | Si faltan |
| --- | --- | --- |
| Crítico | Conversión del formulario: generate_lead o un evento propio (por ejemplo, form_submit_venta) | Alerta roja |
| Recomendados | view_item_list (planes), clic en contratar (select_item o propio), form_start | Alerta naranja |
| Buenas prácticas | Clic a WhatsApp o teléfono, form_submit | Sugerencia |

Si la conversión se dispara sin que se haya enviado el formulario (por ejemplo, al abrir la página), la marca **Con errores**, porque infla las conversiones. También avisa si el sitio sigue cargando Universal Analytics y si el recorrido pasa por varios dominios con propiedades distintas.

### Validaciones

En los eventos de e-commerce valida `currency`, `value` e `items`, y en purchase también `transaction_id`. Avisa si `value` no es numérico, si `currency` no es un código de 3 letras o si un evento llega duplicado o a varias propiedades.

Combina tres fuentes:

- **GA4:** cada envío a `/g/collect`, incluido GA4 server-side que conserve esa ruta o los parámetros `v=2` y `tid=G-…`.
- **dataLayer:** lo que el sitio empuja, aunque no llegue a GA4.
- **GTM:** los eventos GA4 configurados en el contenedor publicado. Solo se leen; el contenedor no se ejecuta.

## Estados

- **Correcto:** llegó a GA4 con los parámetros clave.
- **Parcial:** llegó a GA4 sin algún parámetro clave, o está en el dataLayer pero no llegó a GA4 (revisar etiqueta o consentimiento).
- **Con errores:** llegó a GA4 con parámetros mal formados.
- **No detectado:** el recorrido pasó por ese paso y el evento no apareció.
- **No verificable:** el recorrido no llegó a ese paso. Purchase queda así salvo una compra de prueba autorizada.
- **Pendiente:** todavía no empezó el diagnóstico.

## Privacidad

La extensión solo registra mientras hay un diagnóstico abierto y solo en la pestaña donde se empezó. Los datos quedan en la memoria del navegador y se borran al cerrar la pestaña o tocar **Empezar de nuevo**. No envía nada a servidores de WE ARE ni de terceros; lo único que descarga es el contenedor GTM público de la tienda. Las capturas de cada paso quedan guardadas solo en este Chrome hasta tocar **Empezar de nuevo** o cerrar la pestaña. El recorrido no carga datos personales: hasta el inicio del checkout no escribe nada, y después solo datos de prueba.

## Desarrollo

- `npm test`: pruebas de los lectores de GA4, GTM y la evaluación.
- `node test/e2e.mjs`: carga la extensión en Chromium con Playwright y corre el recorrido en los dos dispositivos contra una tienda demo local (`test/demo-store/server.mjs`). `--device celular|computadora` recorre uno solo y `--checkout` sigue con envío y pago. Con `--url https://sitio.com/` corre contra un sitio real y con `--type` habilita escribir en formularios.
- `./build-zip.sh`: arma el zip para repartir en `dist/`.
- `node test/e2e.mjs --report informe.html`: guarda el informe generado.

## Datos de GA4 y Tag Manager (opcional, v0.4.0)

Si quien revisa tiene acceso a la propiedad de GA4 o al contenedor de GTM del sitio, puede tocar **Conectar con Google** en el panel (solo lectura). La extensión:

- Busca la propiedad de GA4 que recibe los datos del sitio y trae los últimos 28 días por evento, los eventos clave, el tiempo real y la calidad de `purchase` (sin `transaction_id` o sin ingresos). Lo que el recorrido no pudo probar pasa a *Correcto* o *No detectado* según esos datos.
- Lee la versión publicada de cada contenedor GTM detectado: etiquetas pausadas o sin disparador, cambios sin publicar y conversiones que se activan al cargar una página.
- Tag Assistant no tiene API pública: el panel tiene un botón para abrirlo.

Configuración (una vez): proyecto de Google Cloud con Google Analytics Admin API, Google Analytics Data API y Tag Manager API habilitadas; ID de cliente OAuth tipo *Aplicación web* con la URI de redireccionamiento `https://kbgffaokpcboiimhdfdamipdofgielbl.chromiumapp.org/`. El ID de la extensión está fijo por el campo `key` del manifest, así que la URI es la misma en todos los equipos. El ID de cliente se carga en el panel (*Configurar conexión*) o al armar el zip con `GOOGLE_CLIENT_ID=... ./build-zip.sh`. Si la pantalla de consentimiento está en modo prueba, cada cuenta que se conecte tiene que estar cargada como usuario de prueba. El permiso de Google queda solo en la memoria de la sesión del navegador.

Pruebas: `node test/e2e.mjs --google` simula las API de Google.

La clave privada de la extensión no se guardó: solo hace falta para empaquetar un .crx, y esta app se instala descomprimida.

## Datos de Clarity

Si el sitio usa Microsoft Clarity, el panel trae las últimas 72 horas por dispositivo (celular, computadora, tablet): sesiones, bots, clics de frustración, clics sin respuesta, clics con error, errores de JavaScript, vuelta rápida, scroll excesivo, profundidad de scroll y tiempo activo. No trae grabaciones ni datos personales.

- Necesita un token de la API de exportación de datos: lo genera un administrador del proyecto en Clarity, en *Configuración > Exportación de datos > Generar nuevo token de API*.
- El token se pega en el panel. Queda solo en ese Chrome: en la memoria de la sesión o, si se marca *Recordarlo*, guardado en la extensión. Nunca va al informe, al resumen ni a la sesión.
- Clarity permite 10 consultas por proyecto por día y solo los últimos 1 a 3 días. El panel cuenta las consultas del día y no deja pasar el límite.
- El panel muestra el ID del proyecto de Clarity si ve su script en el sitio.

Pruebas: `node test/e2e.mjs --clarity` simula la API de Clarity.

## Checkout de prueba (perfil E-commerce)

- **Seguir después del inicio del checkout con datos de prueba** (apagada por defecto, pide confirmación): contacto, dirección, primer envío y un medio de pago sin tarjeta. Marca "Envío en el checkout" y "Pago en el checkout" como hechos solo si se pudo avanzar o llegó el evento.
- **Hacer también la compra de prueba** (apagada, pide confirmación): toca "Finalizar compra" con transferencia o efectivo. Crea un pedido real que hay que cancelar en el panel de la tienda. Si el único pago es con tarjeta o sigue en una pasarela externa, frena ahí.

## Mapa de formularios (v0.5.0, perfil Leads)

Al final del recorrido automático, la extensión busca todos los formularios del sitio (home y páginas del menú), agrupa los que comparten plantilla (por ejemplo, un formulario por plan) y de cada uno detecta los pasos, los campos y cómo se envía.

- **Avanzar con datos de prueba** (activado por defecto): completa cada paso con datos reconocibles ("Prueba Diagnóstico", `diagnostico.weare@example.com`, números de prueba), sube una imagen que dice "PRUEBA" donde pide fotos y dibuja un trazo donde pide firma. Registra qué eventos llegan a GA4 al llegar a cada paso. Frena si un paso pide un código de verificación.
- **Enviar también el formulario** (desactivado por defecto): hace el envío final. Crea una solicitud real en el sistema del cliente: avisarle antes.
- El informe suma el mapa de formularios (qué paso se mide y cuál no) y, en el anexo, la especificación para medir cada paso con `form_step` y la conversión con `generate_lead`.
