// ID del cliente OAuth de Google (tipo "Aplicación web") que crea We-Are en Google Cloud.
// No es secreto: identifica a la extensión ante Google. build-zip.sh lo completa con la
// variable de entorno GOOGLE_CLIENT_ID; también se puede cargar desde el panel.
export const GOOGLE_CLIENT_ID = '';

// Cuenta de área que se propone al conectar con Google (solo es una sugerencia, se puede elegir otra).
export const GOOGLE_ACCOUNT_HINT = 'proyectos@we-are.com.ar';
// Archivo que dice cuál es la última versión publicada. Solo se lee, no se envía nada.
export const UPDATE_URL = 'https://raw.githubusercontent.com/ProyectosWe/diagnostico-cro/main/latest.json';
