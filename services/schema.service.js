const { query } = require("./database.service");

async function columnExists(tableName, columnName) {
  const rows = await query(
    `
      SELECT COLUMN_NAME
      FROM information_schema.COLUMNS
      WHERE
        TABLE_SCHEMA = DATABASE()
        AND TABLE_NAME = ?
        AND COLUMN_NAME = ?
      LIMIT 1
    `,
    [tableName, columnName],
  );

  return rows.length > 0;
}

async function addColumnIfMissing(tableName, columnName, definition) {
  if (await columnExists(tableName, columnName)) {
    return;
  }

  await query(
    `ALTER TABLE \`${tableName}\` ADD COLUMN \`${columnName}\` ${definition}`,
  );
}

async function dropColumnIfExists(tableName, columnName) {
  if (!(await columnExists(tableName, columnName))) {
    return;
  }

  await query(
    `ALTER TABLE \`${tableName}\` DROP COLUMN \`${columnName}\``,
  );
}

async function ensureUtf8mb4ForTable(tableName) {
  await query(
    `
      ALTER TABLE \`${tableName}\`
      CONVERT TO CHARACTER SET utf8mb4
      COLLATE utf8mb4_unicode_ci
    `,
  );
}

async function ensureDatabaseUtf8mb4() {
  const rows = await query(
    `
      SELECT DEFAULT_CHARACTER_SET_NAME AS charset_name, DEFAULT_COLLATION_NAME AS collation_name
      FROM information_schema.SCHEMATA
      WHERE SCHEMA_NAME = DATABASE()
      LIMIT 1
    `,
  );

  if (!rows.length) {
    return;
  }

  if (
    rows[0].charset_name !== "utf8mb4" ||
    rows[0].collation_name !== "utf8mb4_unicode_ci"
  ) {
    await query(
      `
        ALTER DATABASE \`${process.env.DB_NAME || "almacen_oportunidades"}\`
        CHARACTER SET utf8mb4
        COLLATE utf8mb4_unicode_ci
      `,
    );
  }
}

async function ensureConversationSchema() {
  await ensureDatabaseUtf8mb4();
  await ensureUtf8mb4ForTable("articulos");
  await ensureUtf8mb4ForTable("clientes");
  await ensureUtf8mb4ForTable("ventas");
  await ensureUtf8mb4ForTable("detalle_ventas");
  await ensureUtf8mb4ForTable("intereses");

  await addColumnIfMissing("articulos", "descripcion", "TEXT NULL AFTER nombre");
  await addColumnIfMissing(
    "articulos",
    "imagen_1_url",
    "VARCHAR(500) NULL AFTER descripcion",
  );
  await addColumnIfMissing(
    "articulos",
    "imagen_2_url",
    "VARCHAR(500) NULL AFTER imagen_1_url",
  );

  await dropColumnIfExists("clientes", "nombre");
  await dropColumnIfExists("clientes", "direccion");
  await addColumnIfMissing("clientes", "correo", "VARCHAR(150) NULL AFTER telefono");
  await addColumnIfMissing(
    "clientes",
    "flujo_conversacion",
    "VARCHAR(30) NULL AFTER correo",
  );
  await addColumnIfMissing(
    "clientes",
    "estado_conversacion",
    "VARCHAR(50) NULL AFTER flujo_conversacion",
  );
  await addColumnIfMissing(
    "clientes",
    "contexto_conversacion",
    "LONGTEXT NULL AFTER estado_conversacion",
  );
  await addColumnIfMissing(
    "clientes",
    "ultima_interaccion_whatsapp",
    "DATETIME NULL AFTER contexto_conversacion",
  );

  await addColumnIfMissing(
    "ventas",
    "modalidad_pago",
    "VARCHAR(30) NULL AFTER total",
  );
  await addColumnIfMissing(
    "ventas",
    "convenio",
    "VARCHAR(100) NULL AFTER modalidad_pago",
  );

  await query(`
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
    )
  `);

  await ensureUtf8mb4ForTable("documentos_clientes");

  await query(`
    CREATE TABLE IF NOT EXISTS security_audit_logs (
      id_audit INT(11) NOT NULL AUTO_INCREMENT,
      channel VARCHAR(30) NOT NULL,
      action VARCHAR(80) NOT NULL,
      outcome VARCHAR(40) NOT NULL,
      actor_type VARCHAR(40) NOT NULL DEFAULT 'system',
      actor_id VARCHAR(150) DEFAULT NULL,
      ip_address VARCHAR(100) DEFAULT NULL,
      user_agent VARCHAR(255) DEFAULT NULL,
      request_path VARCHAR(255) DEFAULT NULL,
      metadata LONGTEXT DEFAULT NULL,
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (id_audit),
      KEY idx_security_audit_channel (channel),
      KEY idx_security_audit_action (action),
      KEY idx_security_audit_created_at (created_at)
    )
  `);

  await ensureUtf8mb4ForTable("security_audit_logs");

  await query(`
    CREATE TABLE IF NOT EXISTS admin_role_reference (
      role_key VARCHAR(30) NOT NULL,
      label VARCHAR(80) NOT NULL,
      permissions_json LONGTEXT NOT NULL,
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      PRIMARY KEY (role_key)
    )
  `);

  await ensureUtf8mb4ForTable("admin_role_reference");

  await query(`
    INSERT INTO admin_role_reference (role_key, label, permissions_json)
    VALUES
      ('admin', 'Administrador', '["dashboard","articulos","intereses","whatsapp:send"]'),
      ('catalogo', 'Gestor de catalogo', '["dashboard","articulos"]'),
      ('analista', 'Analista comercial', '["dashboard","intereses"]')
    ON DUPLICATE KEY UPDATE
      label = VALUES(label),
      permissions_json = VALUES(permissions_json)
  `);

  await query(`
    CREATE TABLE IF NOT EXISTS message_processing_audit (
      id_audit BIGINT NOT NULL AUTO_INCREMENT,
      trace_id VARCHAR(64) NOT NULL,
      batch_id VARCHAR(64) NOT NULL,
      message_id VARCHAR(100) DEFAULT NULL,
      jid VARCHAR(120) DEFAULT NULL,
      event_type VARCHAR(50) NOT NULL,
      status VARCHAR(30) NOT NULL,
      attempt INT NOT NULL DEFAULT 1,
      latency_ms INT DEFAULT NULL,
      processing_ms INT DEFAULT NULL,
      error_message VARCHAR(500) DEFAULT NULL,
      payload_json LONGTEXT DEFAULT NULL,
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (id_audit),
      KEY idx_message_processing_audit_trace (trace_id),
      KEY idx_message_processing_audit_batch (batch_id),
      KEY idx_message_processing_audit_jid (jid),
      KEY idx_message_processing_audit_created_at (created_at)
    )
  `);

  await ensureUtf8mb4ForTable("message_processing_audit");

  await query(`
    CREATE TABLE IF NOT EXISTS message_processing_failures (
      id_failure BIGINT NOT NULL AUTO_INCREMENT,
      trace_id VARCHAR(64) NOT NULL,
      batch_id VARCHAR(64) NOT NULL,
      message_id VARCHAR(100) DEFAULT NULL,
      jid VARCHAR(120) DEFAULT NULL,
      failure_reason VARCHAR(500) NOT NULL,
      last_attempt INT NOT NULL DEFAULT 1,
      payload_json LONGTEXT DEFAULT NULL,
      alert_notified TINYINT(1) NOT NULL DEFAULT 0,
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      resolved_at TIMESTAMP NULL DEFAULT NULL,
      PRIMARY KEY (id_failure),
      KEY idx_message_processing_failures_batch (batch_id),
      KEY idx_message_processing_failures_jid (jid),
      KEY idx_message_processing_failures_created_at (created_at)
    )
  `);

  await ensureUtf8mb4ForTable("message_processing_failures");

  await query(`
    CREATE TABLE IF NOT EXISTS message_processing_inbox (
      id_queue BIGINT NOT NULL AUTO_INCREMENT,
      trace_id VARCHAR(64) NOT NULL,
      batch_id VARCHAR(64) NOT NULL,
      message_id VARCHAR(100) DEFAULT NULL,
      jid VARCHAR(120) DEFAULT NULL,
      status VARCHAR(30) NOT NULL DEFAULT 'queued',
      attempt_count INT NOT NULL DEFAULT 1,
      payload_json LONGTEXT NOT NULL,
      last_error VARCHAR(500) DEFAULT NULL,
      available_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      locked_at TIMESTAMP NULL DEFAULT NULL,
      completed_at TIMESTAMP NULL DEFAULT NULL,
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      PRIMARY KEY (id_queue),
      KEY idx_message_processing_inbox_status (status),
      KEY idx_message_processing_inbox_available (available_at),
      KEY idx_message_processing_inbox_jid (jid),
      KEY idx_message_processing_inbox_created_at (created_at)
    )
  `);

  await ensureUtf8mb4ForTable("message_processing_inbox");
}

module.exports = {
  ensureConversationSchema,
};
