"use strict";

function initializeAdSlots(root = document) {
  const slots = root.querySelectorAll("ins.adsbygoogle");
  if (!slots.length) return;

  window.adsbygoogle = window.adsbygoogle || [];
  slots.forEach(slot => {
    if (slot.dataset.adInitialized === "true" || slot.getAttribute("data-adsbygoogle-status")) {
      return;
    }
    const width = slot.getBoundingClientRect().width;
    if (width === 0) return;

    slot.dataset.adInitialized = "true";
    try {
      window.adsbygoogle.push({});
    } catch (error) {
      slot.dataset.adInitialized = "false";
      console.warn("Ad slot initialization skipped:", error && error.message ? error.message : error);
    }
  });
}

window.initializeAdSlots = initializeAdSlots;

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", () => {
    window.requestAnimationFrame(() => initializeAdSlots());
  });
} else {
  window.requestAnimationFrame(() => initializeAdSlots());
}
