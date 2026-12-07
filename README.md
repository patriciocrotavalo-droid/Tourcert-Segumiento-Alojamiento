# Kafe · Muebles & Pisos

App web (celular primero, funciona sin internet) para carpintería a medida.

- **Obras** (carpetas por cliente) con estado de color, **áreas** de color (cocina, dormitorio, pisos…) y dentro de ellas muebles, puertas y pisos.
- Muebles paramétricos: closet, cajonera, cocina bajo/alto, librero, mesa de noche, mueble de TV, escritorio, puertas de MDF y pisos por m².
- Optimizador de cortes (guillotina) por grosor de MDF, con sierra, refilado y veta; piezas coloreadas por área.
- Vista 3D que se gira con el dedo.
- **Cotización**: proforma para el cliente (por rubros, con anticipo y condiciones) y proforma interna (costos, utilidad, costos solo internos). Envío por WhatsApp al cliente, impresión/PDF.
- **Mi negocio**: nombre, eslogan, teléfono, logo propio y valores por defecto.

## Usar
Publicar la carpeta en un hosting estático (p. ej. GitHub Pages) y "Agregar a pantalla de inicio". `dist/index.html` es la misma app en un solo archivo.

## Pruebas
```
node tests/engine.test.js
node tests/ui.test.js     # requiere playwright
node tools/build-single.js
```
