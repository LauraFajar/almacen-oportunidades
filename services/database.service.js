const mysql = require("mysql2/promise");
const dotenv = require("dotenv");

dotenv.config();

const pool = mysql.createPool({
  host: process.env.DB_HOST || "localhost",
  port: Number(process.env.DB_PORT || 3306),
  user: process.env.DB_USER || "root",
  password: process.env.DB_PASSWORD || "",
  database: process.env.DB_NAME || "almacen_oportunidades",
  charset: "utf8mb4",
  waitForConnections: true,
  connectionLimit: Number(process.env.DB_CONNECTION_LIMIT || 10),
  queueLimit: 0,
});

async function query(sql, params = []) {
  const usesParams = Array.isArray(params) && params.length > 0;
  const [rows] = usesParams
    ? await pool.execute(sql, params)
    : await pool.query(sql);
  return rows;
}

async function testConnection() {
  const connection = await pool.getConnection();

  try {
    await connection.query("SET NAMES utf8mb4 COLLATE utf8mb4_unicode_ci");
    await connection.ping();
  } finally {
    connection.release();
  }
}

module.exports = {
  pool,
  query,
  testConnection,
};
