import { runViewTransition } from "./view-transition.js";

const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
let viewRevision = 0;
let lastInputKind = "pointer";

window.addEventListener("pointerdown", () => { lastInputKind = "pointer"; }, { passive: true });
window.addEventListener("keydown", () => { lastInputKind = "keyboard"; });

export function isReducedMotion() {
  return reducedMotion.matches;
}

export function syncTabIndicator(tabs, tabIndicator, activeTabKey, instantOverride = null) {
  const activeTab = [...tabs].find((tab) => tab.dataset.tab === activeTabKey);
  const tabsContainer = activeTab?.parentElement;
  if (!activeTab || !tabsContainer || !tabIndicator) return;
  const instant = instantOverride ?? (lastInputKind === "keyboard" || reducedMotion.matches);
  tabIndicator.classList.toggle("instant", instant);
  requestAnimationFrame(() => {
    const containerRect = tabsContainer.getBoundingClientRect();
    const tabRect = activeTab.getBoundingClientRect();
    const offsetX = tabRect.left - containerRect.left + tabsContainer.scrollLeft;
    tabIndicator.style.transform = `translateX(${offsetX}px) scaleX(${tabRect.width})`;
    if (instant) requestAnimationFrame(() => tabIndicator.classList.remove("instant"));
  });
}

export function syncRangeFill(input) {
  if (!input) return;
  const min = Number(input.min || 0);
  const max = Number(input.max || 100);
  const value = Number(input.value || 0);
  const pct = max > min ? Math.max(0, Math.min(100, ((value - min) / (max - min)) * 100)) : 0;
  input.style.setProperty("--range-pct", `${pct}%`);
}

export function announceView(viewEl, announcementEl, activeTab) {
  if (!viewEl || !announcementEl) return;
  const heading = viewEl.querySelector(".title-copy h2, .section-title h2");
  const title = heading?.textContent.trim() || document.getElementById(`tab-${activeTab}`)?.textContent.trim() || "";
  const grid = viewEl.querySelector(".grid");
  const count = grid?.querySelectorAll(":scope > .card").length;
  const search = viewEl.querySelector('input[type="search"]')?.value.trim();
  const emptyHeading = viewEl.querySelector(".empty h3")?.textContent.trim();
  const emptyDetail = viewEl.querySelector(".empty p")?.textContent.trim();
  const message = search
    ? `${new Intl.NumberFormat("ar").format(count || 0)} نتيجة للبحث عن ${search}`
    : emptyHeading
      ? `${emptyHeading}${emptyDetail ? `. ${emptyDetail}` : ""}`
      : `${title}${count === undefined ? "" : `، ${new Intl.NumberFormat("ar").format(count)} عنصر`}`;
  if (message && announcementEl.textContent !== message) announcementEl.textContent = message;
}

export function setViewHtml(viewEl, announcementEl, activeTab, markup, { animate = true, afterCommit = null } = {}) {
  const revision = ++viewRevision;
  const canAnimate = animate && !reducedMotion.matches && document.visibilityState === "visible";
  const focused = document.activeElement;
  const restoreId = focused instanceof HTMLInputElement && viewEl.contains(focused) ? focused.id : "";
  const selectionStart = restoreId ? focused.selectionStart : null;
  const selectionEnd = restoreId ? focused.selectionEnd : null;
  const restoreAction = !restoreId && viewEl.contains(focused) && (focused instanceof HTMLButtonElement || focused instanceof HTMLAnchorElement)
    ? focused
    : null;
  const restoreActionData = restoreAction ? { ...restoreAction.dataset } : null;
  const pillsScroll = viewEl.querySelector(".pills")?.scrollLeft || 0;

  const commit = () => {
    if (revision !== viewRevision) return;
    const updateDOM = () => {
      viewEl.innerHTML = markup;
      const newPills = viewEl.querySelector(".pills");
      if (newPills) newPills.scrollLeft = pillsScroll;

      if (restoreId) {
        const replacement = document.getElementById(restoreId);
        if (replacement instanceof HTMLInputElement) {
          replacement.focus({ preventScroll: true });
          replacement.setSelectionRange(selectionStart ?? replacement.value.length, selectionEnd ?? replacement.value.length);
        }
      } else if (restoreActionData) {
        const replacement = [...viewEl.querySelectorAll("button, a")].find((candidate) =>
          candidate.tagName === restoreAction.tagName
          && Object.entries(restoreActionData).every(([key, value]) => candidate.dataset[key] === value)
        );
        if (replacement) replacement.focus({ preventScroll: true });
        else {
          const heading = viewEl.querySelector(".title-copy h2, .section-title h2, h2, h3");
          if (heading) {
            heading.tabIndex = -1;
            heading.focus();
          }
        }
      }
      announceView(viewEl, announcementEl, activeTab);
      if (typeof afterCommit === "function") afterCommit(viewEl);
      viewEl.dispatchEvent(new CustomEvent("viewcommit"));
    };

    if (canAnimate && runViewTransition(updateDOM, {
      documentRef: document,
      reducedMotion: reducedMotion.matches,
      reportError: (message, error) => console.error(message, error)
    })) {
      return;
    }

    if (canAnimate && document.visibilityState === "visible") {
      updateDOM();
      if (!restoreId && lastInputKind !== "keyboard") {
        viewEl.animate(
          [{ opacity: 0.72, transform: "translateY(4px)" }, { opacity: 1, transform: "translateY(0)" }],
          { duration: 180, easing: "cubic-bezier(0.22, 1, 0.36, 1)" }
        );
      }
    } else {
      updateDOM();
    }
  };

  const shouldExit = canAnimate && !restoreId && lastInputKind !== "keyboard" && viewEl.childElementCount > 0 && typeof document.startViewTransition !== "function";
  if (!shouldExit) {
    commit();
    return;
  }

  const exitAnim = viewEl.animate(
    [{ opacity: 1, transform: "translateY(0)" }, { opacity: 0, transform: "translateY(-2px)" }],
    { duration: 100, easing: "cubic-bezier(0.4, 0, 1, 1)", fill: "both" }
  );
  exitAnim.finished.catch((error) => {
    if (error?.name !== "AbortError") throw error;
  }).then(() => {
    exitAnim.cancel();
    commit();
  });
}

export function updateViewResults(viewEl, announcementEl, activeTab, resultsMarkup) {
  const target = viewEl.querySelector("[data-results-container]");
  if (!target) return false;
  target.innerHTML = resultsMarkup;
  announceView(viewEl, announcementEl, activeTab);
  viewEl.dispatchEvent(new CustomEvent("viewcommit"));
  return true;
}

export function acknowledgeControl(element) {
  if (!element || reducedMotion.matches) return;
  element.animate(
    [{ transform: "scale(1)" }, { transform: "scale(0.97)" }, { transform: "scale(1)" }],
    { duration: 120, easing: "cubic-bezier(0.22, 1, 0.36, 1)" }
  );
}

export function swapButtonIcon(button, markup) {
  if (!button) return;
  if (button.dataset.iconSig === markup) return;
  if (!button.dataset.iconSig && button.innerHTML.trim() === markup.trim()) {
    button.dataset.iconSig = markup;
    return;
  }
  button.dataset.iconSig = markup;
  button.innerHTML = markup;
  if (!reducedMotion.matches) {
    button.animate(
      [{ opacity: 0.65, transform: "scale(0.95)" }, { opacity: 1, transform: "scale(1)" }],
      { duration: 140, easing: "cubic-bezier(0.22, 1, 0.36, 1)" }
    );
  }
}
