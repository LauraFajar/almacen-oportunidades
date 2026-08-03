const { createApp } = require("../app");
const { pool, query } = require("../services/database.service");

process.env.ADMIN_PANEL_ACCOUNTS_JSON = JSON.stringify([
  { username: "admin", password: "AdminPanel#2026!", role: "admin" },
]);

function buildAuthHeader() {
  return `Basic ${Buffer.from("admin:AdminPanel#2026!").toString("base64")}`;
}

function extractCsrfToken(html) {
  const tokenMatch = html.match(/name="csrfToken"\s+value="([^"]+)"/);
  return tokenMatch?.[1] || "";
}

function extractCsrfCookie(setCookieHeaders = []) {
  const cookieSource = Array.isArray(setCookieHeaders) ? setCookieHeaders : [setCookieHeaders];
  const csrfCookie = cookieSource.find((item) => String(item).startsWith("admin_csrf="));

  return csrfCookie ? csrfCookie.split(";")[0] : "";
}

async function getAdminArtifacts(baseUrl) {
  const response = await fetch(`${baseUrl}/admin/articulos`, {
    headers: {
      Authorization: buildAuthHeader(),
    },
  });

  const html = await response.text();
  const csrfToken = extractCsrfToken(html);
  const setCookieHeaders = response.headers.getSetCookie
    ? response.headers.getSetCookie()
    : [response.headers.get("set-cookie")].filter(Boolean);
  const csrfCookie = extractCsrfCookie(setCookieHeaders);

  if (response.status !== 200 || !csrfToken || !csrfCookie) {
    throw new Error("No se pudo obtener el token CSRF o la cookie del panel.");
  }

  return {
    csrfToken,
    cookieHeader: csrfCookie,
  };
}

async function postForm(baseUrl, path, fields, adminArtifacts) {
  const body = new URLSearchParams({
    ...fields,
    csrfToken: adminArtifacts.csrfToken,
  });

  return fetch(`${baseUrl}${path}`, {
    method: "POST",
    headers: {
      Authorization: buildAuthHeader(),
      Cookie: adminArtifacts.cookieHeader,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body,
    redirect: "manual",
  });
}

async function main() {
  const app = createApp();
  const server = app.listen(0);
  const uniqueReference = `ADMIN-TEST-${Date.now()}`;

  try {
    const { port } = server.address();
    const baseUrl = `http://127.0.0.1:${port}`;
    const adminArtifacts = await getAdminArtifacts(baseUrl);

    const createResponse = await postForm(baseUrl, "/admin/articulos/new", {
      referencia: uniqueReference,
      nombre: "Articulo temporal de prueba",
      descripcion: "Registro creado por verificacion automatizada.",
      imagen1Url: "https://example.com/img-1.jpg",
      imagen2Url: "https://example.com/img-2.jpg",
      marca: "QA",
      categoria: "Computadores",
      estado: "Disponible",
      precio: "123456",
      search: "",
    }, adminArtifacts);

    console.log(`CREATE ${createResponse.status}`);

    const createdRows = await query(
      "SELECT id_articulo, nombre, precio FROM articulos WHERE referencia = ? LIMIT 1",
      [uniqueReference],
    );

    if (!createdRows.length) {
      throw new Error("No se encontro el articulo creado.");
    }

    const articuloId = createdRows[0].id_articulo;
    console.log(`CREATED_ID ${articuloId}`);

    const updateResponse = await postForm(
      baseUrl,
      `/admin/articulos/${articuloId}/update`,
      {
        referencia: uniqueReference,
        nombre: "Articulo temporal actualizado",
        descripcion: "Registro actualizado por verificacion automatizada.",
        imagen1Url: "https://example.com/img-1-updated.jpg",
        imagen2Url: "https://example.com/img-2-updated.jpg",
        marca: "QA",
        categoria: "Computadores",
        estado: "Agotado",
        precio: "654321",
        search: "",
      },
      adminArtifacts,
    );

    console.log(`UPDATE ${updateResponse.status}`);

    const updatedRows = await query(
      "SELECT nombre, estado, precio FROM articulos WHERE id_articulo = ? LIMIT 1",
      [articuloId],
    );

    if (!updatedRows.length || updatedRows[0].nombre !== "Articulo temporal actualizado") {
      throw new Error("No se reflejo la actualizacion del articulo.");
    }

    console.log(`UPDATED_NAME ${updatedRows[0].nombre}`);

    const deleteResponse = await postForm(
      baseUrl,
      `/admin/articulos/${articuloId}/delete`,
      { search: "" },
      adminArtifacts,
    );

    console.log(`DELETE ${deleteResponse.status}`);

    const deletedRows = await query(
      "SELECT COUNT(*) AS total FROM articulos WHERE id_articulo = ?",
      [articuloId],
    );

    if (Number(deletedRows[0]?.total || 0) !== 0) {
      throw new Error("El articulo temporal no fue eliminado.");
    }

    console.log("CRUD_OK");
  } finally {
    await new Promise((resolve) => server.close(resolve));
    await pool.end();
  }
}

main().catch((error) => {
  console.error("VALIDATION_ERROR", error.message);
  process.exit(1);
});
