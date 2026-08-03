const jwt = require("jsonwebtoken");
const { getJwtConfig } = require("./env.service");

function extractBearerToken(headerValue = "") {
  if (!headerValue.startsWith("Bearer ")) {
    return "";
  }

  return headerValue.slice("Bearer ".length).trim();
}

function verifyAccessToken(token) {
  const jwtConfig = getJwtConfig();

  return jwt.verify(token, jwtConfig.secret, {
    algorithms: ["HS256"],
    issuer: jwtConfig.issuer || undefined,
    audience: jwtConfig.audience || undefined,
  });
}

function normalizePermissions(payload = {}) {
  const directPermissions = Array.isArray(payload.permissions)
    ? payload.permissions
    : [];
  const directScopes = Array.isArray(payload.scopes) ? payload.scopes : [];
  const scopeString =
    typeof payload.scope === "string" ? payload.scope.split(/\s+/).filter(Boolean) : [];

  return new Set([...directPermissions, ...directScopes, ...scopeString]);
}

function hasPermission(payload, requiredPermission) {
  if (!payload || !requiredPermission) {
    return false;
  }

  const permissions = normalizePermissions(payload);

  return (
    permissions.has(requiredPermission) ||
    permissions.has("*") ||
    payload.role === "admin"
  );
}

module.exports = {
  extractBearerToken,
  hasPermission,
  verifyAccessToken,
};
