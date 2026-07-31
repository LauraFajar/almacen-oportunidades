const { query, pool } = require("../services/database.service");

async function run() {
  const charsetRows = await query("SHOW VARIABLES LIKE 'character_set_%'");
  const articleRows = await query(`
    SELECT
      id_articulo,
      nombre,
      HEX(nombre) AS hex_nombre,
      categoria,
      HEX(categoria) AS hex_categoria
    FROM articulos
    ORDER BY id_articulo
  `);

  console.log(
    JSON.stringify(
      {
        charsetRows,
        articleRows,
      },
      null,
      2,
    ),
  );
}

run()
  .then(async () => {
    await pool.end();
  })
  .catch(async (error) => {
    console.error(error);
    await pool.end();
    process.exit(1);
  });
