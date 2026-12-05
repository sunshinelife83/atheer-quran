const CHUNK_SIZE = 48;
const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
let viewRevision = 0;
let lastInputKind = "pointer";
let activeViewAnimation = null;

window.addEventListener("pointerdown", () => { lastInputKind = "pointer"; }, { passive: true });
window.addEventListener("keydown", () => { lastInputKind = "keyboard"; });

export function syncTabIndicator(tabs, tabIndicator, activeTabKey, { instant = false } = {}) {
  const activeTab = [...tabs].find((tab) => tab.dataset.tab === activeTabKey);
  const tabsContainer = activeTab?.parentElement;
  if (!activeTab || !tabsContainer || !tabIndicator) return;
  const shouldSnap = instant || lastInputKind === "keyboard" || reducedMotion.matches;
  tabIndicator.classList.toggle("instant", shouldSnap);
  requestAnimationFrame(() => {
    const containerRect = tabsContainer.getBoundingClientRect();
    const tabRect = activeTab.getBoundingClientRect();
    const offsetX = tabRect.left - containerRect.left + tabsContainer.scrollLeft;
    tabIndicator.style.transform = `translateX(${offsetX}px) scaleX(${tabRect.width})`;
    if (shouldSnap) requestAnimationFrame(() => tabIndicator.classList.remove("instant"));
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

function captureFocusState(viewEl) {
  const focused = document.activeElement;
  if (!focused || !viewEl.contains(focused)) return null;
  if (focused instanceof HTMLInputElement) {
    return { kind: "input", id: focused.id, start: focused.selectionStart, end: focused.selectionEnd };
  }
  if (focused instanceof HTMLButtonElement || focused instanceof HTMLAnchorElement) {
    return { kind: "action", tagName: focused.tagName, dataset: { ...focused.dataset } };
  }
  return null;
}

function restoreFocusState(viewEl, focusState) {
  if (!focusState) return;
  if (focusState.kind === "input") {
    const replacement = document.getElementById(focusState.id);
    if (!(replacement instanceof HTMLInputElement)) return;
    replacement.focus({ preventScroll: true });
    replacement.setSelectionRange(focusState.start ?? replacement.value.length, focusState.end ?? replacement.value.length);
    return;
  }
  const match = [...viewEl.querySelectorAll("button, a")].find((candidate) =>
    candidate.tagName === focusState.tagName
    && Object.entries(focusState.dataset).every(([key, value]) => candidate.dataset[key] === value)
  );
  if (match) {
    match.focus({ preventScroll: true });
    return;
  }
  const heading = viewEl.querySelector(".title-copy h2, .section-title h2, h2, h3");
  if (heading) {
    heading.tabIndex = -1;
    heading.focus({ preventScroll: true });
  }
}

export function announceView(viewEl, announcementEl, activeTab, totalCount = null) {
  if (!viewEl || !announcementEl) return;
  const heading = viewEl.querySelector(".title-copy h2, .section-title h2");
  const title = heading?.textContent.trim() || document.getElementById(`tab-${activeTab}`)?.textContent.trim() || "";
  const grid = viewEl.querySelector(".grid");
  const count = totalCount ?? grid?.querySelectorAll(":scope > .card").length;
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

function scheduleGridChunks(viewEl, remainingItems, renderItem, revision) {
  if (!remainingItems?.length || typeof renderItem !== "function") return;
  let offset = 0;
  const flushNextChunk = () => {
    if (revision !== viewRevision) return;
    const grid = viewEl.querySelector(".grid");
    if (!grid || !grid.isConnected) return;
    const slice = remainingItems.slice(offset, offset + CHUNK_SIZE);
    if (!slice.length) return;
    grid.insertAdjacentHTML("beforeend", slice.map(renderItem).join(""));
    offset += slice.length;
    if (offset < remainingItems.length) requestAnimationFrame(flushNextChunk);
  };
  requestAnimationFrame(flushNextChunk);
}

function animateEntrance(viewEl) {
  if (reducedMotion.matches || lastInputKind === "keyboard" || document.visibilityState !== "visible") return;
  if (typeof viewEl.animate !== "function") return;
  activeViewAnimation?.cancel();
  activeViewAnimation = viewEl.animate(
    [{ opacity: 0.78, transform: "translateY(3px)" }, { opacity: 1, transform: "translateY(0)" }],
    { duration: 130, easing: "cubic-bezier(0.22, 1, 0.36, 1)" }
  );
}

export function renderView(viewEl, { announcementEl, activeTab, payload, animate = true, afterCommit = null }) {
  const revision = ++viewRevision;
  const isChunked = payload && typeof payload === "object";
  const markup = isChunked ? payload.html : payload;
  const focusState = captureFocusState(viewEl);
  const pillsScroll = viewEl.querySelector(".pills")?.scrollLeft || 0;

  viewEl.innerHTML = markup;
  const newPills = viewEl.querySelector(".pills");
  if (newPills && pillsScroll) newPills.scrollLeft = pillsScroll;

  restoreFocusState(viewEl, focusState);
  announceView(viewEl, announcementEl, activeTab, isChunked ? payload.totalCount : null);
  if (typeof afterCommit === "function") afterCommit(viewEl);
  viewEl.dispatchEvent(new CustomEvent("viewcommit"));

  if (animate && focusState?.kind !== "input") animateEntrance(viewEl);
  if (isChunked) scheduleGridChunks(viewEl, payload.remainingItems, payload.renderItem, revision);
}

export function updateViewResults(viewEl, { announcementEl, activeTab, payload }) {
  const target = viewEl.querySelector("[data-results-container]");
  if (!target) return false;
  const revision = ++viewRevision;
  const isChunked = payload && typeof payload === "object";
  target.innerHTML = isChunked ? payload.html : payload;
  announceView(viewEl, announcementEl, activeTab, isChunked ? payload.totalCount : null);
  viewEl.dispatchEvent(new CustomEvent("viewcommit"));
  if (isChunked) scheduleGridChunks(viewEl, payload.remainingItems, payload.renderItem, revision);
  return true;
}

export function acknowledgeControl(element) {
  if (!element || reducedMotion.matches || typeof element.animate !== "function") return;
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
  if (!reducedMotion.matches && typeof button.animate === "function") {
    button.animate(
      [{ opacity: 0.65, transform: "scale(0.95)" }, { opacity: 1, transform: "scale(1)" }],
      { duration: 140, easing: "cubic-bezier(0.22, 1, 0.36, 1)" }
    );
  }
}
