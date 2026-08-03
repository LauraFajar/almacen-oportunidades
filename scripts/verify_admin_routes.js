const { createApp } = require("../app");
const { pool } = require("../services/database.service");

process.env.ADMIN_PANEL_ACCOUNTS_JSON = JSON.stringify([
  { username: "admin", password: "AdminPanel#2026!", role: "admin" },
]);

const ROUTES = [
  { path: "/admin", markers: ["Panel administrativo", "Resumen operativo"] },
  { path: "/admin/articulos", markers: ["Gestión de artículos", "Artículos registrados"] },
  { path: "/admin/intereses", markers: ["Gestión de intereses", "Distribución por categorías"] },
];

function buildAuthHeader() {
  return `Basic ${Buffer.from("admin:AdminPanel#2026!").toString("base64")}`;
}

async function verifyRoute(baseUrl, routeConfig) {
  const response = await fetch(`${baseUrl}${routeConfig.path}`, {
    headers: {
      Authorization: buildAuthHeader(),
    },
  });
  const html = await response.text();

  const missingMarkers = routeConfig.markers.filter(
    (marker) => !html.includes(marker),
  );

  return {
    path: routeConfig.path,
    status: response.status,
    ok: response.ok && missingMarkers.length === 0,
    missingMarkers,
  };
}

async function main() {
  const app = createApp();
  const server = app.listen(0);

  try {
    const { port } = server.address();
    const baseUrl = `http://127.0.0.1:${port}`;
    const unauthorizedResponse = await fetch(`${baseUrl}/admin`);

    if (unauthorizedResponse.status !== 401) {
      throw new Error(`El panel debería responder 401 sin credenciales y respondió ${unauthorizedResponse.status}.`);
    }

    const results = [];

    for (const routeConfig of ROUTES) {
      results.push(await verifyRoute(baseUrl, routeConfig));
    }

    const removedModule = await fetch(`${baseUrl}/admin/clientes`, {
      headers: {
        Authorization: buildAuthHeader(),
      },
    });

    if (removedModule.status !== 404) {
      throw new Error(`La ruta /admin/clientes debería responder 404 y respondió ${removedModule.status}.`);
    }

    const failures = results.filter((result) => !result.ok);

    for (const result of results) {
      const suffix =
        result.missingMarkers.length > 0
          ? ` | faltan: ${result.missingMarkers.join(", ")}`
          : "";

      console.log(
        `${result.ok ? "OK" : "FAIL"} ${result.path} -> ${result.status}${suffix}`,
      );
    }

    if (failures.length > 0) {
      process.exitCode = 1;
    }
  } finally {
    await new Promise((resolve) => server.close(resolve));
    await pool.end();
  }
}

main().catch((error) => {
  console.error("Fallo validando rutas admin:", error);
  process.exit(1);
});
