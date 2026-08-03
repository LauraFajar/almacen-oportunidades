const crypto = require("crypto");
const { canAccessModule } = require("../config/admin-panel.config");
const { extractClientIp, recordSecurityEvent } = require("../services/audit.service");
const { generateCsrfToken, validateCsrfToken } = require("../services/csrf.service");
const { getAdminPanelAccounts, getSecurityConfig, isProductionEnv } = require("../services/env.service");

const failedLoginAttempts = new Map();

function decodeBasicAuthHeader(headerValue = "") {
  if (!headerValue.startsWith("Basic ")) {
    return null;
  }

  try {
    const encoded = headerValue.slice("Basic ".length);
    const decoded = Buffer.from(encoded, "base64").toString("utf8");
    const separatorIndex = decoded.indexOf(":");

    if (separatorIndex === -1) {
      return null;
    }

    return {
      username: decoded.slice(0, separatorIndex),
      password: decoded.slice(separatorIndex + 1),
    };
  } catch {
    return null;
  }
}

function safeCompare(left, right) {
  const leftBuffer = Buffer.from(String(left || ""));
  const rightBuffer = Buffer.from(String(right || ""));

  if (leftBuffer.length !== rightBuffer.length) {
    return false;
  }

  return crypto.timingSafeEqual(leftBuffer, rightBuffer);
}

function getAttemptRecord(ipAddress) {
  const record = failedLoginAttempts.get(ipAddress) || {
    count: 0,
    blockedUntil: 0,
  };

  if (record.blockedUntil && record.blockedUntil <= Date.now()) {
    failedLoginAttempts.delete(ipAddress);
    return {
      count: 0,
      blockedUntil: 0,
    };
  }

  return record;
}

function registerFailedAttempt(ipAddress) {
  const securityConfig = getSecurityConfig();
  const record = getAttemptRecord(ipAddress);
  const nextCount = record.count + 1;
  const shouldBlock = nextCount >= securityConfig.adminFailedLoginThreshold;
  const nextRecord = {
    count: nextCount,
    blockedUntil: shouldBlock ? Date.now() + securityConfig.adminBlockWindowMs : 0,
  };

  failedLoginAttempts.set(ipAddress, nextRecord);
  return nextRecord;
}

function clearFailedAttempts(ipAddress) {
  failedLoginAttempts.delete(ipAddress);
}

function findMatchingAccount(credentials, accounts) {
  if (!credentials) {
    return null;
  }

  return (
    accounts.find(
      (account) =>
        safeCompare(account.username, credentials.username) &&
        safeCompare(account.password, credentials.password),
    ) || null
  );
}

function setCsrfCookie(res, token) {
  res.cookie("admin_csrf", token, {
    httpOnly: false,
    sameSite: "strict",
    secure: isProductionEnv(),
    path: "/admin",
  });
}

async function requireAdminAccess(req, res, next) {
  const ipAddress = extractClientIp(req);
  const userAgent = req.headers["user-agent"] || "";
  const attemptRecord = getAttemptRecord(ipAddress);

  if (attemptRecord.blockedUntil && attemptRecord.blockedUntil > Date.now()) {
    await recordSecurityEvent({
      channel: "admin",
      action: "login",
      outcome: "blocked_ip",
      actorType: "admin-user",
      ipAddress,
      userAgent,
      requestPath: req.originalUrl,
      metadata: {
        blockedUntil: attemptRecord.blockedUntil,
      },
    });

    return res.status(429).send("Acceso bloqueado temporalmente por múltiples intentos fallidos.");
  }

  let accounts = [];

  try {
    accounts = getAdminPanelAccounts();
  } catch (error) {
    await recordSecurityEvent({
      channel: "admin",
      action: "login",
      outcome: "configuration_error",
      actorType: "admin-user",
      ipAddress,
      userAgent,
      requestPath: req.originalUrl,
      metadata: {
        errorMessage: error.message,
      },
    });

    return res.status(503).send("El panel administrativo no está configurado correctamente.");
  }

  if (!accounts.length) {
    await recordSecurityEvent({
      channel: "admin",
      action: "login",
      outcome: "missing_accounts",
      actorType: "admin-user",
      ipAddress,
      userAgent,
      requestPath: req.originalUrl,
    });

    return res.status(503).send("No hay cuentas administrativas configuradas.");
  }

  const credentials = decodeBasicAuthHeader(req.headers.authorization || "");
  const matchedAccount = findMatchingAccount(credentials, accounts);

  if (matchedAccount) {
    clearFailedAttempts(ipAddress);

    req.adminUser = {
      username: matchedAccount.username,
      role: matchedAccount.role,
    };

    const csrfToken = generateCsrfToken(req.adminUser.username);
    req.adminCsrfToken = csrfToken;
    setCsrfCookie(res, csrfToken);

    await recordSecurityEvent({
      channel: "admin",
      action: "login",
      outcome: "success",
      actorType: "admin-user",
      actorId: matchedAccount.username,
      ipAddress,
      userAgent,
      requestPath: req.originalUrl,
      metadata: {
        role: matchedAccount.role,
      },
    });

    next();
    return;
  }

  const nextRecord = credentials ? registerFailedAttempt(ipAddress) : attemptRecord;

  await recordSecurityEvent({
    channel: "admin",
    action: "login",
    outcome: credentials ? "invalid_credentials" : "missing_credentials",
    actorType: "admin-user",
    actorId: credentials?.username || null,
    ipAddress,
    userAgent,
    requestPath: req.originalUrl,
    metadata: {
      failedAttempts: nextRecord.count,
      blockedUntil: nextRecord.blockedUntil || null,
    },
  });

  res.set("WWW-Authenticate", 'Basic realm="Admin Panel"');
  res.status(401).send("Acceso restringido al panel administrativo.");
}

function requireModuleAccess(moduleKey) {
  return function moduleAccessMiddleware(req, res, next) {
    const userRole = req.adminUser?.role || "admin";

    if (canAccessModule(userRole, moduleKey)) {
      next();
      return;
    }

    res.status(403).send("No tienes permisos para acceder a este modulo.");
  };
}

async function requireAdminCsrfProtection(req, res, next) {
  const ipAddress = extractClientIp(req);
  const userAgent = req.headers["user-agent"] || "";
  const bodyToken = String(req.body?.csrfToken || req.headers["x-csrf-token"] || "");
  const cookieToken = String(req.cookies?.admin_csrf || "");
  const username = req.adminUser?.username || "admin";

  if (
    !bodyToken ||
    !cookieToken ||
    bodyToken !== cookieToken ||
    !validateCsrfToken(bodyToken, username)
  ) {
    await recordSecurityEvent({
      channel: "admin",
      action: "csrf_validation",
      outcome: "failed",
      actorType: "admin-user",
      actorId: username,
      ipAddress,
      userAgent,
      requestPath: req.originalUrl,
      metadata: {
        method: req.method,
      },
    });

    return res.status(403).send("No pudimos validar el token CSRF del panel.");
  }

  next();
}

module.exports = {
  requireAdminAccess,
  requireAdminCsrfProtection,
  requireModuleAccess,
};
