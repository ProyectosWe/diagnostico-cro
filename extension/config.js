// ID del cliente OAuth de Google (tipo "Aplicación web") que crea We-Are en Google Cloud.
// No es secreto: identifica a la extensión ante Google y no da acceso a ningún dato.
// Viene cargado para que el equipo no tenga que configurarlo. Si está vacío, se usa el que
// se pegue en "Configurar conexión" (o el que complete build-zip.sh con GOOGLE_CLIENT_ID).
export const GOOGLE_CLIENT_ID = '245126814653-u9e5dv1c42kdfcpg4injq9nrbrspjje6.apps.googleusercontent.com';

// Cuenta del área que ve todas las marcas en GA4 y Tag Manager. Google la propone al conectar;
// igual se puede elegir otra. Vacío para no proponer ninguna.
export const GOOGLE_LOGIN_HINT = 'proyectos@we-are.com.ar';

// Archivo que dice cuál es la última versión publicada (v1.1.1 en adelante). Solo se lee, no se envía nada.
export const UPDATE_URL = 'https://raw.githubusercontent.com/ProyectosWe/diagnostico-cro/main/latest.json';
