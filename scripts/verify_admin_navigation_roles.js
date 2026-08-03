const { createApp } = require("../app");
const { pool } = require("../services/database.service");

const originalAccounts = process.env.ADMIN_PANEL_ACCOUNTS_JSON;

process.env.ADMIN_PANEL_ACCOUNTS_JSON = JSON.stringify([
  { username: "admin", password: "AdminPanel#2026!", role: "admin" },
  { username: "catalogo", password: "Catalogo#2026!", role: "catalogo" },
  { username: "analista", password: "Analista#2026!", role: "analista" },
]);

function authHeader(username, password) {
  return `Basic ${Buffer.from(`${username}:${password}`).toString("base64")}`;
}

async function fetchText(url, username, password) {
  const response = await fetch(url, {
    headers: {
      Authorization: authHeader(username, password),
    },
  });

  return {
    status: response.status,
    text: await response.text(),
  };
}

function extractSidebarLinks(html) {
  return Array.from(
    html.matchAll(/<a\s+class="admin-nav__link[^"]*"\s+href="([^"]+)"/g),
  ).map((match) => match[1]);
}

let verificationError = null;

async function main() {
  const app = createApp();
  const server = app.listen(0);
  server.unref();

  try {
    const { port } = server.address();
    const baseUrl = `http://127.0.0.1:${port}`;

    const adminPage = await fetchText(`${baseUrl}/admin`, "admin", "AdminPanel#2026!");
    const adminLinks = extractSidebarLinks(adminPage.text);
    if (
      adminPage.status !== 200 ||
      !adminLinks.includes("/admin") ||
      !adminLinks.includes("/admin/articulos") ||
      !adminLinks.includes("/admin/intereses") ||
      adminLinks.includes("/admin/clientes") ||
      adminLinks.includes("/admin/ventas") ||
      adminLinks.includes("/admin/base-datos") ||
      adminLinks.includes("/admin/auditoria") ||
      adminLinks.includes("/admin/usuarios")
    ) {
      throw new Error("La navegacion del rol admin no coincide con los modulos permitidos.");
    }

    const catalogoPage = await fetchText(`${baseUrl}/admin`, "catalogo", "Catalogo#2026!");
    const catalogoLinks = extractSidebarLinks(catalogoPage.text);
    if (
      catalogoPage.status !== 200 ||
      !catalogoLinks.includes("/admin") ||
      !catalogoLinks.includes("/admin/articulos") ||
      catalogoLinks.includes("/admin/intereses")
    ) {
      throw new Error("La navegacion del rol catalogo no coincide con los modulos permitidos.");
    }

    const analistaPage = await fetchText(`${baseUrl}/admin`, "analista", "Analista#2026!");
    const analistaLinks = extractSidebarLinks(analistaPage.text);
    if (
      analistaPage.status !== 200 ||
      !analistaLinks.includes("/admin") ||
      !analistaLinks.includes("/admin/intereses") ||
      analistaLinks.includes("/admin/articulos")
    ) {
      throw new Error("La navegacion del rol analista no coincide con los modulos permitidos.");
    }

    const forbiddenForCatalogo = await fetch(`${baseUrl}/admin/intereses`, {
      headers: {
        Authorization: authHeader("catalogo", "Catalogo#2026!"),
      },
    });
    if (forbiddenForCatalogo.status !== 403) {
      throw new Error("El rol catalogo deberia tener restringido el acceso a intereses.");
    }

    const forbiddenForAnalista = await fetch(`${baseUrl}/admin/articulos`, {
      headers: {
        Authorization: authHeader("analista", "Analista#2026!"),
      },
    });
    if (forbiddenForAnalista.status !== 403) {
      throw new Error("El rol analista deberia tener restringido el acceso a articulos.");
    }

    const removedModule = await fetch(`${baseUrl}/admin/clientes`, {
      headers: {
        Authorization: authHeader("admin", "AdminPanel#2026!"),
      },
    });
    if (removedModule.status !== 404) {
      throw new Error("La ruta de un modulo descartado deberia responder 404.");
    }

  } finally {
    process.env.ADMIN_PANEL_ACCOUNTS_JSON = originalAccounts;
    await new Promise((resolve) => server.close(resolve));
    await pool.end();
  }
}

main()
  .then(() => {
    console.log("ADMIN_NAVIGATION_ROLES_OK");
  })
  .catch((error) => {
    verificationError = error;
    console.error("ADMIN_NAVIGATION_ROLES_ERROR", error.message);
  })
  .finally(() => {
    process.exitCode = verificationError ? 1 : 0;
  });
