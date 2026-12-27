const express = require("express");
const mysql = require("mysql2");
const cors = require("cors");

const app = express();
app.use(cors());
app.use(express.json());

const db = mysql.createConnection({
  host: "localhost",
  user: "root",
  password: "",
  database: "crudtasks",
});

function sendSuccess(res, statusCode, message, data) {
  const response = {
    success: true,
    status: "success",
    statusCode,
    message,
  };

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

db.connect((error) => {
  if (error) {
    console.error("MySQL connection error:", error.message);
    return;
  }

  console.log("MySQL connection successful.");
});

app.post("/register", (req, res) => {
  const { firstName, lastName, emailId, password } = req.body || {};
  const fields = [firstName, lastName, emailId, password];

  if (
    fields.some(
      (field) => typeof field !== "string" || field.trim().length === 0,
    )
  ) {
    return sendError(
      res,
      400,
      "First name, last name, email, and password are required.",
    );
  }

  const insertSql =
    "INSERT INTO users (firstName, lastName, emailId, password) VALUES (?, ?, ?, ?)";

  db.query(
    insertSql,
    [firstName.trim(), lastName.trim(), emailId.trim(), password],
    (error) => {
      if (error) {
        if (error.code === "ER_DUP_ENTRY") {
          return sendError(
            res,
            409,
            "An account with this email already exists.",
          );
        }

        console.error("Registration database error:", error.message);
        return sendError(
          res,
          500,
          "Unable to register the user due to a database error.",
        );
      }

      return sendSuccess(res, 201, "User registered successfully.");
    },
  );
});

app.get("/users", (req, res) => {
  const selectSql =
    "SELECT firstName, lastName, emailId FROM users ORDER BY firstName, lastName";

  db.query(selectSql, (error, rows) => {
    if (error) {
      console.error("User retrieval database error:", error.message);
      return sendError(res, 500, "Unable to retrieve users.");
    }

    return sendSuccess(res, 200, "Users retrieved successfully.", rows);
  });
});

app.use((req, res) => {
  return sendError(res, 404, "The requested endpoint was not found.");
});

app.use((error, req, res, next) => {
  if (res.headersSent) {
    return next(error);
  }

  if (error.type === "entity.parse.failed") {
    return sendError(res, 400, "The request body must contain valid JSON.");
  }

  console.error("Unexpected server error:", error.message);
  return sendError(res, 500, "An unexpected server error occurred.");
});

app.listen(3000, () => {
  console.log("Registration API listening at http://localhost:3000");
});
