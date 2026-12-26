/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,jsx}"],
  // Bootstrap already provides a CSS reset for pages not yet migrated;
  // disabling Tailwind's preflight avoids it stomping on untouched pages.
  corePlugins: {
    preflight: false,
  },
  theme: {
    extend: {
      colors: {
        ink: {
          950: "#0a0e1a",
          900: "#0d1324",
          850: "#111830",
          800: "#161f3b",
          700: "#1f2a4a",
          600: "#2b3a63",
          500: "#3d4f7d",
        },
        accent: {
          DEFAULT: "#7c5cff",
          50: "#f3f0ff",
          400: "#9b82ff",
          500: "#7c5cff",
          600: "#6440e6",
          700: "#4f2fc2",
        },
        gold: {
          DEFAULT: "#f6c344",
          400: "#f9d668",
          500: "#f6c344",
          600: "#dba82a",
        },
        win: {
          DEFAULT: "#22c55e",
          500: "#22c55e",
        },
        lose: {
          DEFAULT: "#f0485a",
          500: "#f0485a",
        },
      },
      fontFamily: {
        sans: [
          "Inter",
          "system-ui",
          "Avenir",
          "Helvetica",
          "Arial",
          "sans-serif",
        ],
      },
      boxShadow: {
        card: "0 4px 24px -4px rgba(0,0,0,0.35)",
        glow: "0 0 0 1px rgba(124,92,255,0.4), 0 0 20px rgba(124,92,255,0.25)",
      },
      borderRadius: {
        xl2: "1rem",
      },
    },
  },
  plugins: [],
};
