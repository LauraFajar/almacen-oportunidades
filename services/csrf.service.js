const crypto = require("crypto");
const { getCookieSecret, getSecurityConfig } = require("./env.service");

function base64UrlEncode(value) {
  return Buffer.from(value, "utf8").toString("base64url");
}

function base64UrlDecode(value) {
  return Buffer.from(value, "base64url").toString("utf8");
}

function signPayload(payload) {
  return crypto
    .createHmac("sha256", getCookieSecret())
    .update(payload)
    .digest("base64url");
}

function generateCsrfToken(subject = "admin") {
  const payload = JSON.stringify({
    sub: subject,
    iat: Date.now(),
    nonce: crypto.randomBytes(24).toString("hex"),
  });

  const encodedPayload = base64UrlEncode(payload);
  const signature = signPayload(encodedPayload);
  return `${encodedPayload}.${signature}`;
}

function validateCsrfToken(token, subject = "admin") {
  if (!token || !token.includes(".")) {
    return false;
  }

  const [encodedPayload, signature] = token.split(".");
  const expectedSignature = signPayload(encodedPayload);

  if (signature !== expectedSignature) {
    return false;
  }

  try {
    const payload = JSON.parse(base64UrlDecode(encodedPayload));
    const ttlMs = getSecurityConfig().csrfTtlSeconds * 1000;

    if (payload.sub !== subject) {
      return false;
    }

    if (!payload.iat || Date.now() - payload.iat > ttlMs) {
      return false;
    }

    return true;
  } catch {
    return false;
  }
}

module.exports = {
  generateCsrfToken,
  validateCsrfToken,
};
