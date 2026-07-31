ALTER TABLE articulos
  ADD COLUMN descripcion TEXT NULL AFTER nombre,
  ADD COLUMN imagen_1_url VARCHAR(500) NULL AFTER descripcion,
  ADD COLUMN imagen_2_url VARCHAR(500) NULL AFTER imagen_1_url;

ALTER TABLE clientes
  ADD COLUMN correo VARCHAR(150) NULL AFTER telefono,
  ADD COLUMN flujo_conversacion VARCHAR(30) NULL AFTER correo,
  ADD COLUMN estado_conversacion VARCHAR(50) NULL AFTER flujo_conversacion,
  ADD COLUMN contexto_conversacion LONGTEXT NULL AFTER estado_conversacion,
  ADD COLUMN ultima_interaccion_whatsapp DATETIME NULL AFTER contexto_conversacion;

ALTER TABLE ventas
  ADD COLUMN modalidad_pago VARCHAR(30) NULL AFTER total,
  ADD COLUMN convenio VARCHAR(100) NULL AFTER modalidad_pago;

CREATE TABLE IF NOT EXISTS documentos_clientes (
  id_documento INT(11) NOT NULL AUTO_INCREMENT,
  id_cliente INT(11) NOT NULL,
  lado_documento VARCHAR(20) NOT NULL,
  ruta_archivo VARCHAR(500) NOT NULL,
  mime_type VARCHAR(100) DEFAULT NULL,
  mensaje_id VARCHAR(100) DEFAULT NULL,
  fecha_registro TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id_documento),
  KEY idx_documentos_clientes_id_cliente (id_cliente),
  CONSTRAINT fk_documentos_clientes_cliente
    FOREIGN KEY (id_cliente) REFERENCES clientes (id_cliente)
    ON DELETE CASCADE
);
