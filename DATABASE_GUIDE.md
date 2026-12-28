# People Desk Database Guide

This guide covers the MySQL database and table, schema constraints, initialization, all CRUD queries, password data handling, and the migration from the original project schema. For app installation and browser-to-API flow, see [README.md](./README.md). For general questions, see [CRUD_IMPLEMENTATION_FAQ.md](./CRUD_IMPLEMENTATION_FAQ.md).

## 1. Database connection and initialization

The database settings are read from the Node.js process environment:

| Variable | Default | Purpose |
| --- | --- | --- |
| `DB_HOST` | `localhost` | MySQL hostname/address. |
| `DB_PORT` | `3306` | MySQL TCP port. |
| `DB_USER` | `root` | MySQL account. |
| `DB_PASSWORD` | empty string | MySQL account password. |
| `DB_NAME` | `crudtasks` | Database name. Only letters, digits, and underscores are accepted. |

At startup the application connects without selecting a database first, then executes:

```sql
CREATE DATABASE IF NOT EXISTS `crudtasks`
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;
```

The real statement uses the validated configured database name instead of the example literal. The server then creates a `mysql2` connection pool scoped to that database. The pool is reused by schema setup and API requests.

The MySQL account needs permissions for the operations it performs. For a new installation, that includes database/table creation and normal `SELECT`, `INSERT`, `UPDATE`, and `DELETE`. Migrating the old schema also requires `RENAME TABLE` and `DROP`.

## 2. Current `users` schema

When there is no `users` table, `server.js` creates this schema:

```sql
CREATE TABLE users (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  first_name VARCHAR(100) NOT NULL,
  last_name VARCHAR(100) NOT NULL,
  email VARCHAR(254) NOT NULL UNIQUE,
  password_hash VARCHAR(255) NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
    ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
  COLLATE=utf8mb4_unicode_ci;
```

| Column | Type and constraints | Data purpose |
| --- | --- | --- |
| `id` | `INT UNSIGNED`, primary key, auto-increment | Stable numeric key identifying a user. |
| `first_name` | `VARCHAR(100) NOT NULL` | Required first name. |
| `last_name` | `VARCHAR(100) NOT NULL` | Required last name. |
| `email` | `VARCHAR(254) NOT NULL UNIQUE` | Normalized email address; unique constraint prevents duplicate accounts. |
| `password_hash` | `VARCHAR(255) NOT NULL` | Salt and derived scrypt hash; never the original password. |
| `created_at` | Timestamp with current-time default | When MySQL created the row. |
| `updated_at` | Timestamp with current-time default and `ON UPDATE` | When MySQL last updated the row. |

`NOT NULL` enforces required data at the database layer. The primary key uniquely identifies each row. `UNIQUE` on email is the final defense against duplicate email values, including concurrent requests. `utf8mb4` supports full Unicode text.

Useful read-only inspection statements:

```sql
USE crudtasks;
SHOW TABLES;
SHOW COLUMNS FROM users;
SHOW INDEX FROM users;
SELECT COUNT(*) AS user_count FROM users;
```

Do not use `SELECT *` to expose account credentials. Application read queries explicitly select only the ID, names, and email.

## 3. CRUD queries and how the app uses them

`mysql2/promise` is used with `pool.execute(sql, values)`. Each `?` placeholder is bound to a value separately; do not concatenate request data into SQL strings.

### Create: insert one user

Before the query, the backend validates the values and hashes the password. It executes:

```sql
INSERT INTO users (first_name, last_name, email, password_hash)
VALUES (?, ?, ?, ?);
```

The values array contains normalized first name, last name, lowercased email, and the salted password hash. MySQL assigns `id` automatically. The API returns that insert ID, not the password or hash. If the email unique constraint is violated, the backend maps MySQL's duplicate-entry error to HTTP 409.

### Read: list users

```sql
SELECT id,
       first_name AS firstName,
       last_name AS lastName,
       email AS emailId
FROM users
ORDER BY first_name, last_name;
```

The column aliases produce the frontend's camelCase JSON fields. Ordering gives a stable, readable directory. `password_hash` is intentionally absent.

### Read: retrieve one user's editable fields

```sql
SELECT id,
       first_name AS firstName,
       last_name AS lastName,
       email AS emailId
FROM users
WHERE id = ?;
```

The `?` is bound to a positive safe integer validated by `parseUserId()`. If the result has no rows, the API responds with HTTP 404. The password hash is not selected for edit, so the browser never receives it.

### Update: change name and email

When the edit form leaves the password empty, the backend keeps the current hash and executes:

```sql
UPDATE users
SET first_name = ?, last_name = ?, email = ?
WHERE id = ?;
```

If the user entered a new password, the backend first validates and hashes it, then executes:

```sql
UPDATE users
SET first_name = ?, last_name = ?, email = ?, password_hash = ?
WHERE id = ?;
```

The unique email constraint may cause a duplicate-entry error, which maps to HTTP 409. If MySQL reports zero changed rows, the backend checks whether the ID still exists; this distinguishes an unchanged record from a missing record.

### Delete: remove a user

```sql
DELETE FROM users
WHERE id = ?;
```

The browser asks the user to confirm first, but the server still validates the ID. If the affected-row count is zero, the API responds with 404; otherwise it returns a successful JSON message.

## 4. Validation and data normalization

Backend validation happens before any write query:

- The body must be a JSON object; expected values must be strings.
- First and last names are trimmed and must each be 1–100 characters.
- Email is trimmed, converted to lowercase, limited to 254 characters, and checked against a basic email-format pattern.
- On create, a password is required and must be 8–128 characters.
- On update, password may be absent or empty to preserve the existing password; a nonempty replacement must be 8–128 characters.
- IDs must be positive safe integers.

Frontend constraints provide immediate feedback, but the backend is authoritative because API calls can be made without the page. The database's `NOT NULL` and `UNIQUE` constraints provide additional protection.

## 5. Password storage and data returned by API

The application does not store raw passwords for new users. `hashPassword()`:

1. Creates a random salt with `crypto.randomBytes(16)`.
2. Derives a 64-byte value using Node.js `crypto.scrypt`.
3. Stores the salt and derived value in `password_hash`.

Read API queries omit `password_hash`; API responses contain only `id`, first name, last name, and email. Do not log request passwords or expose a hash in responses. The migration section explains how the app converts passwords from the old plaintext schema.

## 6. Startup schema detection and legacy migration

The original project table used `id`, `firstName`, `lastName`, `emailId`, and plaintext `password`. On startup, `ensureUsersTable()` checks the table and recognizes either the current schema or those legacy columns.

For the supported legacy schema, migration proceeds as follows:

1. Select the legacy rows ordered by ID.
2. Validate each ID, name, and email; reject duplicate emails after lowercasing.
3. Create `users_crud_migration` using the current schema.
4. In a transaction, insert each record while preserving its ID and hashing its password.
5. Rename the original `users` table to `users_legacy_migration`, and the replacement to `users`.
6. Drop the old plaintext table after the rename completes.

The backend does not guess how to convert unknown schemas; it stops startup with an error. Back up the database before deploying a migration. If the process is interrupted or migration fails, inspect the table names and server error before manually removing or renaming any migration tables.

## 7. Manual database operations

Use a MySQL client (such as the `mysql` command-line client or a database GUI) to inspect data. These are examples for development only:

```sql
USE crudtasks;

-- Retrieve non-sensitive fields only.
SELECT id, first_name, last_name, email
FROM users
ORDER BY first_name, last_name;

-- Count records.
SELECT COUNT(*) AS user_count FROM users;
```

Avoid manually inserting plaintext passwords. To add or update users, use the app API so validation and password hashing are applied. Do not run destructive statements such as `DROP DATABASE` on a database with data you need.

## 8. Database failure and API behavior

- Database connection/schema setup failure: startup logs an error and does not begin listening.
- Invalid input or ID: HTTP 400, no write query.
- Email uniqueness conflict: HTTP 409.
- Missing user: HTTP 404.
- Oversized JSON request: HTTP 413.
- Unexpected query failure: server logs diagnostic details; API responds with HTTP 500 and a generic message.

For the browser-to-server setup and API route list, see [README.md](./README.md#where-the-application-runs). For troubleshooting common 404/CORS errors, see [CRUD_IMPLEMENTATION_FAQ.md](./CRUD_IMPLEMENTATION_FAQ.md).
