# Diagnóstico CRO · Área de Proyectos

Herramientas del proceso de CRO de We-Are. El proceso tiene tres modalidades (chequeo rápido, diagnóstico completo y seguimiento) y ocho etapas, con la medición como puerta de entrada.

| Carpeta | Qué es |
| --- | --- |
| `extension/` | App de Chrome que recorre el sitio en celular y computadora y revisa GA4 y Tag Manager en la misma pasada. Ver su [README](extension/README.md). |

## Frenos de seguridad

- Por defecto el recorrido frena en el inicio del checkout. Seguir, comprar o enviar formularios son opciones apagadas que piden confirmación.
- Nunca completa datos de tarjeta. Frena ante códigos por SMS o mail y ante reCAPTCHA.
- Solo lee GA4, Tag Manager y el sitio: no cambia nada.

## Desarrollo

```bash
cd extension
npm test                 # pruebas de lógica
node test/e2e.mjs        # recorrido completo contra una tienda demo local (Playwright + Chromium)
./build-zip.sh           # arma el zip para repartir en dist/
```
