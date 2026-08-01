const { query } = require("../database.service");
const { CATEGORY_OPTIONS } = require("../product.service");

const DEFAULT_CATEGORIES = [
  "Nevecones",
  ...CATEGORY_OPTIONS.map((option) => option.label),
];

const DEFAULT_STATES = ["Disponible", "Agotado", "Inactivo"];

function toNullableString(value) {
  const normalized = String(value ?? "").trim();
  return normalized ? normalized : null;
}

function normalizePrice(value) {
  const raw = String(value ?? "").trim().replace(/\s+/g, "").replace(",", ".");

  if (!raw) {
    return null;
  }

  const numericValue = Number(raw);

  if (!Number.isFinite(numericValue)) {
    return null;
  }

  return Number(numericValue.toFixed(2));
}

function mapArticulo(row) {
  return {
    id: row.id_articulo,
    referencia: row.referencia || "",
    nombre: row.nombre || "",
    descripcion: row.descripcion || "",
    imagen1Url: row.imagen_1_url || "",
    imagen2Url: row.imagen_2_url || "",
    marca: row.marca || "",
    categoria: row.categoria || "",
    estado: row.estado || "Disponible",
    precio: row.precio === null || row.precio === undefined ? "" : String(row.precio),
  };
}

async function listArticulos(search = "") {
  const normalizedSearch = String(search ?? "").trim();
  const hasSearch = normalizedSearch.length > 0;
  const params = hasSearch
    ? Array(4).fill(`%${normalizedSearch}%`)
    : [];

  const rows = await query(
    `
      SELECT
        id_articulo,
        referencia,
        nombre,
        descripcion,
        imagen_1_url,
        imagen_2_url,
        marca,
        categoria,
        estado,
        precio
      FROM articulos
      ${hasSearch
        ? `
      WHERE
        referencia LIKE ?
        OR nombre LIKE ?
        OR categoria LIKE ?
        OR marca LIKE ?
      `
        : ""}
      ORDER BY nombre ASC
    `,
    params,
  );

  return rows.map(mapArticulo);
}

async function getArticuloById(idArticulo) {
  const rows = await query(
    `
      SELECT
        id_articulo,
        referencia,
        nombre,
        descripcion,
        imagen_1_url,
        imagen_2_url,
        marca,
        categoria,
        estado,
        precio
      FROM articulos
      WHERE id_articulo = ?
      LIMIT 1
    `,
    [idArticulo],
  );

  return rows.length ? mapArticulo(rows[0]) : null;
}

async function getArticuloModuleOverview() {
  const [articleCountRows, categoryRows] = await Promise.all([
    query("SELECT COUNT(*) AS total FROM articulos"),
    query(
      `
        SELECT categoria, COUNT(*) AS total
        FROM articulos
        GROUP BY categoria
        ORDER BY total DESC, categoria ASC
      `,
    ),
  ]);

  const articleCount = Number(articleCountRows[0]?.total || 0);
  const categoryOptions = Array.from(
    new Set([
      ...DEFAULT_CATEGORIES,
      ...categoryRows
        .map((row) => row.categoria)
        .filter((value) => String(value || "").trim()),
    ]),
  );

  return {
    articleCount,
    categoryCount: categoryRows.length,
    categories: categoryOptions,
    states: DEFAULT_STATES,
    topCategories: categoryRows.slice(0, 4).map((row) => ({
      categoria: row.categoria || "Sin categoria",
      total: Number(row.total || 0),
    })),
  };
}

function validateArticuloPayload(payload) {
  const errors = {};
  const normalizedPayload = {
    referencia: String(payload.referencia ?? "").trim().toUpperCase(),
    nombre: String(payload.nombre ?? "").trim(),
    descripcion: String(payload.descripcion ?? "").trim(),
    imagen1Url: String(payload.imagen1Url ?? "").trim(),
    imagen2Url: String(payload.imagen2Url ?? "").trim(),
    marca: String(payload.marca ?? "").trim(),
    categoria: String(payload.categoria ?? "").trim(),
    estado: String(payload.estado ?? "").trim() || "Disponible",
    precio: String(payload.precio ?? "").trim(),
  };

  if (!normalizedPayload.referencia) {
    errors.referencia = "La referencia es obligatoria.";
  }

  if (!normalizedPayload.nombre) {
    errors.nombre = "El nombre del articulo es obligatorio.";
  }

  if (!normalizedPayload.categoria) {
    errors.categoria = "La categoria es obligatoria.";
  }

  const normalizedPrice = normalizePrice(normalizedPayload.precio);

  if (normalizedPrice === null || normalizedPrice < 0) {
    errors.precio = "Ingresa un precio valido mayor o igual a 0.";
  }

  for (const [key, label] of [
    ["imagen1Url", "La URL de la imagen 1"],
    ["imagen2Url", "La URL de la imagen 2"],
  ]) {
    const value = normalizedPayload[key];

    if (value && !/^https?:\/\//i.test(value)) {
      errors[key] = `${label} debe iniciar con http:// o https://`;
    }
  }

  return {
    isValid: Object.keys(errors).length === 0,
    errors,
    values: normalizedPayload,
    normalizedPrice,
  };
}

async function referenciaExists(referencia, excludeId = null) {
  const params = excludeId ? [referencia, excludeId] : [referencia];
  const rows = await query(
    `
      SELECT COUNT(*) AS total
      FROM articulos
      WHERE UPPER(referencia) = UPPER(?)
      ${excludeId ? "AND id_articulo <> ?" : ""}
    `,
    params,
  );

  return Number(rows[0]?.total || 0) > 0;
}

async function createArticulo(payload) {
  const validation = validateArticuloPayload(payload);

  if (!validation.isValid) {
    const error = new Error("Datos invalidos para crear el articulo.");
    error.type = "validation";
    error.details = validation;
    throw error;
  }

  if (await referenciaExists(validation.values.referencia)) {
    const error = new Error("La referencia ya existe.");
    error.type = "validation";
    error.details = {
      ...validation,
      errors: {
        ...validation.errors,
        referencia: "Ya existe un articulo con esa referencia.",
      },
    };
    throw error;
  }

  const result = await query(
    `
      INSERT INTO articulos (
        referencia,
        nombre,
        descripcion,
        imagen_1_url,
        imagen_2_url,
        marca,
        categoria,
        estado,
        precio
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `,
    [
      validation.values.referencia,
      validation.values.nombre,
      toNullableString(validation.values.descripcion),
      toNullableString(validation.values.imagen1Url),
      toNullableString(validation.values.imagen2Url),
      toNullableString(validation.values.marca),
      validation.values.categoria,
      validation.values.estado,
      validation.normalizedPrice,
    ],
  );

  return getArticuloById(result.insertId);
}

async function updateArticulo(idArticulo, payload) {
  const validation = validateArticuloPayload(payload);

  if (!validation.isValid) {
    const error = new Error("Datos invalidos para actualizar el articulo.");
    error.type = "validation";
    error.details = validation;
    throw error;
  }

  if (await referenciaExists(validation.values.referencia, idArticulo)) {
    const error = new Error("La referencia ya existe.");
    error.type = "validation";
    error.details = {
      ...validation,
      errors: {
        ...validation.errors,
        referencia: "Ya existe otro articulo con esa referencia.",
      },
    };
    throw error;
  }

  await query(
    `
      UPDATE articulos
      SET
        referencia = ?,
        nombre = ?,
        descripcion = ?,
        imagen_1_url = ?,
        imagen_2_url = ?,
        marca = ?,
        categoria = ?,
        estado = ?,
        precio = ?
      WHERE id_articulo = ?
    `,
    [
      validation.values.referencia,
      validation.values.nombre,
      toNullableString(validation.values.descripcion),
      toNullableString(validation.values.imagen1Url),
      toNullableString(validation.values.imagen2Url),
      toNullableString(validation.values.marca),
      validation.values.categoria,
      validation.values.estado,
      validation.normalizedPrice,
      idArticulo,
    ],
  );

  return getArticuloById(idArticulo);
}

async function deleteArticulo(idArticulo) {
  const articulo = await getArticuloById(idArticulo);

  if (!articulo) {
    return false;
  }

  await query("DELETE FROM articulos WHERE id_articulo = ?", [idArticulo]);
  return true;
}

module.exports = {
  createArticulo,
  deleteArticulo,
  getArticuloById,
  getArticuloModuleOverview,
  listArticulos,
  mapArticulo,
  updateArticulo,
  validateArticuloPayload,
};
