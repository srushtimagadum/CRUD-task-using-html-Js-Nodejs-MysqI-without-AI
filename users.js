function showUsersMessage(message, status) {
  const responseMessage = document.getElementById("responseMessage");
  responseMessage.textContent = message;
  responseMessage.dataset.status = status;
  responseMessage.setAttribute("role", status === "success" ? "status" : "alert");
}

function addTableCell(row, value) {
  const cell = document.createElement("td");
  cell.textContent = value;
  row.appendChild(cell);
}

async function loadUsers() {
  const tableBody = document.getElementById("usersTableBody");
  tableBody.replaceChildren();
  showUsersMessage("Loading users...", "loading");

  try {
    const response = await fetch("http://localhost:3000/users", {
      method: "GET",
    });

    let result;
    try {
      result = await response.json();
    } catch (error) {
      console.error("Invalid JSON response from server:", error);
      showUsersMessage(
        `HTTP ${response.status} - ERROR: The server returned an invalid response.`,
        "error",
      );
      return;
    }

    if (!response.ok || !result || !result.success) {
      showUsersMessage(
        `HTTP ${response.status} - ERROR: ${
          (result && result.message) || "Unable to retrieve users."
        }`,
        "error",
      );
      return;
    }

    if (!Array.isArray(result.data)) {
      showUsersMessage(
        `HTTP ${response.status} - ERROR: The server returned an invalid user list.`,
        "error",
      );
      return;
    }

    const users = result.data;

    if (users.length === 0) {
      const row = document.createElement("tr");
      const cell = document.createElement("td");
      cell.colSpan = 3;
      cell.textContent = "No users found.";
      row.appendChild(cell);
      tableBody.appendChild(row);
    } else {
      users.forEach((user) => {
        const row = document.createElement("tr");
        addTableCell(row, user.firstName);
        addTableCell(row, user.lastName);
        addTableCell(row, user.emailId);
        tableBody.appendChild(row);
      });
    }

    showUsersMessage(
      `HTTP ${response.status} - SUCCESS: ${result.message} (${users.length} users)`,
      "success",
    );
  } catch (error) {
    console.error("User retrieval request failed:", error);
    showUsersMessage(
      "NETWORK ERROR: Unable to reach the server. Check that it is running and try again.",
      "error",
    );
  }
}

document
  .getElementById("refreshUsers")
  .addEventListener("click", loadUsers);

loadUsers();
