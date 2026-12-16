import type { Config } from "tailwindcss";

// Royal Purple design system: the ONLY source of colors, spacing and radii.
// No theme files outside this token system (rule 20 of 00-master.md).

const light = {
  bg: "#FAFAF8",
  surface: "#FFFFFF",
  text: "#1A1523",
  primary: "#5B21B6",
  primaryStrong: "#4C1D95",
  gold: "#C9A227",
  border: "#E7E3EF",
  muted: "#6B6478",
  heroFrom: "#2E1065",
  heroTo: "#5B21B6",
};

const dark = {
  bg: "#0C0915",
  surface: "#161022",
  text: "#F2EFF7",
  primary: "#8B5CF6",
  primaryStrong: "#A78BFA",
  gold: "#E3C56B",
  border: "rgba(255,255,255,0.08)",
  muted: "#9C94AD",
  heroFrom: "#161022",
  heroTo: "#312E81",
};

function rgb(hex: string): string {
  const value = hex.replace("#", "");
  const r = parseInt(value.slice(0, 2), 16);
  const g = parseInt(value.slice(2, 4), 16);
  const b = parseInt(value.slice(4, 6), 16);
  return `${r} ${g} ${b}`;
}

function vars(p: typeof light): Record<string, string> {
  return {
    "bg": p.bg,
    "surface": p.surface,
    "text": p.text,
    "primary": p.primary,
    "primary-strong": p.primaryStrong,
    "gold": p.gold,
    "border": p.border,
    "muted": p.muted,
    "hero-from": p.heroFrom,
    "hero-to": p.heroTo,
    "primary-rgb": rgb(p.primary),
    "gold-rgb": rgb(p.gold),
  };
}

const config: Config = {
  darkMode: "class",
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        bg: "var(--bg)",
        surface: "var(--surface)",
        text: "var(--text)",
        primary: "var(--primary)",
        "primary-strong": "var(--primary-strong)",
        gold: "var(--gold)",
        border: "var(--border)",
        muted: "var(--muted)",
        "hero-from": "var(--hero-from)",
        "hero-to": "var(--hero-to)",
        // Semantic statuses (WCAG AA checked pairs on both themes)
        success: "#15803D",
        "success-strong": "#166534",
        warning: "#B45309",
        danger: "#B91C1C",
        info: "#1D4ED8",
      },
      fontFamily: {
        sans: ['"IBM Plex Sans Arabic"', "Inter", "system-ui", "sans-serif"],
        heading: ['"Cairo"', '"Sora"', "system-ui", "sans-serif"],
      },
      borderRadius: {
        card: "1rem",
        pill: "999px",
      },
      boxShadow: {
        card: "0 1px 2px rgba(26,21,35,0.06), 0 8px 24px rgba(26,21,35,0.08)",
        signature: "0 12px 40px rgba(var(--primary-rgb), 0.35)",
      },
      transitionDuration: {
        fast: "150ms",
        base: "300ms",
      },
    },
  },
  plugins: [
    function ({ addBase }: { addBase: (css: Record<string, unknown>) => void }) {
      addBase({
        ":root": vars(light),
        ".dark": vars(dark),
      });
    },
  ],
};

export default config;
