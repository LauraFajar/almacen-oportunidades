function isProductionEnv() {
  return process.env.NODE_ENV === "production";
}

function parseIntegerEnv(value, fallback) {
  const numericValue = Number(value);
  return Number.isInteger(numericValue) && numericValue > 0 ? numericValue : fallback;
}

function ensureNonEmptyString(value) {
  return typeof value === "string" && value.trim().length > 0;
}

function normalizeAdminRole(role = "") {
  return String(role || "admin").trim() || "admin";
}

function getAdminPanelAccounts() {
  const configuredAccounts = process.env.ADMIN_PANEL_ACCOUNTS_JSON;

  if (configuredAccounts) {
    const parsed = JSON.parse(configuredAccounts);

    if (!Array.isArray(parsed) || parsed.length === 0) {
      throw new Error("ADMIN_PANEL_ACCOUNTS_JSON debe ser un arreglo con al menos una cuenta.");
    }

    return parsed
      .filter((item) => item && ensureNonEmptyString(item.username) && ensureNonEmptyString(item.password))
      .map((item) => ({
        username: String(item.username).trim(),
        password: String(item.password),
        role: normalizeAdminRole(item.role),
      }));
  }

  if (
    ensureNonEmptyString(process.env.ADMIN_PANEL_USER) &&
    ensureNonEmptyString(process.env.ADMIN_PANEL_PASSWORD)
  ) {
    return [
      {
        username: String(process.env.ADMIN_PANEL_USER).trim(),
        password: String(process.env.ADMIN_PANEL_PASSWORD),
        role: normalizeAdminRole(process.env.ADMIN_PANEL_ROLE),
      },
    ];
  }

  return [];
}

function getJwtConfig() {
  return {
    secret: String(process.env.JWT_SECRET || ""),
    issuer: String(process.env.JWT_ISSUER || ""),
    audience: String(process.env.JWT_AUDIENCE || ""),
  };
}

function getCookieSecret() {
  return String(process.env.APP_COOKIE_SECRET || "");
}

function getSecurityConfig() {
  return {
    globalRateLimitMax: parseIntegerEnv(process.env.GLOBAL_RATE_LIMIT_MAX, 400),
    globalRateLimitWindowMs: parseIntegerEnv(process.env.GLOBAL_RATE_LIMIT_WINDOW_MS, 15 * 60 * 1000),
    whatsappSendRateLimitMax: parseIntegerEnv(process.env.WHATSAPP_SEND_RATE_LIMIT_MAX, 30),
    whatsappSendRateLimitWindowMs: parseIntegerEnv(
      process.env.WHATSAPP_SEND_RATE_LIMIT_WINDOW_MS,
      15 * 60 * 1000,
    ),
    adminWriteRateLimitMax: parseIntegerEnv(process.env.ADMIN_WRITE_RATE_LIMIT_MAX, 80),
    adminWriteRateLimitWindowMs: parseIntegerEnv(
      process.env.ADMIN_WRITE_RATE_LIMIT_WINDOW_MS,
      15 * 60 * 1000,
    ),
    adminFailedLoginThreshold: parseIntegerEnv(process.env.ADMIN_FAILED_LOGIN_THRESHOLD, 5),
    adminBlockWindowMs: parseIntegerEnv(process.env.ADMIN_BLOCK_WINDOW_MS, 15 * 60 * 1000),
    csrfTtlSeconds: parseIntegerEnv(process.env.ADMIN_CSRF_TTL_SECONDS, 2 * 60 * 60),
    inboundQueueMaxSize: parseIntegerEnv(process.env.INBOUND_QUEUE_MAX_SIZE, 500),
    inboundQueueConcurrency: parseIntegerEnv(process.env.INBOUND_QUEUE_CONCURRENCY, 4),
    inboundQueueRetryLimit: parseIntegerEnv(process.env.INBOUND_QUEUE_RETRY_LIMIT, 3),
    inboundQueueRetryDelayMs: parseIntegerEnv(process.env.INBOUND_QUEUE_RETRY_DELAY_MS, 750),
    observabilityHeartbeatMs: parseIntegerEnv(
      process.env.OBSERVABILITY_HEARTBEAT_MS,
      60 * 1000,
    ),
    auditRetentionDays: parseIntegerEnv(process.env.AUDIT_RETENTION_DAYS, 90),
    failedMessageRetentionDays: parseIntegerEnv(
      process.env.FAILED_MESSAGE_RETENTION_DAYS,
      30,
    ),
    queueInboxRetentionDays: parseIntegerEnv(
      process.env.QUEUE_INBOX_RETENTION_DAYS,
      7,
    ),
    retentionPurgeIntervalMs: parseIntegerEnv(
      process.env.RETENTION_PURGE_INTERVAL_MS,
      6 * 60 * 60 * 1000,
    ),
  };
}

function validateProductionEnvOrThrow() {
  if (!isProductionEnv()) {
    return;
  }

  const missingVars = [
    "DB_HOST",
    "DB_PORT",
    "DB_USER",
    "DB_PASSWORD",
    "DB_NAME",
    "JWT_SECRET",
    "JWT_ISSUER",
    "JWT_AUDIENCE",
    "APP_COOKIE_SECRET",
  ].filter((envKey) => !ensureNonEmptyString(process.env[envKey]));

  if (missingVars.length > 0) {
    throw new Error(
      `Faltan variables de entorno obligatorias para producción: ${missingVars.join(", ")}`,
    );
  }

  const jwtConfig = getJwtConfig();
  const cookieSecret = getCookieSecret();

  if (jwtConfig.secret.length < 32) {
    throw new Error("JWT_SECRET debe tener al menos 32 caracteres en producción.");
  }

  if (cookieSecret.length < 32) {
    throw new Error("APP_COOKIE_SECRET debe tener al menos 32 caracteres en producción.");
  }

  const adminAccounts = getAdminPanelAccounts();

  if (!adminAccounts.length) {
    throw new Error(
      "Debes configurar ADMIN_PANEL_ACCOUNTS_JSON o ADMIN_PANEL_USER y ADMIN_PANEL_PASSWORD en producción.",
    );
  }

  for (const account of adminAccounts) {
    if (account.password.length < 12) {
      throw new Error(
        `La contraseña del usuario administrativo ${account.username} debe tener al menos 12 caracteres.`,
      );
    }

    if (["admin", "admin123", "password", "123456"].includes(account.password.toLowerCase())) {
      throw new Error(
        `La contraseña del usuario administrativo ${account.username} es insegura para producción.`,
      );
    }
  }
}

module.exports = {
  getAdminPanelAccounts,
  getCookieSecret,
  getJwtConfig,
  getSecurityConfig,
  isProductionEnv,
  validateProductionEnvOrThrow,
};
