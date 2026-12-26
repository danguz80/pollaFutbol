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
        // "ink" now means paper/cream background + pure-black ink, not navy.
        ink: {
          950: "#0b0b0b",
          900: "#141414",
          50: "#fffdf7",
          cream: "#fbf3e3",
          paper: "#fffaf0",
        },
        accent: {
          DEFAULT: "#ffd400",
          50: "#fff9db",
          400: "#ffe066",
          500: "#ffd400",
          600: "#e6bf00",
          700: "#b38f00",
        },
        gold: {
          DEFAULT: "#ffd400",
          400: "#ffe066",
          500: "#ffd400",
          600: "#e6bf00",
        },
        win: {
          DEFAULT: "#5fc12e",
          500: "#5fc12e",
          600: "#469e1c",
        },
        lose: {
          DEFAULT: "#ff4d3d",
          500: "#ff4d3d",
          600: "#e6331f",
        },
        plum: {
          DEFAULT: "#8b5cf6",
          500: "#8b5cf6",
          600: "#7140e0",
        },
        sky: {
          DEFAULT: "#2f6fed",
          500: "#2f6fed",
        },
      },
      fontFamily: {
        sans: [
          "Poppins",
          "system-ui",
          "Avenir",
          "Helvetica",
          "Arial",
          "sans-serif",
        ],
      },
      boxShadow: {
        card: "4px 4px 0 0 #0b0b0b",
        cardSm: "3px 3px 0 0 #0b0b0b",
        glow: "0 0 0 2px #0b0b0b",
      },
      borderRadius: {
        xl2: "1.25rem",
      },
    },
  },
  plugins: [],
};
