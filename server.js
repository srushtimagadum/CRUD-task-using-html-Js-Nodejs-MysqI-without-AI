const crypto = require("node:crypto");
const { promisify } = require("node:util");
const path = require("node:path");
const express = require("express");
const cors = require("cors");
const mysql = require("mysql2/promise");

const app = express();
const scrypt = promisify(crypto.scrypt);
const port = Number.parseInt(process.env.PORT || "3000", 10);
const databaseName = process.env.DB_NAME || "crudtasks";
const databaseConfig = {
  host: process.env.DB_HOST || "localhost",
  port: Number.parseInt(process.env.DB_PORT || "3306", 10),
  user: process.env.DB_USER || "root",
  password: process.env.DB_PASSWORD || "",
};
const allowedOrigins = (process.env.CORS_ORIGIN || `http://localhost:${port},http://127.0.0.1:${port}`)
  .split(",")
  .map((origin) => origin.trim())
  .filter(Boolean);

if (!/^[A-Za-z0-9_]+$/.test(databaseName)) {
  throw new Error("DB_NAME may contain only letters, numbers, and underscores.");
}

app.use(
  cors({
    origin(origin, callback) {
      callback(null, !origin || allowedOrigins.includes(origin));
    },
  }),
);
app.use(express.json({ limit: "10kb" }));
app.get(["/", "/index.html"], (req, res) => {
  res.sendFile(path.join(__dirname, "index.html"));
});
app.get("/script.js", (req, res) => {
  res.sendFile(path.join(__dirname, "script.js"));
});

function sendSuccess(res, statusCode, message, data) {
  const response = { success: true, status: "success", statusCode, message };
  if (data !== undefined) {
    response.data = data;
  }
  return res.status(statusCode).json(response);
}

function sendError(res, statusCode, message) {
  return res.status(statusCode).json({
    success: false,
    status: "error",
    statusCode,
    message,
  });
}

function validateUser(body, requirePassword) {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return { error: "A JSON object containing user details is required." };
  }

  if (
    typeof body.firstName !== "string" ||
    typeof body.lastName !== "string" ||
    typeof body.emailId !== "string"
  ) {
    return { error: "First name, last name, and email address are required." };
  }

  const user = {
    firstName: body.firstName.trim(),
    lastName: body.lastName.trim(),
    emailId: body.emailId.trim().toLowerCase(),
  };
  if (!user.firstName || user.firstName.length > 100) {
    return { error: "First name must contain 1 to 100 characters." };
  }
  if (!user.lastName || user.lastName.length > 100) {
    return { error: "Last name must contain 1 to 100 characters." };
  }
  if (
    user.emailId.length > 254 ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(user.emailId)
  ) {
    return { error: "Enter a valid email address (up to 254 characters)." };
  }

  if (requirePassword && typeof body.password !== "string") {
    return { error: "Password is required." };
  }
  if (body.password !== undefined && typeof body.password !== "string") {
    return { error: "Password must be text." };
  }
  if (
    typeof body.password === "string" &&
    body.password.length > 0 &&
    (body.password.length < 8 || body.password.length > 128)
  ) {
    return { error: "Password must contain 8 to 128 characters." };
  }
  if (typeof body.password === "string" && body.password.length > 0) {
    user.password = body.password;
  }

  return { value: user };
}

async function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString("hex");
  const derivedKey = await scrypt(password, salt, 64);
  return `${salt}:${Buffer.from(derivedKey).toString("hex")}`;
}

function parseUserId(value) {
  if (!/^[1-9]\d*$/.test(value)) {
    return null;
  }
  const id = Number(value);
  return Number.isSafeInteger(id) ? id : null;
}

function sendDatabaseError(res, error, operation) {
  if (error.code === "ER_DUP_ENTRY") {
    return sendError(res, 409, "An account with this email already exists.");
  }
  console.error(`${operation} database error:`, error.message);
  return sendError(res, 500, `Unable to ${operation.toLowerCase()}.`);
}

async function createUsersTable(tableName) {
  await pool.query(`
    CREATE TABLE ${tableName} (
      id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
      first_name VARCHAR(100) NOT NULL,
      last_name VARCHAR(100) NOT NULL,
      email VARCHAR(254) NOT NULL UNIQUE,
      password_hash VARCHAR(255) NOT NULL,
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);
}

async function migrateLegacyUsers() {
  const [legacyRows] = await pool.query(
    "SELECT id, firstName, lastName, emailId, password FROM users ORDER BY id",
  );
  const emails = new Set();
  const users = [];

  for (const row of legacyRows) {
    if (!Number.isSafeInteger(row.id) || row.id < 1 || typeof row.password !== "string") {
      throw new Error("The legacy users table contains an invalid ID or password.");
    }

    const validation = validateUser(
      {
        firstName: row.firstName,
        lastName: row.lastName,
        emailId: row.emailId,
      },
      false,
    );
    if (validation.error) {
      throw new Error(`Cannot migrate a legacy user: ${validation.error}`);
    }

    const user = validation.value;
    if (emails.has(user.emailId)) {
      throw new Error("The legacy users table contains duplicate email addresses.");
    }
    emails.add(user.emailId);
    users.push({ id: row.id, ...user, password: row.password });
  }

  await pool.query("DROP TABLE IF EXISTS users_crud_migration");
  await createUsersTable("users_crud_migration");

  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    for (const user of users) {
      await connection.execute(
        "INSERT INTO users_crud_migration (id, first_name, last_name, email, password_hash) VALUES (?, ?, ?, ?, ?)",
        [
          user.id,
          user.firstName,
          user.lastName,
          user.emailId,
          await hashPassword(user.password),
        ],
      );
    }
    await connection.commit();
  } catch (error) {
    await connection.rollback();
    await pool.query("DROP TABLE IF EXISTS users_crud_migration");
    throw error;
  } finally {
    connection.release();
  }

  await pool.query(
    "RENAME TABLE users TO users_legacy_migration, users_crud_migration TO users",
  );
  await pool.query("DROP TABLE users_legacy_migration");
  console.log(`Migrated ${users.length} legacy user record(s) and hashed their passwords.`);
}

async function ensureUsersTable() {
  const [tableRows] = await pool.query("SHOW TABLES");
  const tables = new Set(tableRows.map((row) => Object.values(row)[0]));

  if (!tables.has("users")) {
    if (tables.has("users_crud_migration") || tables.has("users_legacy_migration")) {
      throw new Error("An interrupted user-table migration needs manual recovery.");
    }
    await createUsersTable("users");
    return;
  }

  const [columns] = await pool.query("SHOW COLUMNS FROM users");
  const columnNames = new Set(columns.map((column) => column.Field.toLowerCase()));
  const currentColumns = [
    "id",
    "first_name",
    "last_name",
    "email",
    "password_hash",
    "created_at",
    "updated_at",
  ];
  if (currentColumns.every((column) => columnNames.has(column))) {
    if (tables.has("users_legacy_migration")) {
      await pool.query("DROP TABLE users_legacy_migration");
    }
    if (tables.has("users_crud_migration")) {
      await pool.query("DROP TABLE users_crud_migration");
    }
    return;
  }

  const legacyColumns = ["id", "firstname", "lastname", "emailid", "password"];
  if (!legacyColumns.every((column) => columnNames.has(column))) {
    throw new Error(
      'The existing "users" table has an unsupported schema. Back it up and migrate it to the documented schema.',
    );
  }
  if (tables.has("users_legacy_migration")) {
    throw new Error("A previous users migration needs manual recovery.");
  }

  await migrateLegacyUsers();
}

let pool;

app.post("/api/users", async (req, res) => {
  const validation = validateUser(req.body, true);
  if (validation.error) {
    return sendError(res, 400, validation.error);
  }

  try {
    const user = validation.value;
    const passwordHash = await hashPassword(user.password);
    const [result] = await pool.execute(
      "INSERT INTO users (first_name, last_name, email, password_hash) VALUES (?, ?, ?, ?)",
      [user.firstName, user.lastName, user.emailId, passwordHash],
    );
    return sendSuccess(res, 201, "User created successfully.", {
      id: result.insertId,
    });
  } catch (error) {
    return sendDatabaseError(res, error, "Create user");
  }
});

app.get("/api/users", async (req, res) => {
  try {
    const [rows] = await pool.execute(
      "SELECT id, first_name AS firstName, last_name AS lastName, email AS emailId FROM users ORDER BY first_name, last_name",
    );
    return sendSuccess(res, 200, "Users retrieved successfully.", rows);
  } catch (error) {
    return sendDatabaseError(res, error, "Retrieve users");
  }
});

app.get("/api/users/:id", async (req, res) => {
  const id = parseUserId(req.params.id);
  if (id === null) {
    return sendError(res, 400, "User ID must be a positive integer.");
  }

  try {
    const [rows] = await pool.execute(
      "SELECT id, first_name AS firstName, last_name AS lastName, email AS emailId FROM users WHERE id = ?",
      [id],
    );
    if (rows.length === 0) {
      return sendError(res, 404, "User not found.");
    }
    return sendSuccess(res, 200, "User retrieved successfully.", rows[0]);
  } catch (error) {
    return sendDatabaseError(res, error, "Retrieve user");
  }
});

app.put("/api/users/:id", async (req, res) => {
  const id = parseUserId(req.params.id);
  if (id === null) {
    return sendError(res, 400, "User ID must be a positive integer.");
  }

  const validation = validateUser(req.body, false);
  if (validation.error) {
    return sendError(res, 400, validation.error);
  }

  try {
    const user = validation.value;
    let query =
      "UPDATE users SET first_name = ?, last_name = ?, email = ? WHERE id = ?";
    let values = [user.firstName, user.lastName, user.emailId, id];
    if (user.password) {
      query =
        "UPDATE users SET first_name = ?, last_name = ?, email = ?, password_hash = ? WHERE id = ?";
      values = [
        user.firstName,
        user.lastName,
        user.emailId,
        await hashPassword(user.password),
        id,
      ];
    }

    const [result] = await pool.execute(query, values);
    if (result.affectedRows === 0) {
      const [rows] = await pool.execute("SELECT id FROM users WHERE id = ?", [id]);
      if (rows.length === 0) {
        return sendError(res, 404, "User not found.");
      }
    }
    return sendSuccess(res, 200, "User updated successfully.");
  } catch (error) {
    return sendDatabaseError(res, error, "Update user");
  }
});

app.delete("/api/users/:id", async (req, res) => {
  const id = parseUserId(req.params.id);
  if (id === null) {
    return sendError(res, 400, "User ID must be a positive integer.");
  }

  try {
    const [result] = await pool.execute("DELETE FROM users WHERE id = ?", [id]);
    if (result.affectedRows === 0) {
      return sendError(res, 404, "User not found.");
    }
    return sendSuccess(res, 200, "User deleted successfully.");
  } catch (error) {
    return sendDatabaseError(res, error, "Delete user");
  }
});

app.use((req, res) => sendError(res, 404, "The requested endpoint was not found."));

app.use((error, req, res, next) => {
  if (res.headersSent) {
    return next(error);
  }
  if (error.type === "entity.parse.failed") {
    return sendError(res, 400, "The request body must contain valid JSON.");
  }
  if (error.type === "entity.too.large") {
    return sendError(res, 413, "The request body is too large.");
  }
  console.error("Unexpected server error:", error.message);
  return sendError(res, 500, "An unexpected server error occurred.");
});

async function startServer() {
  let connection;
  try {
    connection = await mysql.createConnection(databaseConfig);
    await connection.query(
      `CREATE DATABASE IF NOT EXISTS \`${databaseName}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`,
    );
  } finally {
    if (connection) {
      await connection.end();
    }
  }

  pool = mysql.createPool({
    ...databaseConfig,
    database: databaseName,
    waitForConnections: true,
    connectionLimit: 10,
  });
  await ensureUsersTable();

  app.listen(port, () => {
    console.log(`People Desk is ready at http://localhost:${port}`);
    console.log(`Connected to MySQL database "${databaseName}".`);
  });
}

startServer().catch((error) => {
  console.error("Unable to start the application:", error.message);
  process.exitCode = 1;
});
