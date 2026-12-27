function showResponse(message, status) {
  const responseMessage = document.getElementById("responseMessage");
  responseMessage.textContent = message;
  responseMessage.dataset.status = status;
  responseMessage.setAttribute("role", status === "success" ? "status" : "alert");
}

async function validateForm(event) {
  event.preventDefault();

  const userData = {
    firstName: document.getElementById("firstName").value,
    lastName: document.getElementById("lastName").value,
    emailId: document.getElementById("emailId").value,
    password: document.getElementById("password").value,
  };

  try {
    const response = await fetch("http://localhost:3000/register", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify(userData),
    });

    let result;
    try {
      result = await response.json();
    } catch (error) {
      console.error("Invalid JSON response from server:", error);
      showResponse(
        `HTTP ${response.status} - ERROR: The server returned an invalid response.`,
        "error",
      );
      return false;
    }

    const status = response.ok && result.success ? "success" : "error";
    const message = result.message || "The server returned no message.";
    showResponse(`HTTP ${response.status} - ${status.toUpperCase()}: ${message}`, status);

    if (status === "success") {
      document.getElementById("regId").reset();
    }
  } catch (error) {
    console.error("Registration request failed:", error);
    showResponse(
      "NETWORK ERROR: Unable to reach the server. Check that it is running and try again.",
      "error",
    );
  }

  return false;
}
