function formatCompactMinutes(totalMinutes) {
  if (totalMinutes < 60) {
    return `${totalMinutes}m`;
  }
  const hours = Math.floor(totalMinutes / 60);
  const mins = totalMinutes % 60;
  return mins === 0 ? `${hours}h` : `${hours}h ${mins}m`;
}

function isValidOptionalHttpUrl(value) {
  const trimmed = value.trim();
  if (!trimmed) return true;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch (_) {
    return false;
  }
}

function renderPopupState(state) {
  document.getElementById("daysBadge").textContent =
    state.daysProtected === 1 ? "Day 1" : `${state.daysProtected} days`;
  document.getElementById("statToday").textContent = String(state.blockedToday);
  document.getElementById("statTotal").textContent = String(state.totalBlocked);
  document.getElementById("statTime").textContent = formatCompactMinutes(state.minutesSavedTotal);

  document.getElementById("hideShortsToggle").checked = state.hideShortsUI !== false;
  document.getElementById("goalInput").value = state.personalGoal || "";
  document.getElementById("productiveUrlInput").value = state.productiveUrl || "";
  document.getElementById("productiveLabelInput").value = state.productiveLabel || "";
}

function showStatus(text, isError = false) {
  const el = document.getElementById("saveStatus");
  el.textContent = text;
  el.classList.toggle("error", isError);
  if (text) {
    clearTimeout(showStatus._timer);
    showStatus._timer = setTimeout(() => {
      el.textContent = "";
    }, 2200);
  }
}

document.addEventListener("DOMContentLoaded", () => {
  chrome.runtime.sendMessage({ type: "GET_STATE" }, (response) => {
    if (response && response.ok && response.data) {
      renderPopupState(response.data);
    }
  });

  // Live toggle for Hide Shorts UI
  document.getElementById("hideShortsToggle").addEventListener("change", (event) => {
    const hideShortsUI = event.target.checked;
    chrome.runtime.sendMessage(
      { type: "UPDATE_SETTINGS", patch: { hideShortsUI } },
      (response) => {
        if (response && response.ok) {
          showStatus(hideShortsUI ? "Shorts UI hidden" : "Shorts UI visible");
        }
      }
    );
  });

  // Save reminder & focus link settings
  document.getElementById("settingsForm").addEventListener("submit", (event) => {
    event.preventDefault();

    const personalGoal = document.getElementById("goalInput").value.trim();
    const productiveUrl = document.getElementById("productiveUrlInput").value.trim();
    const productiveLabel = document.getElementById("productiveLabelInput").value.trim();

    if (!isValidOptionalHttpUrl(productiveUrl)) {
      showStatus("URL must start with https://", true);
      return;
    }

    chrome.runtime.sendMessage(
      {
        type: "UPDATE_SETTINGS",
        patch: {
          personalGoal,
          productiveUrl,
          productiveLabel: productiveLabel || "Open Focus Link"
        }
      },
      (response) => {
        if (response && response.ok && response.data) {
          renderPopupState(response.data);
          showStatus("Saved!");
        }
      }
    );
  });

  // Preview 404 page without incrementing counters
  document.getElementById("previewBtn").addEventListener("click", () => {
    chrome.tabs.create({ url: chrome.runtime.getURL("blocked.html?preview=1") });
  });

  // Reset stats with two-click confirmation
  const resetBtn = document.getElementById("resetStatsBtn");
  let confirmingReset = false;
  let resetTimer = null;

  resetBtn.addEventListener("click", () => {
    if (!confirmingReset) {
      confirmingReset = true;
      resetBtn.textContent = "Click again to confirm";
      resetTimer = setTimeout(() => {
        confirmingReset = false;
        resetBtn.textContent = "Reset stats";
      }, 3000);
      return;
    }

    clearTimeout(resetTimer);
    confirmingReset = false;
    resetBtn.textContent = "Reset stats";

    chrome.runtime.sendMessage({ type: "RESET_STATS" }, (response) => {
      if (response && response.ok && response.data) {
        renderPopupState(response.data);
        showStatus("Stats reset");
      }
    });
  });
});
