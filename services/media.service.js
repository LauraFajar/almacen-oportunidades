const fs = require("fs");
const path = require("path");

const cedulasDir = path.resolve("uploads", "cedulas");

function getExtensionFromMimeType(mimeType = "") {
  const normalizedMimeType = mimeType.toLowerCase();

  if (normalizedMimeType.includes("jpeg") || normalizedMimeType.includes("jpg")) {
    return "jpg";
  }

  if (normalizedMimeType.includes("png")) {
    return "png";
  }

  if (normalizedMimeType.includes("webp")) {
    return "webp";
  }

  return "bin";
}

async function guardarCedula({
  telefono,
  ladoDocumento,
  mediaBuffer,
  mimeType,
}) {
  await fs.promises.mkdir(cedulasDir, { recursive: true });

  const extension = getExtensionFromMimeType(mimeType);
  const fileName = `${telefono}-${ladoDocumento}-${Date.now()}.${extension}`;
  const absolutePath = path.join(cedulasDir, fileName);

  await fs.promises.writeFile(absolutePath, mediaBuffer);

  return {
    absolutePath,
    relativePath: path.join("uploads", "cedulas", fileName),
  };
}

module.exports = {
  guardarCedula,
};
