# Carpintería · Diseño y cortes de MDF

App web (celular primero, funciona sin internet) para carpintería a medida:

- Muebles paramétricos: closet, cajonera, cocina (bajo/alto), librero, mesa de noche, mueble de TV, escritorio.
  Cada cuerpo (columna) lleva repisas, cajones, puertas y barra; todas las medidas se editan en cm.
- Optimizador de cortes (guillotina) por grosor de MDF, con grosor de sierra, refilado y veta.
- Vista 3D que se gira con el dedo.
- Lista de cortes, tapacanto, herrajes y presupuesto; envío por WhatsApp e impresión/PDF.
- Los trabajos se guardan en el teléfono (con copia de seguridad en archivo).

## Usar
Abrir `index.html` (o publicar la carpeta en cualquier hosting estático, p. ej. GitHub Pages) y "Agregar a pantalla de inicio".

## Pruebas
```
node tests/engine.test.js      # motor de piezas y cortes
node tests/ui.test.js          # interfaz en móvil (requiere playwright)
```
