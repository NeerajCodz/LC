"use client";

import { Leaf, Moon, Sun } from "lucide-react";
import { useSyncExternalStore } from "react";
import {
  DEFAULT_THEME,
  isTheme,
  THEMES,
  THEME_STORAGE_KEY,
  type Theme,
} from "../lib/theme";

const THEME_ICONS = { current: Leaf, black: Moon, white: Sun };
const THEME_LABELS = { current: "Current", black: "Black", white: "White" };
const themeListeners = new Set<() => void>();

function getTheme(): Theme {
  const value = document.documentElement.dataset.theme;
  return isTheme(value) ? value : DEFAULT_THEME;
}

function getServerTheme(): null {
  return null;
}

function getNextTheme(theme: Theme): Theme {
  return THEMES[(THEMES.indexOf(theme) + 1) % THEMES.length];
}

function applyTheme(theme: Theme) {
  const root = document.documentElement;
  if (root.dataset.theme === theme) return;
  root.dataset.theme = theme;
  for (const listener of themeListeners) listener();
}

function syncStoredTheme(event?: StorageEvent) {
  if (event && event.key !== THEME_STORAGE_KEY && event.key !== null) return;

  let value: string | null;
  try {
    const storage = window.localStorage;
    if (event && event.storageArea !== storage) return;
    value = storage.getItem(THEME_STORAGE_KEY);
  } catch {
    return;
  }
  applyTheme(isTheme(value) ? value : DEFAULT_THEME);
}

function subscribe(listener: () => void) {
  themeListeners.add(listener);
  if (themeListeners.size === 1) {
    window.addEventListener("storage", syncStoredTheme);
    syncStoredTheme();
  }
  return () => {
    themeListeners.delete(listener);
    if (themeListeners.size === 0) {
      window.removeEventListener("storage", syncStoredTheme);
    }
  };
}

function cycleTheme() {
  const theme = getNextTheme(getTheme());
  try {
    window.localStorage.setItem(THEME_STORAGE_KEY, theme);
  } catch {
    // Switching still works in this tab when storage is unavailable.
  }
  applyTheme(theme);
}

export function ThemeSwitcher() {
  const theme = useSyncExternalStore<Theme | null>(
    subscribe,
    getTheme,
    getServerTheme,
  );
  const label =
    theme === null
      ? "Color theme"
      : `Theme: ${THEME_LABELS[theme]}. Switch to ${THEME_LABELS[getNextTheme(theme)]} theme`;

  return (
    <button
      type="button"
      className="lc-theme-toggle"
      aria-label={label}
      title={label}
      onClick={cycleTheme}
    >
      <span className="lc-theme-thumb" aria-hidden="true" />
      {THEMES.map((value) => {
        const Icon = THEME_ICONS[value];
        return (
          <span
            key={value}
            className="lc-theme-icon"
            data-theme={value}
            data-selected={value === theme ? "true" : undefined}
            aria-hidden="true"
          >
            <Icon size={15} strokeWidth={1.6} />
          </span>
        );
      })}
      <span className="lc-sr-only" aria-live="polite">
        {theme === null ? null : `${THEME_LABELS[theme]} theme`}
      </span>
    </button>
  );
}
