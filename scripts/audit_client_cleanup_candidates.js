const { query, pool } = require("../services/database.service");

async function main() {
  const rows = await query(`
    SELECT
      c.id_cliente,
      c.telefono,
      (
        SELECT COUNT(*)
        FROM intereses i
        WHERE i.id_cliente = c.id_cliente
      ) AS intereses_count,
      (
        SELECT COUNT(*)
        FROM ventas v
        WHERE v.id_cliente = c.id_cliente
      ) AS ventas_count,
      (
        SELECT COUNT(*)
        FROM documentos_clientes dc
        WHERE dc.id_cliente = c.id_cliente
      ) AS documentos_count
    FROM clientes c
    WHERE
      c.telefono NOT REGEXP '^[0-9]{8,15}$'
      OR c.telefono IN (
        '573007771122',
        '573006661122',
        '573005551122',
        '573004441122',
        '573003331122',
        '573009991122',
        '573008881122'
      )
    ORDER BY c.id_cliente
  `);

  console.log(JSON.stringify(rows, null, 2));
}

main()
  .catch((error) => {
    console.error("AUDIT_CLIENT_CLEANUP_CANDIDATES_ERROR", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await pool.end();
  });
