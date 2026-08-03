const jwt = require("jsonwebtoken");
const { createApp } = require("../app");
const { pool, query } = require("../services/database.service");

process.env.JWT_SECRET = process.env.JWT_SECRET || "12345678901234567890123456789012";
process.env.JWT_ISSUER = process.env.JWT_ISSUER || "qa-suite";
process.env.JWT_AUDIENCE = process.env.JWT_AUDIENCE || "whatsapp-api";
process.env.APP_COOKIE_SECRET =
  process.env.APP_COOKIE_SECRET || "abcdefghijklmnopqrstuvwxyz123456";
process.env.ADMIN_PANEL_ACCOUNTS_JSON = JSON.stringify([
  { username: "admin", password: "AdminPanel#2026!", role: "admin" },
]);

function buildToken(payload) {
  return jwt.sign(payload, process.env.JWT_SECRET, {
    issuer: process.env.JWT_ISSUER,
    audience: process.env.JWT_AUDIENCE,
    expiresIn: "15m",
  });
}

function buildAuthHeader(token) {
  return `Bearer ${token}`;
}

function buildAdminHeader() {
  return `Basic ${Buffer.from("admin:AdminPanel#2026!").toString("base64")}`;
}

async function main() {
  const app = createApp();
  const server = app.listen(0);

  try {
    const { port } = server.address();
    const baseUrl = `http://127.0.0.1:${port}`;

    const missingTokenResponse = await fetch(`${baseUrl}/api/whatsapp/send`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ number: "573001234567", message: "hola" }),
    });

    if (missingTokenResponse.status !== 401) {
      throw new Error(`Se esperaba 401 sin token y se obtuvo ${missingTokenResponse.status}.`);
    }

    const tokenWithoutPermission = buildToken({
      sub: "user-without-send",
      permissions: ["dashboard:read"],
    });
    const forbiddenResponse = await fetch(`${baseUrl}/api/whatsapp/send`, {
      method: "POST",
      headers: {
        Authorization: buildAuthHeader(tokenWithoutPermission),
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ number: "573001234567", message: "hola" }),
    });

    if (forbiddenResponse.status !== 403) {
      throw new Error(`Se esperaba 403 sin permiso whatsapp:send y se obtuvo ${forbiddenResponse.status}.`);
    }

    const validToken = buildToken({
      sub: "qa-security",
      permissions: ["whatsapp:send"],
    });
    const authorizedResponse = await fetch(`${baseUrl}/api/whatsapp/send`, {
      method: "POST",
      headers: {
        Authorization: buildAuthHeader(validToken),
        "Content-Type": "application/json",
      },
      body: JSON.stringify({}),
    });

    if (authorizedResponse.status !== 400) {
      throw new Error(`Se esperaba 400 tras pasar autenticación JWT y se obtuvo ${authorizedResponse.status}.`);
    }

    const adminPage = await fetch(`${baseUrl}/admin/articulos`, {
      headers: {
        Authorization: buildAdminHeader(),
      },
    });
    const html = await adminPage.text();
    const csrfToken = html.match(/name="csrfToken"\s+value="([^"]+)"/)?.[1] || "";

    if (adminPage.status !== 200 || !csrfToken) {
      throw new Error("No se pudo obtener el formulario del panel con token CSRF.");
    }

    const csrfFailure = await fetch(`${baseUrl}/admin/articulos/new`, {
      method: "POST",
      headers: {
        Authorization: buildAdminHeader(),
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: new URLSearchParams({
        referencia: `NO-CSRF-${Date.now()}`,
        nombre: "Articulo invalido",
        categoria: "Computadores",
        estado: "Disponible",
        precio: "1000",
      }),
    });

    if (csrfFailure.status !== 403) {
      throw new Error(`Se esperaba 403 sin CSRF y se obtuvo ${csrfFailure.status}.`);
    }

    const auditRows = await query(
      `
        SELECT channel, action, outcome
        FROM security_audit_logs
        WHERE action IN ('whatsapp:send', 'whatsapp_send', 'csrf_validation')
        ORDER BY id_audit DESC
        LIMIT 10
      `,
    );

    const outcomes = auditRows.map((row) => `${row.action}:${row.outcome}`);

    if (
      !outcomes.some((value) => value === "whatsapp:send:missing_token") ||
      !outcomes.some((value) => value === "whatsapp:send:forbidden") ||
      !outcomes.some((value) => value === "whatsapp_send:validation_error") ||
      !outcomes.some((value) => value === "csrf_validation:failed")
    ) {
      throw new Error("La auditoría de seguridad no registró todos los eventos esperados.");
    }

    console.log("SECURITY_CONTROLS_OK");
  } finally {
    await new Promise((resolve) => server.close(resolve));
    await pool.end();
  }
}

main().catch((error) => {
  console.error("SECURITY_CONTROLS_ERROR", error.message);
  process.exit(1);
});
