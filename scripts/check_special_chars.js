const { query, pool } = require("../services/database.service");

async function run() {
  const charsetRows = await query("SHOW VARIABLES LIKE 'character_set_%'");

  const articleRows = await query(`
    SELECT
      id_articulo,
      nombre,
      HEX(nombre) AS hex_nombre
    FROM articulos
    WHERE nombre LIKE '%?%' OR nombre LIKE '%ó%' OR nombre LIKE '%á%' OR nombre LIKE '%é%'
    ORDER BY id_articulo
  `);

  console.log(JSON.stringify({ charsetRows, articleRows }, null, 2));
}

run()
  .then(async () => {
    await pool.end();
    process.exit(0);
  })
  .catch(async (error) => {
    console.error(error);
    await pool.end();
    process.exit(1);
  });
