const registrarVenta = async (telefono, nombre, direccion, producto) => {
  console.log("🛒 NUEVA VENTA");

  console.log({
    telefono,
    nombre,
    direccion,
    producto,
  });
};

module.exports = {
  registrarVenta,
};
