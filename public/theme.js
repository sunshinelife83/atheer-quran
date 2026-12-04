let theme;
let themeManuallySet = false;

try {
  const saved = localStorage.getItem("atheer_theme");
  if (saved === "light" || saved === "dark") {
    theme = saved;
    themeManuallySet = true;
  }
} catch (error) {
  console.warn("[أثير] Could not restore the appearance preference.", error);
}

const colorSchemeQuery = typeof window.matchMedia === "function"
  ? window.matchMedia("(prefers-color-scheme: light)")
  : null;

if (!theme) {
  theme = colorSchemeQuery?.matches ? "light" : "dark";
}

function applyTheme(nextTheme) {
  theme = nextTheme;
  document.documentElement.dataset.theme = nextTheme;
}

applyTheme(theme);

colorSchemeQuery?.addEventListener?.("change", (event) => {
  if (!themeManuallySet) applyTheme(event.matches ? "light" : "dark");
});

document.addEventListener("click", (event) => {
  const toggle = event.target.closest?.("[data-theme-toggle]");
  if (!toggle) return;

  themeManuallySet = true;
  applyTheme(theme === "light" ? "dark" : "light");
  try {
    localStorage.setItem("atheer_theme", theme);
  } catch (error) {
    console.warn("[أثير] Could not save the appearance preference.", error);
  }
});
