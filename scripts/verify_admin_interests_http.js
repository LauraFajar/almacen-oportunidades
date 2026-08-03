const { createApp } = require("../app");
const { pool } = require("../services/database.service");

process.env.ADMIN_PANEL_ACCOUNTS_JSON = JSON.stringify([
  { username: "admin", password: "AdminPanel#2026!", role: "admin" },
]);

function buildAuthHeader() {
  const username = "admin";
  const password = "AdminPanel#2026!";
  return `Basic ${Buffer.from(`${username}:${password}`).toString("base64")}`;
}

async function main() {
  const app = createApp();
  const server = app.listen(0);

  try {
    const { port } = server.address();
    const baseUrl = `http://127.0.0.1:${port}`;

    const unauthorizedResponse = await fetch(`${baseUrl}/admin/intereses`, {
      redirect: "manual",
    });

    if (unauthorizedResponse.status !== 401) {
      throw new Error(`Se esperaba 401 sin credenciales y se obtuvo ${unauthorizedResponse.status}.`);
    }

    const authorizedResponse = await fetch(`${baseUrl}/admin/intereses`, {
      headers: {
        Authorization: buildAuthHeader(),
      },
    });

    const html = await authorizedResponse.text();

    if (
      authorizedResponse.status !== 200 ||
      !html.includes("Gestión de intereses") ||
      !html.includes("Distribución por categorías")
    ) {
      throw new Error("La vista HTML del modulo de intereses no renderizo correctamente.");
    }

    const dataResponse = await fetch(
      `${baseUrl}/admin/intereses/data?startDate=2026-07-01&endDate=2026-07-31&category=Lavadoras`,
      {
        headers: {
          Authorization: buildAuthHeader(),
        },
      },
    );

    const payload = await dataResponse.json();

    if (
      dataResponse.status !== 200 ||
      !payload.summary ||
      !payload.charts ||
      !Array.isArray(payload.charts.temporal)
    ) {
      throw new Error("La API JSON del modulo de intereses no respondio con la estructura esperada.");
    }

    console.log("ADMIN_INTERESTS_HTTP_OK");
  } finally {
    await new Promise((resolve) => server.close(resolve));
    await pool.end();
  }
}

main().catch((error) => {
  console.error("ADMIN_INTERESTS_HTTP_ERROR", error.message);
  process.exit(1);
});
