const products = require("../data/products");

const buscarProductos = async (query) => {
  query = query.toLowerCase();

  return products.filter(
    (p) =>
      p.nombre.toLowerCase().includes(query) ||
      p.marca.toLowerCase().includes(query) ||
      p.categoria.toLowerCase().includes(query),
  );
};

const buscarPorCodigo = async (codigo) => {
  return products.find((p) => p.codigo === codigo);
};

module.exports = {
  buscarProductos,
  buscarPorCodigo,
};
