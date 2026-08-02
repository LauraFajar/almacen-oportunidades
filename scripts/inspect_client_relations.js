const { query, pool } = require("../services/database.service");

async function main() {
  const keyUsage = await query(`
    SELECT
      TABLE_NAME,
      COLUMN_NAME,
      CONSTRAINT_NAME,
      REFERENCED_TABLE_NAME,
      REFERENCED_COLUMN_NAME
    FROM information_schema.KEY_COLUMN_USAGE
    WHERE
      TABLE_SCHEMA = DATABASE()
      AND (
        TABLE_NAME IN ("clientes", "intereses", "ventas", "documentos_clientes", "detalle_ventas")
        OR REFERENCED_TABLE_NAME IN ("clientes", "intereses", "ventas", "documentos_clientes", "detalle_ventas")
      )
    ORDER BY TABLE_NAME, CONSTRAINT_NAME, COLUMN_NAME
  `);

  const referentialRules = await query(`
    SELECT
      CONSTRAINT_NAME,
      TABLE_NAME,
      REFERENCED_TABLE_NAME,
      UPDATE_RULE,
      DELETE_RULE
    FROM information_schema.REFERENTIAL_CONSTRAINTS
    WHERE
      CONSTRAINT_SCHEMA = DATABASE()
      AND (
        TABLE_NAME IN ("intereses", "ventas", "documentos_clientes", "detalle_ventas")
        OR REFERENCED_TABLE_NAME IN ("clientes", "ventas")
      )
    ORDER BY TABLE_NAME, CONSTRAINT_NAME
  `);

  const tables = ["clientes", "intereses", "ventas", "detalle_ventas", "documentos_clientes"];

  console.log("=== KEY_COLUMN_USAGE ===");
  console.log(JSON.stringify(keyUsage, null, 2));
  console.log("\n=== REFERENTIAL_CONSTRAINTS ===");
  console.log(JSON.stringify(referentialRules, null, 2));

  for (const table of tables) {
    const rows = await query(`SHOW CREATE TABLE ${table}`);
    console.log(`\n=== ${table.toUpperCase()} ===`);
    console.log(rows[0]["Create Table"]);
  }
}

main()
  .catch((error) => {
    console.error("INSPECT_CLIENT_RELATIONS_ERROR", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await pool.end();
  });
