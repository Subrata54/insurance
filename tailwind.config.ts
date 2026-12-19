import type { Config } from "tailwindcss";
export default {
  content: ["./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      // System fonts: nothing to download, nothing extra held in memory
      fontFamily: {
        sans: ["-apple-system", "BlinkMacSystemFont", '"Segoe UI"', "Roboto", '"Helvetica Neue"', "Arial", "sans-serif"],
        mono: ["ui-monospace", "SFMono-Regular", "Menlo", "Consolas", "monospace"],
      },
      colors: {
        brand: { 50: "#fff3ec", 100: "#ffe2d1", 500: "#e5531a", 600: "#c2440f", 700: "#9a360c" },
        canvas: "#eeefe9",
        panel: "#f6f6f2",
        line: "#d6d7ce",
        edge: "#c4c5bc",
      },
    },
  },
  plugins: [],
} satisfies Config;
