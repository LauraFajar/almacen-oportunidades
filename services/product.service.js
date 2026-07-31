const { query } = require("./database.service");

const CATEGORY_OPTIONS = [
  {
    key: "neveras",
    label: "Neveras",
    aliases: ["1", "neveras", "nevera", "nevecones", "nevecon"],
    categoryMatches: ["neveras", "nevera", "nevecones", "nevecon"],
  },
  {
    key: "lavadoras",
    label: "Lavadoras",
    aliases: ["2", "lavadoras", "lavadora"],
    categoryMatches: ["lavadoras", "lavadora"],
  },
  {
    key: "televisores",
    label: "Televisores",
    aliases: ["3", "televisores", "televisor", "tv", "tvs"],
    categoryMatches: ["televisores", "televisor"],
  },
  {
    key: "electromenores",
    label: "Electromenores",
    aliases: ["4", "electromenores", "electromenor", "electro menor"],
    categoryMatches: ["electromenores", "electromenor"],
  },
  {
    key: "computadores",
    label: "Computadores",
    aliases: ["5", "computadores", "computador", "portatil", "portátil", "pc"],
    categoryMatches: ["computadores", "computador"],
  },
];

function normalizeText(value = "") {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .toLowerCase();
}

function mapArticulo(articulo) {
  return {
    id: articulo.id_articulo,
    codigo: articulo.referencia,
    nombre: articulo.nombre,
    descripcion: articulo.descripcion || "",
    imagen1Url: articulo.imagen_1_url || "",
    imagen2Url: articulo.imagen_2_url || "",
    marca: articulo.marca,
    categoria: articulo.categoria,
    precio: Number(articulo.precio),
    stock: articulo.estado,
  };
}

async function obtenerTodosLosArticulos() {
  const rows = await query(`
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
    ORDER BY
      CASE
        WHEN LOWER(estado) = 'disponible' THEN 0
        ELSE 1
      END,
      nombre ASC
  `);

  return rows.map(mapArticulo);
}

function resolveCategoria(selection = "") {
  const normalizedSelection = normalizeText(selection);

  return (
    CATEGORY_OPTIONS.find((option) =>
      option.aliases.includes(normalizedSelection),
    ) || null
  );
}

async function buscarArticulosPorCategoria(selection) {
  const categoria = resolveCategoria(selection);

  if (!categoria) {
    return {
      categoria: null,
      articulos: [],
    };
  }

  const articulos = await obtenerTodosLosArticulos();

  return {
    categoria,
    articulos: articulos.filter((articulo) =>
      categoria.categoryMatches.includes(normalizeText(articulo.categoria)),
    ),
  };
}

const buscarProductos = async (searchTerm = "") => {
  const normalizedTerm = normalizeText(searchTerm);

  const articulos = await obtenerTodosLosArticulos();

  if (!normalizedTerm) {
    return articulos;
  }

  return articulos.filter((articulo) => {
    const candidates = [
      articulo.codigo,
      articulo.nombre,
      articulo.marca,
      articulo.categoria,
    ].map((candidate) => normalizeText(candidate));

    return candidates.some((candidate) => candidate.includes(normalizedTerm));
  });
};

const buscarPorCodigo = async (codigo) => {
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
      WHERE UPPER(referencia) = UPPER(?)
      LIMIT 1
    `,
    [codigo],
  );

  return rows.length ? mapArticulo(rows[0]) : null;
};

const buscarPorId = async (idArticulo) => {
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
};

module.exports = {
  CATEGORY_OPTIONS,
  buscarArticulosPorCategoria,
  buscarPorId,
  buscarProductos,
  buscarPorCodigo,
  normalizeText,
  resolveCategoria,
};
