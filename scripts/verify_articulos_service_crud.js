const {
  createArticulo,
  deleteArticulo,
  getArticuloById,
  updateArticulo,
} = require("../services/admin/articulos-admin.service");
const { pool } = require("../services/database.service");

async function main() {
  const uniqueReference = `ADMIN-SVC-${Date.now()}`;
  let articulo = null;

  try {
    articulo = await createArticulo({
      referencia: uniqueReference,
      nombre: "Articulo servicio temporal",
      descripcion: "Creado en prueba automatizada de servicio.",
      imagen1Url: "https://example.com/service-1.jpg",
      imagen2Url: "https://example.com/service-2.jpg",
      marca: "QA",
      categoria: "Computadores",
      estado: "Disponible",
      precio: "111111",
    });

    console.log(`CREATE_OK ${articulo.id}`);

    const updated = await updateArticulo(articulo.id, {
      referencia: uniqueReference,
      nombre: "Articulo servicio actualizado",
      descripcion: "Actualizado en prueba automatizada de servicio.",
      imagen1Url: "https://example.com/service-1-updated.jpg",
      imagen2Url: "https://example.com/service-2-updated.jpg",
      marca: "QA",
      categoria: "Computadores",
      estado: "Agotado",
      precio: "222222",
    });

    console.log(`UPDATE_OK ${updated.nombre}`);

    const loaded = await getArticuloById(articulo.id);

    if (!loaded || loaded.nombre !== "Articulo servicio actualizado") {
      throw new Error("Los cambios del articulo no se reflejaron correctamente.");
    }

    const deleted = await deleteArticulo(articulo.id);

    if (!deleted) {
      throw new Error("No fue posible eliminar el articulo temporal.");
    }

    const deletedLookup = await getArticuloById(articulo.id);

    if (deletedLookup) {
      throw new Error("El articulo temporal sigue existiendo despues de eliminarlo.");
    }

    console.log("SERVICE_CRUD_OK");
  } finally {
    await pool.end();
  }
}

main().catch((error) => {
  console.error("SERVICE_CRUD_ERROR", error.message);
  process.exit(1);
});
