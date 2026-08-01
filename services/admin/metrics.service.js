const { query, testConnection } = require("../database.service");
const { getConnectionState } = require("../whatsapp.service");

async function safeCount(sql) {
  try {
    const rows = await query(sql);
    const firstRow = Array.isArray(rows) ? rows[0] : null;

    return Number(firstRow?.total || 0);
  } catch {
    return null;
  }
}

async function getDashboardMetrics() {
  const [clientes, ventas, articulos, intereses] = await Promise.all([
    safeCount("SELECT COUNT(*) AS total FROM clientes"),
    safeCount("SELECT COUNT(*) AS total FROM ventas"),
    safeCount("SELECT COUNT(*) AS total FROM articulos"),
    safeCount("SELECT COUNT(*) AS total FROM intereses"),
  ]);

  let databaseStatus = "Conectada";
  let databaseStatusTone = "success";

  try {
    await testConnection();
  } catch {
    databaseStatus = "Con incidencias";
    databaseStatusTone = "warning";
  }

  const whatsappState = getConnectionState();
  const normalizedWhatsappState =
    whatsappState === "open"
      ? "Conectado"
      : whatsappState === "close"
        ? "Desconectado"
        : "En inicializacion";

  return {
    metrics: [
      {
        label: "Clientes activos",
        value: clientes === null ? "Pendiente" : clientes.toLocaleString("es-CO"),
        helper: "Base lista para gestión de clientes",
        tone: "primary",
      },
      {
        label: "Ventas registradas",
        value: ventas === null ? "Pendiente" : ventas.toLocaleString("es-CO"),
        helper: "Escalable a filtros por periodo",
        tone: "primary",
      },
      {
        label: "Artículos en catálogo",
        value: articulos === null ? "Pendiente" : articulos.toLocaleString("es-CO"),
        helper: "Fuente del flujo comercial y del panel",
        tone: "primary",
      },
      {
        label: "Intereses registrados",
        value: intereses === null ? "Pendiente" : intereses.toLocaleString("es-CO"),
        helper: "Base para modulo estadístico",
        tone: "primary",
      },
      {
        label: "Estado de MySQL",
        value: databaseStatus,
        helper: "Monitoreo base del backend",
        tone: databaseStatusTone,
      },
      {
        label: "Estado de WhatsApp",
        value: normalizedWhatsappState,
        helper: "Integración con atención automatizada",
        tone: whatsappState === "open" ? "success" : "warning",
      },
    ],
    quickLinks: [
      {
        moduleKey: "articulos",
        title: "Administrar articulos",
        description: "Preparar el catalogo que consume el bot y el futuro panel operativo.",
        href: "/admin/articulos",
      },
      {
        moduleKey: "intereses",
        title: "Analizar intereses",
        description: "Visualizar consultas, tendencias comerciales y distribucion por categoria.",
        href: "/admin/intereses",
      },
    ],
  };
}

module.exports = {
  getDashboardMetrics,
};
