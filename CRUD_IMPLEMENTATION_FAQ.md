# Full-Stack CRUD: Important Questions and Answers

This FAQ answers common questions about People Desk's frontend, API, Node server, validation, npm packages, and troubleshooting. For the complete implementation walkthrough, see [README.md](./README.md). For database-specific queries, schema, and migration details, see [DATABASE_GUIDE.md](./DATABASE_GUIDE.md).

## Architecture and setup

### 1. What does CRUD mean in this application?

- **Create:** `POST /api/users`
- **Read:** `GET /api/users` or `GET /api/users/:id`
- **Update:** `PUT /api/users/:id`
- **Delete:** `DELETE /api/users/:id`

The browser page is `index.html`, interaction code is in `script.js`, Express routes and validation are in `server.js`, and user records are stored in MySQL.

### 2. Where does each part run?

`node server.js` starts the Node.js/Express process. It serves the page and API over HTTP on port 3000 by default. MySQL is a separate service, usually on port 3306; Node connects to it using the `DB_*` environment variables. The browser opens `http://localhost:3000/`, then sends same-origin requests to paths such as `/api/users`.

The local configuration is HTTP, not HTTPS. A deployed app should use HTTPS, usually terminated by a production web server or reverse proxy.

### 3. Why can't I open the HTML file directly?

Opening `index.html` from File Explorer uses the `file:///` protocol and a browser origin of `null`. Relative API paths do not point to the Express server, and browsers block those requests. Start `node server.js` and use `http://localhost:3000/`. CORS configuration cannot turn a `file://` page into a correctly served web app.

### 4. Why are `localhost` and `127.0.0.1` treated differently?

An origin includes the protocol, hostname, and port. `http://localhost:3000` and `http://127.0.0.1:3000` have different hostnames and therefore are different origins. HTTPS is also a different origin from HTTP. For a separate frontend, the exact origin must be listed in `CORS_ORIGIN`.

### 5. What do Express, cors, and mysql2 do?

- **Express** maps HTTP methods and paths to code, parses JSON, serves the UI assets, and sends responses.
- **cors** configures which browser origins may read responses. It is not authentication and does not block command-line clients.
- **mysql2** connects Node to MySQL and supports parameterized queries. This application uses its promise API so route handlers can `await` database operations.

### 6. Why is `package.json` important?

It declares the project metadata, dependencies (`express`, `cors`, and `mysql2`), and npm scripts. `npm.cmd install` installs the packages; `npm.cmd start` runs `node server.js`; and `npm.cmd test` checks the JavaScript syntax. `package-lock.json` records resolved versions for repeatable installs. Keep it synchronized by using npm to change dependencies.

## Frontend and API

### 7. How is user data captured?

The submit handler reads `.value` from the form fields, trims the names and email, and creates a JavaScript object. It does not trim the password. During edit, the hidden `userId` contains the target ID; a blank password is omitted so the stored password remains unchanged.

### 8. How is the form validated?

The HTML uses required fields, `type="email"`, and minimum/maximum length constraints. `script.js` calls `event.preventDefault()` to prevent navigation, then `form.reportValidity()`. If that returns false, it returns early and sends no API request.

This is only user-friendly validation. The server repeats validation because requests can bypass the webpage.

### 9. How does the browser choose between create and update?

If hidden `userId` is empty, the browser sends `POST /api/users`. If it contains an ID, the browser sends `PUT /api/users/:id`. The request body is serialized with `JSON.stringify()` and marked with `Content-Type: application/json`.

### 10. What happens when the backend validates an input?

Express parses JSON into `req.body`. `validateUser()` checks that the body has the expected types, trims and limits names, normalizes/checks email, and enforces password length. Invalid data receives HTTP 400 before SQL runs. The backend also validates IDs, and MySQL constraints protect uniqueness. Details and limits are in [README.md](./README.md#how-data-flows-from-the-form-to-mysql).

### 11. How are API responses and errors handled?

`requestJson()` calls `fetch()`, catches network errors, parses the response as JSON, then checks both `response.ok` and `result.success`. It surfaces an error message for invalid JSON, failed HTTP statuses, or server-declared errors. Successful create resets the form; update/delete refresh the directory. All response text is placed into the DOM using `textContent`.

### 12. How is the directory rendered?

The frontend verifies that `result.data` is an array and loops through it with `forEach()`. It creates table rows/cells using DOM methods and assigns user values with `textContent`. If there are no rows, a single empty-state row is shown. If the API call fails, the list message shows the error.

### 13. How does delete confirmation work?

The delegated table click handler checks `button.dataset.action`. When the action is Delete, it asks `window.confirm()`. Only a confirmed action sends `DELETE /api/users/:id`; afterward, the directory is loaded again.

## Backend control flow and troubleshooting

### 14. What happens when Express receives a request?

The middleware first configures CORS and parses JSON (up to 10 KB). Express serves `/` and `/index.html`, plus `/script.js`; CRUD route handlers validate data and use MySQL. Unknown paths get JSON 404 responses. Error middleware maps malformed JSON to 400 and oversized bodies to 413.

### 15. What conditions determine API status codes?

- Invalid JSON, input, or user ID: **400**
- Missing endpoint or record: **404**
- Duplicate email: **409**
- Oversized request body: **413**
- Unexpected database/server error: **500**

Create returns **201** on success; reads, updates, and deletes return **200**. MySQL errors are logged in the server terminal; the browser receives a generic database failure rather than internal database details.

### 16. Why can update succeed when MySQL says zero rows changed?

If submitted fields already equal stored values, MySQL can report zero changed rows even though the user exists. The update route performs a `SELECT id` existence check before returning 404. Thus, saving unchanged values is still a success.

### 17. Why does `http://localhost:3000/` show 404?

An older Node process may already own port 3000. Stop the old process in its terminal with Ctrl+C, then start `node server.js` from this project directory. Verify `/` serves HTML and `/api/users` returns JSON. If another application needs that port, set `PORT` to a free port and browse to that port.

### 18. How should a CORS error be diagnosed?

First inspect the address bar. If it begins `file:///`, open `http://localhost:3000/`. For a genuinely separate frontend, set `CORS_ORIGIN` to its exact origin, restart the backend, and ensure the frontend requests the correct API URL. CORS does not fix a 404 route or a stopped server.

### 19. What does `npm.cmd test` verify?

It runs `node --check` on `server.js` and `script.js`, verifying that both files parse as JavaScript. It does not check MySQL connectivity or perform end-to-end CRUD operations.

## Related documentation

- [README.md](./README.md) — installation, implementation steps, frontend/backend validation, API flow, and code snippets.
- [DATABASE_GUIDE.md](./DATABASE_GUIDE.md) — MySQL schema, SQL query details, password storage, and migration.
