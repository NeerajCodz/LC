export const THEMES = ["current", "black", "white"] as const;
export type Theme = (typeof THEMES)[number];
export const DEFAULT_THEME = THEMES[0];
export const THEME_STORAGE_KEY = "living-colors-theme";

export function isTheme(value: unknown): value is Theme {
  return (THEMES as readonly unknown[]).includes(value);
}

export const themeBootScript = `(() => {
  const themes = ${JSON.stringify(THEMES)};
  let theme;
  try { theme = localStorage.getItem(${JSON.stringify(THEME_STORAGE_KEY)}); } catch {}
  document.documentElement.dataset.theme = themes.includes(theme) ? theme : themes[0];
})();`;
