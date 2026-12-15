import type { Config } from "tailwindcss";

const config: Config = {
  darkMode: "class",
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        navy: {
          950: "#071022",
          900: "#0B162C",
          800: "#112240",
          700: "#1B335B",
          600: "#28487D",
        },
        porcelain: {
          50: "rgb(var(--cv-porcelain-50) / <alpha-value>)",
          100: "rgb(var(--cv-porcelain-100) / <alpha-value>)",
          200: "rgb(var(--cv-porcelain-200) / <alpha-value>)",
        },
        electric: {
          50: "#EFF6FF",
          100: "#DBEAFE",
          500: "#2563EB",
          600: "#1D4ED8",
          700: "#1E40AF",
        },
        vault: {
          border: "rgb(var(--cv-vault-border) / <alpha-value>)",
          muted: "rgb(var(--cv-vault-muted) / <alpha-value>)",
          ink: "rgb(var(--cv-vault-ink) / <alpha-value>)",
          body: "rgb(var(--cv-vault-body) / <alpha-value>)",
        },
        philpzo: {
          burgundy: "#55263A",
          "burgundy-dark": "#3E1B2A",
          gold: "#D6A84B",
          "gold-soft": "#F6EBD0",
          ivory: "rgb(var(--cv-philpzo-ivory) / <alpha-value>)",
          "ivory-light": "rgb(var(--cv-philpzo-ivory-light) / <alpha-value>)",
          charcoal: "#34302D",
        },
      },
      fontFamily: {
        sans: [
          "Inter",
          "-apple-system",
          "BlinkMacSystemFont",
          "Segoe UI",
          "Roboto",
          "sans-serif",
        ],
        mono: [
          "JetBrains Mono",
          "ui-monospace",
          "SFMono-Regular",
          "Menlo",
          "monospace",
        ],
      },
      boxShadow: {
        subtle: "0 1px 2px 0 rgba(11, 22, 44, 0.04)",
        card: "0 1px 3px 0 rgba(11, 22, 44, 0.05), 0 1px 2px -1px rgba(11, 22, 44, 0.04)",
        elevated: "0 10px 25px -5px rgba(11, 22, 44, 0.08), 0 4px 10px -6px rgba(11, 22, 44, 0.04)",
      },
    },
  },
  plugins: [],
};

export default config;
