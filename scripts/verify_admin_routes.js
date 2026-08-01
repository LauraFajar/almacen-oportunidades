const { createApp } = require("../app");
const { pool } = require("../services/database.service");

const ROUTES = [
  { path: "/admin", markers: ["Dashboard administrativo inicial", "Resumen operativo"] },
  { path: "/admin/clientes", markers: ["Modulo de clientes", "Modulo en construccion"] },
  { path: "/admin/ventas", markers: ["Modulo de ventas", "Modulo en construccion"] },
  { path: "/admin/articulos", markers: ["Modulo de articulos", "Modulo en construccion"] },
  { path: "/admin/intereses", markers: ["Modulo de intereses", "Modulo en construccion"] },
  { path: "/admin/base-datos", markers: ["Modulo de base de datos", "Modulo en construccion"] },
  { path: "/admin/auditoria", markers: ["Modulo de auditoria", "Modulo en construccion"] },
  { path: "/admin/usuarios", markers: ["Modulo de usuarios y roles", "Modulo en construccion"] },
];

async function verifyRoute(baseUrl, routeConfig) {
  const response = await fetch(`${baseUrl}${routeConfig.path}`);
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
    const results = [];

    for (const routeConfig of ROUTES) {
      results.push(await verifyRoute(baseUrl, routeConfig));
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
