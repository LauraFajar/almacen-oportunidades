const { getInterestDashboardData } = require("../services/admin/interests-admin.service");
const { pool, query } = require("../services/database.service");

async function main() {
  const filters = {
    startDate: "2026-07-01",
    endDate: "2026-07-31",
  };

  const dashboard = await getInterestDashboardData(filters);
  const rawTotalRows = await query(
    `
      SELECT COUNT(*) AS total
      FROM intereses
      WHERE fecha_busqueda >= ? AND fecha_busqueda < DATE_ADD(?, INTERVAL 1 DAY)
    `,
    [filters.startDate, filters.endDate],
  );

  const rawTotal = Number(rawTotalRows[0]?.total || 0);

  if (dashboard.summary.totalConsultas !== rawTotal) {
    throw new Error(`Total de consultas inconsistente: dashboard=${dashboard.summary.totalConsultas} raw=${rawTotal}`);
  }

  const categorySum = (dashboard.charts.categories || []).reduce(
    (sum, item) => sum + Number(item.value || 0),
    0,
  );

  if (categorySum !== dashboard.summary.totalConsultas) {
    throw new Error("La suma de la distribucion por categorias no coincide con el total de consultas.");
  }

  const filteredDashboard = await getInterestDashboardData({
    ...filters,
    category: "Lavadoras",
  });

  const filteredCategorySet = new Set(
    (filteredDashboard.charts.categories || []).map((item) => item.label),
  );

  if (filteredCategorySet.size > 1 || (filteredCategorySet.size === 1 && !filteredCategorySet.has("Lavadoras"))) {
    throw new Error("El filtro por categoria no esta normalizando correctamente los datos.");
  }

  console.log("INTERESTS_METRICS_OK");
} 

main()
  .catch((error) => {
    console.error("INTERESTS_METRICS_ERROR", error.message);
    process.exitCode = 1;
  })
  .finally(async () => {
    await pool.end();
  });
