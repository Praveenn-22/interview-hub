"use strict";

const contactForm = document.getElementById("contactForm");
const sendMessageButton = document.getElementById("sendMessageButton");
const successMessage = document.getElementById("successMsg");
const errorMessage = document.getElementById("errorMsg");

function showStatus(el, text) {
  if (!el) return;
  el.textContent = text;
  el.style.display = "block";
}

function hideStatus(el) {
  if (!el) return;
  el.style.display = "none";
}

if (sendMessageButton) {
  const handleSubmit = async event => {
    if (event) event.preventDefault();
    hideStatus(successMessage);
    hideStatus(errorMessage);

    const name = (document.getElementById("cName")?.value || "").trim();
    const email = (document.getElementById("cEmail")?.value || "").trim();
    const subject = (document.getElementById("cSubject")?.value || "").trim();
    const message = (document.getElementById("cMsg")?.value || "").trim();
    const website = (document.getElementById("cWebsite")?.value || "").trim();

    if (!name || !email || !message) {
      showStatus(errorMessage, "Please fill in your name, email address, and message.");
      return;
    }

    sendMessageButton.disabled = true;
    sendMessageButton.textContent = "Sending…";
    try {
      const response = await fetch("/api/contact", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ name, email, subject, message, website })
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(result.error || "Could not submit your message. Please email codeloop9563@gmail.com directly.");
      }
      showStatus(
        successMessage,
        result.message || "Your enquiry has been received. For urgent issues, email codeloop9563@gmail.com directly."
      );
      ["cName", "cEmail", "cSubject", "cMsg"].forEach(id => {
        const field = document.getElementById(id);
        if (field) field.value = "";
      });
    } catch (error) {
      showStatus(
        errorMessage,
        error.message || "Submission failed. Please email codeloop9563@gmail.com directly."
      );
    } finally {
      sendMessageButton.disabled = false;
      sendMessageButton.textContent = "📨 Send Message";
    }
  };

  if (contactForm) {
    contactForm.addEventListener("submit", handleSubmit);
  } else {
    sendMessageButton.addEventListener("click", handleSubmit);
  }
}
