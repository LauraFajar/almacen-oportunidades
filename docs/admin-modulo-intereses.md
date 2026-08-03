# Módulo administrativo de intereses

## 1. Propósito

El módulo `/admin/intereses` permite visualizar estadísticas de consultas registradas por el bot de WhatsApp a partir de la tabla `intereses`.

Su objetivo no es administrar intereses financieros, sino ofrecer una lectura analítica del comportamiento comercial:

- volumen total de consultas
- conversión estimada a ventas
- distribución por categorías de interés
- tendencia temporal
- términos más consultados
- usuarios con mayor actividad

## 2. Fuente de datos

El módulo usa como fuentes principales:

- `intereses`
- `clientes`
- `ventas`
- `articulos`

## 3. Métricas visibles

### Tarjetas resumen

- **Total consultas**: total de registros en `intereses` dentro del periodo filtrado.
- **Conversión estimada**: porcentaje de clientes únicos con intereses registrados que tienen al menos una venta asociada.
- **Pico de actividad**: combinación de día y hora con mayor volumen de consultas.
- **Clientes únicos**: cantidad de clientes distintos con actividad en el rango.

### Gráficos

- **Torta**: distribución por categorías de interés.
- **Barras**: top 5 consultas más frecuentes.
- **Línea**: evolución temporal diaria de consultas.
- **Barras**: volumen por usuario.

## 4. Filtros disponibles

- fecha inicial
- fecha final
- categoría de interés

Los filtros se aplican dinámicamente desde el frontend y actualizan las métricas sin recargar manualmente la página.

## 5. Acceso administrativo

El módulo está protegido mediante autenticación básica para restringir el acceso al panel administrativo.

Variables de entorno:

- `ADMIN_PANEL_USER`
- `ADMIN_PANEL_PASSWORD`

Si no están definidas, el entorno local usa valores por defecto:

- usuario: `admin`
- contraseña: definida por `ADMIN_PANEL_ACCOUNTS_JSON` o `ADMIN_PANEL_PASSWORD`

Se recomienda cambiar estas credenciales antes de cualquier despliegue compartido.

## 6. Criterios de categorización

Las categorías se normalizan usando:

1. alias de categorías definidos en `services/product.service.js`
2. coincidencia directa con nombres de artículos
3. categoría del artículo asociado cuando el término corresponde a un producto existente

Esto permite agrupar registros como:

- `Lavadoras`
- `Categoria: Lavadoras`
- `Lavadora LG Carga Superior 13 Kg TurboDrum`

dentro de una misma familia analítica.

## 7. Mantenimiento

Para agregar nuevas métricas:

1. extender `services/admin/interests-admin.service.js`
2. exponer la nueva métrica en `controllers/admin.controller.js`
3. renderizarla en `public/admin/intereses.js`
4. ajustar estilos en `public/admin/admin.css` si el componente lo requiere
5. actualizar este documento

## 8. Verificaciones disponibles

- `node scripts/verify_interests_metrics.js`
- `node scripts/verify_admin_interests_http.js`

Estas validaciones comprueban:

- coherencia de métricas frente a la base de datos
- funcionamiento de filtros
- acceso restringido al módulo
- respuesta correcta de la vista HTML y de la API JSON
