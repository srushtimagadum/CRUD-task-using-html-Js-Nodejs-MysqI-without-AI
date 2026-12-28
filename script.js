const userForm = document.getElementById("userForm");
const userIdInput = document.getElementById("userId");
const passwordInput = document.getElementById("password");
const submitButton = document.getElementById("submitButton");
const cancelEditButton = document.getElementById("cancelEdit");
const usersTableBody = document.getElementById("usersTableBody");

if (window.location.protocol === "file:") {
  document.getElementById("launchNotice").hidden = false;
}

function showMessage(element, message, status) {
  element.textContent = message;
  element.dataset.status = status;
  element.hidden = !message;
}

async function requestJson(url, options) {
  if (window.location.protocol === "file:") {
    throw new Error(
      "This page was opened as a local file. Start node server.js and open http://localhost:3000/ using the link above.",
    );
  }

  let response;

  try {
    response = await fetch(url, options);
  } catch (error) {
    throw new Error("Unable to reach the server. Check that it is running and try again.");
  }

  let result;
  try {
    result = await response.json();
  } catch (error) {
    throw new Error(`HTTP ${response.status}: The server returned an invalid response.`);
  }

  if (!response.ok || !result || result.success !== true) {
    throw new Error(
      `HTTP ${response.status}: ${(result && result.message) || "The request failed."}`,
    );
  }

  return result;
}

function showView(viewName, reload = true) {
  const isUsersView = viewName === "users";
  document.getElementById("registerView").hidden = isUsersView;
  document.getElementById("usersView").hidden = !isUsersView;

  document.querySelectorAll("[data-view]").forEach((button) => {
    if (button.dataset.view === viewName) {
      button.setAttribute("aria-current", "page");
    } else {
      button.removeAttribute("aria-current");
    }
  });

  if (isUsersView && reload) {
    loadUsers();
  }
}

function resetForm() {
  userForm.reset();
  userIdInput.value = "";
  passwordInput.required = true;
  passwordInput.autocomplete = "new-password";
  document.getElementById("formHeading").textContent = "Personal details";
  document.getElementById("formDescription").textContent =
    "All fields are required to create an account.";
  document.getElementById("passwordHint").textContent =
    "Use at least 8 characters. Passwords are stored securely as hashes.";
  submitButton.textContent = "Create user";
  cancelEditButton.hidden = true;
  showMessage(document.getElementById("formMessage"), "", "");
}

async function loadUsers() {
  const userCount = document.getElementById("userCount");
  const listMessage = document.getElementById("listMessage");
  usersTableBody.replaceChildren();
  userCount.textContent = "Loading your directory...";
  showMessage(listMessage, "", "");

  try {
    const result = await requestJson("/api/users");
    if (!Array.isArray(result.data)) {
      throw new Error("The server returned an invalid user list.");
    }

    userCount.textContent = `${result.data.length} ${result.data.length === 1 ? "user" : "users"}`;
    if (result.data.length === 0) {
      const row = document.createElement("tr");
      const cell = document.createElement("td");
      cell.className = "empty-cell";
      cell.colSpan = 3;
      cell.textContent = "No users yet. Create an account to get started.";
      row.appendChild(cell);
      usersTableBody.appendChild(row);
      return;
    }

    result.data.forEach((user) => {
      const row = document.createElement("tr");
      const nameCell = document.createElement("td");
      const emailCell = document.createElement("td");
      const actionsCell = document.createElement("td");
      const actions = document.createElement("div");
      const editButton = document.createElement("button");
      const deleteButton = document.createElement("button");

      nameCell.className = "user-name";
      nameCell.textContent = `${user.firstName} ${user.lastName}`;
      emailCell.textContent = user.emailId;
      actions.className = "row-actions";
      editButton.type = "button";
      editButton.className = "button button-secondary";
      editButton.textContent = "Edit";
      editButton.dataset.action = "edit";
      editButton.dataset.userId = String(user.id);
      deleteButton.type = "button";
      deleteButton.className = "button button-danger";
      deleteButton.textContent = "Delete";
      deleteButton.dataset.action = "delete";
      deleteButton.dataset.userId = String(user.id);

      actions.append(editButton, deleteButton);
      actionsCell.appendChild(actions);
      row.append(nameCell, emailCell, actionsCell);
      usersTableBody.appendChild(row);
    });
  } catch (error) {
    userCount.textContent = "Unable to load users";
    showMessage(listMessage, error.message, "error");
  }
}

userForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  showMessage(document.getElementById("formMessage"), "", "");

  if (!userForm.reportValidity()) {
    return;
  }

  const userId = userIdInput.value;
  const userData = {
    firstName: document.getElementById("firstName").value.trim(),
    lastName: document.getElementById("lastName").value.trim(),
    emailId: document.getElementById("emailId").value.trim(),
  };
  if (passwordInput.value) {
    userData.password = passwordInput.value;
  }

  submitButton.disabled = true;
  try {
    const result = await requestJson(
      userId ? `/api/users/${encodeURIComponent(userId)}` : "/api/users",
      {
        method: userId ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(userData),
      },
    );

    resetForm();
    if (userId) {
      await loadUsers();
      showView("users", false);
      showMessage(document.getElementById("listMessage"), result.message, "success");
    } else {
      showMessage(document.getElementById("formMessage"), result.message, "success");
    }
  } catch (error) {
    showMessage(document.getElementById("formMessage"), error.message, "error");
  } finally {
    submitButton.disabled = false;
  }
});

usersTableBody.addEventListener("click", async (event) => {
  const button = event.target.closest("button[data-action]");
  if (!button) {
    return;
  }

  const userId = button.dataset.userId;
  if (button.dataset.action === "edit") {
    try {
      const result = await requestJson(`/api/users/${encodeURIComponent(userId)}`);
      document.getElementById("firstName").value = result.data.firstName;
      document.getElementById("lastName").value = result.data.lastName;
      document.getElementById("emailId").value = result.data.emailId;
      userIdInput.value = String(result.data.id);
      passwordInput.value = "";
      passwordInput.required = false;
      passwordInput.autocomplete = "new-password";
      document.getElementById("formHeading").textContent = "Update user details";
      document.getElementById("formDescription").textContent =
        "Update the account details. Leave the password blank to keep it unchanged.";
      document.getElementById("passwordHint").textContent =
        "Optional when updating. Enter at least 8 characters to change it.";
      submitButton.textContent = "Save changes";
      cancelEditButton.hidden = false;
      showMessage(document.getElementById("formMessage"), "", "");
      showView("register");
      document.getElementById("firstName").focus();
    } catch (error) {
      showMessage(document.getElementById("listMessage"), error.message, "error");
    }
    return;
  }

  if (
    button.dataset.action === "delete" &&
    window.confirm("Delete this user? This action cannot be undone.")
  ) {
    button.disabled = true;
    try {
      const result = await requestJson(`/api/users/${encodeURIComponent(userId)}`, {
        method: "DELETE",
      });
      await loadUsers();
      showMessage(document.getElementById("listMessage"), result.message, "success");
    } catch (error) {
      button.disabled = false;
      showMessage(document.getElementById("listMessage"), error.message, "error");
    }
  }
});

document.querySelectorAll("[data-view]").forEach((button) => {
  button.addEventListener("click", () => showView(button.dataset.view));
});
document.getElementById("refreshUsers").addEventListener("click", loadUsers);
cancelEditButton.addEventListener("click", resetForm);
