(function adminSidebar() {
  const menuButton = document.getElementById("admin-menu-toggle");
  const sidebar = document.getElementById("admin-sidebar");
  const overlay = document.getElementById("admin-overlay");

  if (!menuButton || !sidebar || !overlay) {
    return;
  }

  function isMobileViewport() {
    return window.matchMedia("(max-width: 920px)").matches;
  }

  function openSidebar() {
    if (!isMobileViewport()) {
      return;
    }

    document.body.classList.add("admin-sidebar-open");
    overlay.hidden = false;
    overlay.setAttribute("aria-hidden", "false");
    menuButton.setAttribute("aria-expanded", "true");
  }

  function closeSidebar() {
    document.body.classList.remove("admin-sidebar-open");
    overlay.hidden = true;
    overlay.setAttribute("aria-hidden", "true");
    menuButton.setAttribute("aria-expanded", "false");
  }

  menuButton.addEventListener("click", () => {
    if (document.body.classList.contains("admin-sidebar-open")) {
      closeSidebar();
      return;
    }

    openSidebar();
  });

  overlay.addEventListener("click", closeSidebar);

  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      closeSidebar();
    }
  });

  window.addEventListener("resize", () => {
    if (!isMobileViewport()) {
      closeSidebar();
    }
  });
})();
