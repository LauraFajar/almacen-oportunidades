const { query } = require("../database.service");
const { CATEGORY_OPTIONS } = require("../product.service");

const CATEGORY_LABELS = CATEGORY_OPTIONS.map((option) => option.label);
const DAY_LABELS = {
  1: "Domingo",
  2: "Lunes",
  3: "Martes",
  4: "Miercoles",
  5: "Jueves",
  6: "Viernes",
  7: "Sabado",
};

function buildNormalizedInterestExpression(column = "i.termino_busqueda") {
  return `
    LOWER(
      TRIM(
        REPLACE(
          REPLACE(
            REPLACE(${column}, 'Categoría: ', ''),
            'Categoria: ',
            ''
          ),
          'Categoría:',
          ''
        )
      )
    )
  `;
}

function buildNormalizedArticleCategoryExpression(column = "a.categoria") {
  return `LOWER(TRIM(COALESCE(${column}, '')))`;
}

function buildCategoryCaseSql() {
  const normalizedInterest = buildNormalizedInterestExpression();
  const normalizedArticleCategory = buildNormalizedArticleCategoryExpression();

  const clauses = CATEGORY_OPTIONS.map((option) => {
    const normalizedTerms = Array.from(
      new Set(
        [...option.aliases, ...option.categoryMatches].map((term) =>
          term.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase(),
        ),
      ),
    );
    const quotedTerms = normalizedTerms.map((term) => `'${term}'`).join(", ");

    return `
      WHEN ${normalizedInterest} IN (${quotedTerms}) THEN '${option.label}'
      WHEN ${normalizedArticleCategory} IN (${quotedTerms}) THEN '${option.label}'
    `;
  }).join("\n");

  return `
    CASE
      ${clauses}
      ELSE 'Sin categoria'
    END
  `;
}

function normalizeDateString(value) {
  const normalized = String(value ?? "").trim();
  return /^\d{4}-\d{2}-\d{2}$/.test(normalized) ? normalized : "";
}

function buildFilterContext(filters = {}) {
  const endDate = normalizeDateString(filters.endDate) || new Date().toISOString().slice(0, 10);
  const startDate =
    normalizeDateString(filters.startDate) ||
    new Date(Date.now() - 29 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
  const selectedCategory = CATEGORY_LABELS.includes(filters.category)
    ? filters.category
    : "";

  return {
    startDate: startDate <= endDate ? startDate : endDate,
    endDate,
    category: selectedCategory,
  };
}

function buildInterestWhereClause(filterContext, params) {
  const categoryCaseSql = buildCategoryCaseSql();
  const conditions = [
    "i.fecha_busqueda >= ?",
    "i.fecha_busqueda < DATE_ADD(?, INTERVAL 1 DAY)",
  ];

  params.push(filterContext.startDate, filterContext.endDate);

  if (filterContext.category) {
    conditions.push(`${categoryCaseSql} = ?`);
    params.push(filterContext.category);
  }

  return {
    whereSql: conditions.join(" AND "),
    categoryCaseSql,
  };
}

function formatPercent(value) {
  if (!Number.isFinite(value)) {
    return "0%";
  }

  return `${Math.round(value)}%`;
}

function formatDateKey(value) {
  if (!value) {
    return "";
  }

  const date = value instanceof Date ? value : new Date(value);

  if (Number.isNaN(date.getTime())) {
    return String(value);
  }

  return date.toISOString().slice(0, 10);
}

function formatPeakLabel(row) {
  if (!row) {
    return "Sin datos recientes";
  }

  const hour = Number(row.hour_of_day || 0);
  const period = hour >= 12 ? "p. m." : "a. m.";
  const normalizedHour = hour % 12 === 0 ? 12 : hour % 12;

  return `${DAY_LABELS[row.day_of_week] || "Sin dia"} ${normalizedHour} ${period}`;
}

async function getInterestDashboardData(filters = {}) {
  const filterContext = buildFilterContext(filters);
  const baseParams = [];
  const { whereSql, categoryCaseSql } = buildInterestWhereClause(
    filterContext,
    baseParams,
  );

  const joins = `
    FROM intereses i
    LEFT JOIN articulos a
      ON LOWER(TRIM(i.termino_busqueda)) = LOWER(TRIM(a.nombre))
    LEFT JOIN clientes c
      ON c.id_cliente = i.id_cliente
  `;

  const [
    totalRows,
    uniqueClientsRows,
    convertedRows,
    peakRows,
    categoryRows,
    temporalRows,
    topTermsRows,
    topUsersRows,
  ] = await Promise.all([
    query(
      `
        SELECT COUNT(*) AS total
        ${joins}
        WHERE ${whereSql}
      `,
      [...baseParams],
    ),
    query(
      `
        SELECT COUNT(DISTINCT i.id_cliente) AS total
        ${joins}
        WHERE ${whereSql}
      `,
      [...baseParams],
    ),
    query(
      `
        SELECT COUNT(DISTINCT i.id_cliente) AS total
        ${joins}
        WHERE ${whereSql}
          AND EXISTS (
            SELECT 1
            FROM ventas v
            WHERE v.id_cliente = i.id_cliente
          )
      `,
      [...baseParams],
    ),
    query(
      `
        SELECT
          DAYOFWEEK(i.fecha_busqueda) AS day_of_week,
          HOUR(i.fecha_busqueda) AS hour_of_day,
          COUNT(*) AS total
        ${joins}
        WHERE ${whereSql}
        GROUP BY DAYOFWEEK(i.fecha_busqueda), HOUR(i.fecha_busqueda)
        ORDER BY total DESC, day_of_week ASC, hour_of_day ASC
        LIMIT 1
      `,
      [...baseParams],
    ),
    query(
      `
        SELECT
          ${categoryCaseSql} AS categoria,
          COUNT(*) AS total
        ${joins}
        WHERE ${whereSql}
        GROUP BY categoria
        ORDER BY total DESC, categoria ASC
      `,
      [...baseParams],
    ),
    query(
      `
        SELECT
          DATE_FORMAT(i.fecha_busqueda, '%Y-%m-%d') AS fecha,
          COUNT(*) AS total
        ${joins}
        WHERE ${whereSql}
        GROUP BY DATE_FORMAT(i.fecha_busqueda, '%Y-%m-%d')
        ORDER BY fecha ASC
      `,
      [...baseParams],
    ),
    query(
      `
        SELECT
          i.termino_busqueda AS termino,
          ${categoryCaseSql} AS categoria,
          COUNT(*) AS total
        ${joins}
        WHERE ${whereSql}
        GROUP BY i.termino_busqueda, categoria
        ORDER BY total DESC, termino ASC
        LIMIT 5
      `,
      [...baseParams],
    ),
    query(
      `
        SELECT
          COALESCE(c.telefono, CONCAT('Cliente #', i.id_cliente)) AS usuario,
          COUNT(*) AS total
        ${joins}
        WHERE ${whereSql}
        GROUP BY usuario
        ORDER BY total DESC, usuario ASC
        LIMIT 5
      `,
      [...baseParams],
    ),
  ]);

  const totalConsultas = Number(totalRows[0]?.total || 0);
  const clientesUnicos = Number(uniqueClientsRows[0]?.total || 0);
  const clientesConvertidos = Number(convertedRows[0]?.total || 0);
  const tasaResolucion = clientesUnicos
    ? (clientesConvertidos / clientesUnicos) * 100
    : 0;

  return {
    filters: {
      ...filterContext,
      availableCategories: CATEGORY_LABELS,
    },
    summary: {
      totalConsultas,
      clientesUnicos,
      clientesConvertidos,
      tasaResolucion,
      tasaResolucionLabel: formatPercent(tasaResolucion),
      picoActividad: formatPeakLabel(peakRows[0] || null),
    },
    charts: {
      categories: categoryRows.map((row) => ({
        label: row.categoria || "Sin categoria",
        value: Number(row.total || 0),
      })),
      temporal: temporalRows.map((row) => ({
        label: formatDateKey(row.fecha),
        value: Number(row.total || 0),
      })),
      topTerms: topTermsRows.map((row) => ({
        label: row.termino || "Sin termino",
        category: row.categoria || "Sin categoria",
        value: Number(row.total || 0),
      })),
      topUsers: topUsersRows.map((row) => ({
        label: row.usuario || "Sin usuario",
        value: Number(row.total || 0),
      })),
    },
    generatedAt: new Date().toISOString(),
  };
}

module.exports = {
  getInterestDashboardData,
  buildFilterContext,
};
