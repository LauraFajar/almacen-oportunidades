# Flujo conversacional del bot

## Flujo implementado
1. El usuario inicia con `hola`, `inicio` o `menu`.
2. El bot responde con un saludo formal y luego muestra 5 categorías:
   - Neveras
   - Lavadoras
   - Televisores
   - Electromenores
   - Computadores
3. El usuario responde con número o nombre de categoría.
4. El bot consulta `articulos` y lista los artículos de esa categoría.
5. El usuario responde con el número del artículo.
6. El bot envía:
   - nombre del artículo
   - descripción
   - imágenes configuradas del artículo
   - pregunta por modalidad `Contado` o `Financiado`
7. Si elige `Contado`, el bot:
   - informa el precio desde `articulos.precio`
   - solicita foto del frente de la cédula
   - solicita foto del reverso
   - solicita correo
   - registra la solicitud y avisa que un asesor se comunicará
8. Si elige `Financiado`, el bot:
   - muestra convenios: Addi, Sistecrédito, Sumas Pay, Banco de Bogotá
   - solicita foto del frente de la cédula
   - solicita foto del reverso
   - solicita correo
   - registra la solicitud y avisa que un asesor se comunicará

## Cambios de base de datos
Se agregó soporte para:
- `articulos.descripcion`
- `articulos.imagen_1_url`
- `articulos.imagen_2_url`
- `clientes.correo`
- `clientes.flujo_conversacion`
- `clientes.estado_conversacion`
- `clientes.contexto_conversacion`
- `clientes.ultima_interaccion_whatsapp`
- `ventas.modalidad_pago`
- `ventas.convenio`
- tabla `documentos_clientes`

También se eliminaron del modelo de `clientes` por no tener uso funcional actual:

- `clientes.nombre`
- `clientes.direccion`

La migración está en:
- `sql/20260729_conversation_flow.sql`

Además, la aplicación ejecuta una verificación automática del esquema al arrancar.

## Carga pendiente recomendada
Para que el bot envíe la ficha completa del producto, debes cargar en `articulos`:
- `descripcion`
- `imagen_1_url`
- `imagen_2_url`

Si esas columnas están vacías, el bot enviará el detalle textual y avisará que las imágenes aún no están configuradas.

## Archivos guardados
Las fotos de cédula recibidas por WhatsApp se guardan localmente en:
- `uploads/cedulas/`

Y su ruta queda registrada en la tabla:
- `documentos_clientes`
