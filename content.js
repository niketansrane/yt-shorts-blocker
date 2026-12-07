(() => {
  const SHORTS_PATH_REGEX = /^\/shorts(\/|$)/i;

  function isOnShortsPage() {
    return SHORTS_PATH_REGEX.test(window.location.pathname);
  }

  function blockIfShorts() {
    if (!isOnShortsPage()) return;

    // Immediately pause any playing media so no audio leaks during redirect
    try {
      document.querySelectorAll("video, audio").forEach((el) => {
        el.pause();
        el.muted = true;
      });
    } catch (_) {
      // Ignore DOM access errors at document_start
    }

    try {
      chrome.runtime.sendMessage({ type: "REDIRECT_SHORTS" });
    } catch (_) {
      // Extension context may be invalidated after reload
    }
  }

  function applyHideShortsPreference(shouldHide) {
    const root = document.documentElement;
    if (!root) return;
    if (shouldHide) {
      root.setAttribute("data-yt-shorts-hidden", "true");
    } else {
      root.removeAttribute("data-yt-shorts-hidden");
    }
  }

  // Default to hidden immediately at document_start to prevent flicker,
  // then reconcile with stored user setting.
  applyHideShortsPreference(true);

  chrome.storage.local.get(["hideShortsUI"], (result) => {
    const shouldHide = result.hideShortsUI !== false;
    applyHideShortsPreference(shouldHide);
  });

  // React live when user toggles setting in popup
  chrome.storage.onChanged.addListener((changes, areaName) => {
    if (areaName === "local" && changes.hideShortsUI) {
      applyHideShortsPreference(changes.hideShortsUI.newValue !== false);
    }
  });

  // Check immediately on script load
  blockIfShorts();

  // Listen to YouTube's custom SPA navigation events
  window.addEventListener("yt-navigate-start", blockIfShorts, true);
  window.addEventListener("yt-navigate-finish", blockIfShorts, true);
  window.addEventListener("popstate", blockIfShorts, true);

  // Intercept direct clicks on any /shorts/ link even before YouTube routes it
  document.addEventListener(
    "click",
    (event) => {
      const anchor = event.target?.closest?.('a[href^="/shorts"], a[href*="youtube.com/shorts"]');
      if (!anchor) return;

      // Let modifier clicks (middle-click / Ctrl+click) get caught by DNR in the new tab
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) {
        return;
      }

      event.preventDefault();
      event.stopPropagation();
      try {
        chrome.runtime.sendMessage({ type: "REDIRECT_SHORTS" });
      } catch (_) {}
    },
    true
  );
})();
