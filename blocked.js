const HEADLINES = [
  {
    title: "404: Infinite Scroll Not Found",
    subhead: "YouTube Shorts was intercepted before it could hijack your next 30 minutes."
  },
  {
    title: "404: Dopamine Slot Machine Offline",
    subhead: "Your future self put a brick wall right here. You can thank them later."
  },
  {
    title: "Nice try. Shorts are closed today.",
    subhead: "That reflex click just got caught. Take a breath and pick what you actually want to do."
  },
  {
    title: "404: Zero-Value Rabbit Hole Removed",
    subhead: "You won't remember 99% of Shorts five minutes after watching them anyway."
  },
  {
    title: "Blocked. Your attention is expensive.",
    subhead: "Don't trade an hour of deep focus for 40 clips you didn't even ask for."
  },
  {
    title: "404: \"Just One Quick Short\" Not Found",
    subhead: "Nobody in history has ever stopped at one Short. Consider yourself rescued."
  }
];

const INSIGHTS = [
  {
    category: "WHY IT'S SO ADDICTIVE",
    title: "Variable rewards work just like a slot machine",
    body: "Each swipe might be boring or hilarious. That unpredictability triggers bigger dopamine spikes than predictable rewards, keeping your thumb moving even when you're not enjoying it."
  },
  {
    category: "ATTENTION COST",
    title: "10 minutes of Shorts costs more than 10 minutes",
    body: "Rapid context switching leaves 'attention residue' — your brain keeps expecting 15-second hits, making reading, coding, or studying feel unusually slow for 20+ minutes afterward."
  },
  {
    category: "HABIT SCIENCE",
    title: "Most urges peak and fade in 90 seconds",
    body: "You don't need infinite willpower. Just pause, stand up, drink water, or switch tabs — the automatic itch to scroll passes faster than you expect."
  },
  {
    category: "BETTER REST",
    title: "Scrolling feels like rest, but drains mental energy",
    body: "Processing dozens of loud clips, faces, and hooks floods working memory. A 5-minute walk, stretching, or staring out a window actually recharges your brain."
  },
  {
    category: "MEMORY CHECK",
    title: "Name 3 Shorts you watched last week",
    body: "Hard, right? Short-form feeds optimize for watch time, not retention. Long-form videos, articles, or projects give you ideas that actually stick."
  },
  {
    category: "TRIGGER AWARENESS",
    title: "Notice what happened 30 seconds before you clicked",
    body: "Usually the urge hits right when a task feels ambiguous, boring, or slightly hard. Recognizing that moment turns an automatic reflex into a conscious choice."
  },
  {
    category: "COMPOUNDING TIME",
    title: "30 minutes/day equals 182 hours a year",
    body: "That's more than four full 40-hour workweeks every year — enough to learn a new skill, ship a side project, read 25+ books, or simply sleep better."
  },
  {
    category: "INTENTIONAL YOUTUBE",
    title: "Use YouTube like a library, not a slot machine",
    body: "Search for a specific topic, watch a thoughtful video you chose on purpose, and close the tab when it's done. You're in control of the tool — not the feed."
  }
];

let currentInsightIndex = Math.floor(Math.random() * INSIGHTS.length);
let currentState = null;

function formatMinutes(totalMinutes) {
  if (totalMinutes < 60) {
    return `${totalMinutes} min`;
  }
  const hours = Math.floor(totalMinutes / 60);
  const mins = totalMinutes % 60;
  return mins === 0 ? `${hours}h` : `${hours}h ${mins}m`;
}

function isSafeHttpUrl(url) {
  if (!url || typeof url !== "string") return false;
  try {
    const parsed = new URL(url.trim());
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch (_) {
    return false;
  }
}

function renderHeadline() {
  const pick = HEADLINES[Math.floor(Math.random() * HEADLINES.length)];
  document.getElementById("headline").textContent = pick.title;
  document.getElementById("subhead").textContent = pick.subhead;
}

function renderInsight(index) {
  const item = INSIGHTS[index % INSIGHTS.length];
  document.getElementById("insightCategory").textContent = item.category;
  document.getElementById("insightTitle").textContent = item.title;
  document.getElementById("insightBody").textContent = item.body;
}

function renderState(state) {
  currentState = state;

  const daysText = state.daysProtected === 1
    ? "Day 1 protected"
    : `${state.daysProtected} days protected`;
  document.getElementById("daysProtectedPill").textContent = daysText;

  document.getElementById("blockedToday").textContent = String(state.blockedToday);
  document.getElementById("blockedWeek").textContent = `${state.blockedThisWeek} this week`;
  document.getElementById("totalBlocked").textContent = String(state.totalBlocked);
  document.getElementById("timeSaved").textContent = formatMinutes(state.minutesSavedTotal);
  document.getElementById("timeSavedMeta").textContent =
    `~${state.estimatedMinutesPerBlock} min per avoided scroll`;

  const goalText = state.personalGoal?.trim() ||
    "Protect your focus. You didn't open your browser to scroll endlessly.";
  document.getElementById("goalText").textContent = goalText;
  document.getElementById("goalInput").value = goalText;

  const productiveBtn = document.getElementById("productiveBtn");
  if (isSafeHttpUrl(state.productiveUrl)) {
    productiveBtn.href = state.productiveUrl.trim();
    productiveBtn.textContent = state.productiveLabel?.trim() || "Open Focus Link";
    productiveBtn.classList.remove("hidden");
  } else {
    productiveBtn.classList.add("hidden");
  }
}

function initPage() {
  renderHeadline();
  renderInsight(currentInsightIndex);

  const params = new URLSearchParams(window.location.search);
  const isPreview = params.get("preview") === "1";

  const navEntries = performance.getEntriesByType("navigation");
  const navType = navEntries && navEntries.length > 0 ? navEntries[0].type : "navigate";

  const messageType = !isPreview && navType === "navigate" ? "RECORD_BLOCK" : "GET_STATE";

  chrome.runtime.sendMessage({ type: messageType }, (response) => {
    if (response && response.ok && response.data) {
      renderState(response.data);
    }
  });

  // Next insight button
  document.getElementById("nextInsightBtn").addEventListener("click", () => {
    currentInsightIndex = (currentInsightIndex + 1) % INSIGHTS.length;
    renderInsight(currentInsightIndex);
  });

  // Inline goal editor
  const editGoalBtn = document.getElementById("editGoalBtn");
  const goalTextEl = document.getElementById("goalText");
  const goalForm = document.getElementById("goalForm");
  const goalInput = document.getElementById("goalInput");
  const cancelGoalBtn = document.getElementById("cancelGoalBtn");

  function closeGoalEditor() {
    goalForm.classList.add("hidden");
    goalTextEl.classList.remove("hidden");
    editGoalBtn.classList.remove("hidden");
  }

  editGoalBtn.addEventListener("click", () => {
    goalTextEl.classList.add("hidden");
    editGoalBtn.classList.add("hidden");
    goalForm.classList.remove("hidden");
    goalInput.focus();
    goalInput.select();
  });

  cancelGoalBtn.addEventListener("click", () => {
    if (currentState) {
      goalInput.value = currentState.personalGoal || "";
    }
    closeGoalEditor();
  });

  goalForm.addEventListener("submit", (event) => {
    event.preventDefault();
    const updatedGoal = goalInput.value.trim();
    chrome.runtime.sendMessage(
      { type: "UPDATE_SETTINGS", patch: { personalGoal: updatedGoal } },
      (response) => {
        if (response && response.ok && response.data) {
          renderState(response.data);
        }
        closeGoalEditor();
      }
    );
  });

  // Close tab button
  document.getElementById("closeTabBtn").addEventListener("click", () => {
    chrome.runtime.sendMessage({ type: "CLOSE_CURRENT_TAB" }, () => {
      window.close();
    });
  });
}

document.addEventListener("DOMContentLoaded", initPage);
