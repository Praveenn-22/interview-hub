"use strict";

function hasMeaningfulPageContent() {
  const grid = document.querySelector("#cardsGrid");
  if (grid) {
    return Boolean(grid.querySelector(".card"));
  }
  const main = document.querySelector("#mainContent");
  if (main && main.querySelector(".not-found, .detail-loading")) {
    return false;
  }
  if (document.body && document.body.dataset.adsSuppressed === "true") {
    return false;
  }
  return true;
}

function syncAdBannerVisibility(root = document) {
  const meaningful = hasMeaningfulPageContent();
  root.querySelectorAll(".ad-banner").forEach(banner => {
    const slot = banner.querySelector("ins.adsbygoogle");
    const unfilled = slot && slot.getAttribute("data-ad-status") === "unfilled";
    banner.hidden = !meaningful || Boolean(unfilled);
  });
  return meaningful;
}

function initializeAdSlots(root = document) {
  if (!syncAdBannerVisibility(root)) return;

  const slots = root.querySelectorAll("ins.adsbygoogle");
  if (!slots.length) return;

  window.adsbygoogle = window.adsbygoogle || [];
  slots.forEach(slot => {
    if (
      slot.dataset.adInitialized === "true"
      || slot.getAttribute("data-adsbygoogle-status")
      || slot.getAttribute("data-ad-status") === "unfilled"
    ) {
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

function startAdLifecycle() {
  window.requestAnimationFrame(() => initializeAdSlots());

  const cardsGrid = document.querySelector("#cardsGrid");
  if (cardsGrid) {
    const gridObserver = new MutationObserver(() => {
      window.requestAnimationFrame(() => initializeAdSlots());
    });
    gridObserver.observe(cardsGrid, { childList: true, subtree: true });
  }

  const statusObserver = new MutationObserver(() => {
    syncAdBannerVisibility();
  });
  document.querySelectorAll("ins.adsbygoogle").forEach(slot => {
    statusObserver.observe(slot, { attributes: true, attributeFilter: ["data-ad-status", "data-adsbygoogle-status"] });
  });
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", startAdLifecycle);
} else {
  startAdLifecycle();
}
