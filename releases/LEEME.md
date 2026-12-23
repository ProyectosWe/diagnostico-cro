# Versiones de la extensión Diagnóstico CRO

Cada zip está listo para cargar en Chrome. La última es `weare-diagnostico-cro-v1.1.1.zip`.

Instalar: descomprimir en una carpeta fija, abrir `chrome://extensions`, activar el modo de desarrollador, tocar "Cargar descomprimida" y elegir la carpeta. Arriba del panel lateral tiene que decir la versión.

Actualizar: descomprimir el zip nuevo en la misma carpeta, pisando los archivos, y tocar el ícono de recargar de la extensión en `chrome://extensions`. No se pierde la configuración.

## Novedades

**v1.1.1** (incluye todo lo de la 1.1.0: revisión visual, errores de consola e informe en dos partes)
- La extensión avisa sola cuando hay una versión nueva: aparece "NEW" en el ícono, una notificación y un cartel con los pasos arriba del panel. Revisa cada 6 horas leyendo `latest.json` de este repo (no envía ningún dato). No instala nada sola: la actualización es a mano, con los pasos de arriba.
- Si Google no deja entrar con la cuenta, el mensaje lo explica en vez de mostrar un código.

**v1.0.1**
- La conexión con Google ya viene configurada: no hace falta pegar el ID de cliente.
- Al tocar "Conectar con Google" se propone la cuenta del área, proyectos@we-are.com.ar, que ve GA4 y Tag Manager de todas las marcas. Esa cuenta tiene que estar agregada en tu Chrome.
- El permiso de Google dura una hora y se borra al cerrar Chrome: si dice que la conexión venció, volvé a conectar.

**v1.0.0**
- Primera versión para el equipo.

Guía completa: https://claude.ai/artifact/D3nu8DtS8xHC621Zk4WBXC
Feedback: https://claude.ai/artifact/9yd2d6TmjwoPTgrVbS7G1X
