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
}

module.exports = {
  ensureConversationSchema,
};
