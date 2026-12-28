# People Desk: Full-Stack User CRUD

People Desk is a single-page user-management application built with HTML, browser JavaScript, Node.js, Express, CORS, and MySQL. The user can register, view, edit, and delete records without leaving the application page.

This README explains the project setup and how a form submission travels from the browser to the database and back. See [CRUD_IMPLEMENTATION_FAQ.md](./CRUD_IMPLEMENTATION_FAQ.md) for common full-stack questions and [DATABASE_GUIDE.md](./DATABASE_GUIDE.md) for the database schema, SQL queries, and data operations.

## Features

- Create, retrieve, update, and delete user records.
- Validate data in the browser and independently in the backend.
- Store passwords as salted `crypto.scrypt` hashes; never return passwords or hashes through the API.
- Parameterize SQL values with `mysql2`.
- Create the MySQL database/table at startup when needed and migrate the original project table schema.
- Handle API success and failure responses without page redirects.

## Requirements

- Node.js 18 or later
- MySQL 5.7 or later, running locally or reachable over the network
- A MySQL account with privileges needed to create/use the database and table. Migrating the original legacy table additionally requires table creation, insert, rename, and drop privileges.

## Implementation steps: install and run

1. **Open a terminal in the project directory.**

2. **Install dependencies from `package.json`:**

   ```powershell
   npm.cmd install
   ```

   If PowerShell blocks `npm.ps1` due to its execution policy, use `npm.cmd`.

3. **Start MySQL.** Defaults in this project are host `localhost`, MySQL port `3306`, user `root`, an empty password, and database `crudtasks`. Set environment variables before starting Node if your settings differ:

   ```powershell
   $env:DB_HOST = "localhost"
   $env:DB_PORT = "3306"
   $env:DB_USER = "root"
   $env:DB_PASSWORD = "your-mysql-password"
   $env:DB_NAME = "crudtasks"
   $env:PORT = "3000"
   ```

   `DB_NAME` accepts only letters, numbers, and underscores. `PORT` controls the HTTP port and defaults to `3000`.

4. **Start the Node.js server:**

   ```powershell
   node server.js
   ```

   Or use `npm.cmd start`. At startup, the server connects to MySQL, creates the configured database if it does not exist, creates or checks the `users` table, and then begins listening. If MySQL setup fails, the terminal shows the error and the server does not start serving a nonfunctional app.

5. **Open the application over HTTP:** browse to **http://localhost:3000/** and leave the server terminal running.

   Do not double-click `index.html` or open a `file:///...` URL. A local file has a `null` browser origin; relative API paths then resolve to `file://`, and the browser blocks them. The page shows an explanation and prevents those invalid fetches.

### Where the application runs

- **Node.js and Express:** run as a process on this computer, listening on HTTP port `3000` by default.
- **Frontend:** `GET /` or `GET /index.html`; Express serves `index.html`. The page loads `script.js` from `GET /script.js`.
- **API:** the same server handles routes such as `GET /api/users` and `POST /api/users`; the browser uses relative URLs, so UI and API share an origin.
- **MySQL:** a separate database service, usually listening on port `3306`; Node connects to it using `DB_HOST`, `DB_PORT`, `DB_USER`, and `DB_PASSWORD`.
- **Protocol:** local development uses HTTP (`http://localhost:3000`), not HTTPS. `http://localhost:3000` and `http://127.0.0.1:3000` are distinct browser origins.

By default, the CORS middleware allows the localhost origins for the configured HTTP port. To allow a separate trusted frontend origin, set `CORS_ORIGIN` to a comma-separated list containing exact origins (scheme, hostname, and port), then restart the server. CORS is not authentication. The normal same-origin application does not need a separate frontend server or a CORS exception.

## Project files and why `package.json` matters

| File | Purpose |
| --- | --- |
| `index.html` | Registration form, user directory, navigation, responsive styles, and native input constraints. |
| `script.js` | Captures/validates form data, calls the API, renders records, and reports errors. |
| `server.js` | Express setup, CORS, JSON parsing, validation, CRUD endpoints, password hashing, and MySQL startup. |
| `package.json` | Project metadata, dependencies, and reusable npm commands. |
| `package-lock.json` | Records resolved dependency versions for repeatable npm installs. |
| `CRUD_IMPLEMENTATION_FAQ.md` | Common questions about the full-stack implementation. |
| `DATABASE_GUIDE.md` | Database schema, setup, queries, migration, and data lifecycle. |

`package.json` is the Node/npm project manifest. It tells npm which third-party packages to install and which scripts the project exposes:

```json
{
  "main": "server.js",
  "scripts": {
    "start": "node server.js",
    "test": "node --check server.js && node --check script.js"
  },
  "dependencies": {
    "cors": "^2.8.6",
    "express": "^5.3.0",
    "mysql2": "^3.27.0"
  }
}
```

- `express` provides HTTP routing and middleware.
- `cors` configures browser access for explicitly allowed origins.
- `mysql2` connects Node.js to MySQL and executes parameterized SQL.
- `npm.cmd start` runs the server command; `npm.cmd test` runs JavaScript syntax checks.
- `npm.cmd install` reads the manifest and lockfile to install the dependencies.

Use npm to add or update packages so the manifest and lockfile remain synchronized. Do not put database credentials in frontend files or commit real passwords.

## How data flows from the form to MySQL

### 1. Capture input in the browser

The registration form has `firstName`, `lastName`, `emailId`, and `password` inputs. On submission, `script.js` reads the values and constructs a JavaScript object. It trims names/email, but not the password (spaces can be meaningful):

```js
const userData = {
  firstName: document.getElementById("firstName").value.trim(),
  lastName: document.getElementById("lastName").value.trim(),
  emailId: document.getElementById("emailId").value.trim(),
};

if (passwordInput.value) {
  userData.password = passwordInput.value;
}
```

The hidden `userId` input is empty for a new registration and contains the selected ID during edit. When editing, an empty password is omitted so the current password hash stays unchanged.

### 2. Validate in the frontend

The HTML inputs use constraints such as `required`, `type="email"`, `minlength`, and `maxlength`. The submit handler stops normal browser form navigation and runs built-in validation before making an API request:

```js
event.preventDefault();

if (!userForm.reportValidity()) {
  return;
}
```

This gives immediate feedback, but browser validation can be bypassed. It is not a security boundary.

### 3. Choose the API operation and send JSON

The frontend checks whether `userId` is populated. A new user uses `POST /api/users`; an existing user uses `PUT /api/users/:id`. It serializes the object as JSON and sets the content type:

```js
const isEditing = Boolean(userId);
const url = isEditing ? `/api/users/${encodeURIComponent(userId)}` : "/api/users";

await requestJson(url, {
  method: isEditing ? "PUT" : "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(userData),
});
```

`requestJson()` wraps `fetch()`: it catches network failures, parses JSON, checks both the HTTP status (`response.ok`) and the response's `success` value, and throws a useful error when anything fails.

### 4. Parse and validate in the backend

Express uses `express.json({ limit: "10kb" })` to parse JSON bodies into `req.body`. Each write route validates the body before SQL:

```js
const validation = validateUser(req.body, true);
if (validation.error) {
  return sendError(res, 400, validation.error);
}
```

The backend checks required value types, trims and limits names to 100 characters, lowercases and checks email (up to 254 characters), and enforces 8–128 characters for a supplied password. Update permits a missing/blank password to leave the existing hash alone. `parseUserId()` accepts only a positive safe integer. Invalid input returns JSON with HTTP 400 and never reaches the database query.

### 5. Persist data and return an API response

For create, the server generates a random salt and hashes the submitted password with `crypto.scrypt`. It then executes a parameterized SQL statement through the MySQL pool. The SQL uses `?` markers for values rather than string concatenation.

Every response uses a JSON envelope with `success`, `status`, `statusCode`, and `message`. Successful reads add a `data` property; create returns the new ID. Read queries intentionally omit `password_hash`.

### 6. Handle the response and update the UI

The browser displays the API message using a status area. A successful create resets the form. After an edit or delete, the user list is fetched again. Errors (HTTP error, network failure, malformed JSON) are surfaced rather than shown as successes. User-provided names and emails are inserted with `textContent`, not `innerHTML`.

## Conditions, loops, and asynchronous handling

### Frontend

- `if (!userForm.reportValidity()) return;` prevents invalid browser input from being sent.
- `if (passwordInput.value)` includes a password only when supplied; during edit this makes password replacement optional.
- `userId ? ... : ...` chooses update versus create.
- `if (isUsersView && reload)` fetches the list when the list view is opened.
- The click handler checks `button.dataset.action`; only Edit/Delete controls trigger those operations.
- Delete is sent only after `window.confirm()` returns `true`.
- `try/catch/finally` reports failed requests and re-enables the submit button even if an error occurs.
- `forEach()` renders one row for each user and attaches navigation handlers.
- A zero-length result renders a friendly empty-state row instead of a blank table.

### Backend

- Validation functions return either normalized input or a specific error; a route returns a 400 response immediately on invalid data.
- Invalid IDs return 400, unknown records return 404, unique-email collisions return 409, and unexpected database errors return 500.
- Update checks `affectedRows`, then verifies whether the ID exists. This handles MySQL returning zero changed rows when the existing data already equals the submitted values.
- The legacy migration uses `for...of` and `await` to validate and hash existing records in order; record insertion is performed in a transaction.
- Express error middleware turns invalid JSON into 400 and oversized request bodies into 413. The final route handler returns JSON 404 for unknown paths.

## API reference

All routes are on the same origin as the page (default base URL: `http://localhost:3000`).

| Method | Path | Purpose | Success |
| --- | --- | --- | --- |
| `POST` | `/api/users` | Create using `firstName`, `lastName`, `emailId`, `password`. | `201 Created` |
| `GET` | `/api/users` | Retrieve all users. | `200 OK` |
| `GET` | `/api/users/:id` | Retrieve one user's editable fields. | `200 OK` |
| `PUT` | `/api/users/:id` | Update name/email and optionally password. | `200 OK` |
| `DELETE` | `/api/users/:id` | Delete a user. | `200 OK` |

Example request body:

```json
{
  "firstName": "Alex",
  "lastName": "Morgan",
  "emailId": "alex@example.com",
  "password": "a-long-password"
}
```

Example success response:

```json
{
  "success": true,
  "status": "success",
  "statusCode": 201,
  "message": "User created successfully.",
  "data": { "id": 7 }
}
```

Typical errors include 400 (invalid input), 404 (missing route/user), 409 (duplicate email), 413 (request body over 10 KB), and 500 (unexpected server/database failure).

## Database documentation

The full table schema, column constraints, database creation, CRUD SQL, password storage, unique-email handling, and legacy-table migration are documented separately in [DATABASE_GUIDE.md](./DATABASE_GUIDE.md). Read that guide before manually changing the schema or running a migration.

## Checks

Run the syntax checks declared by `package.json`:

```powershell
npm.cmd test
```

This checks JavaScript parsing. It does not confirm that MySQL is running or replace an end-to-end CRUD test.
