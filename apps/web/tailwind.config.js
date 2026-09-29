/** @type {import('tailwindcss').Config} */
module.exports = {
  content: [
    "./app/**/*.{js,ts,jsx,tsx,mdx}",
    "./components/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        brand: {
          green: "#00A63C",
          "green-hover": "#008f33",
          "green-light": "#E5F7ED",
          "green-border": "#86EFAC",
        },
        surface: {
          DEFAULT: "#FFFFFF",
          input: "#F5F7F6",
          hover: "#F9FAFB",
          active: "#E5F7ED",
        },
        content: {
          primary: "#202124",
          secondary: "#6B7280",
          muted: "#9CA3AF",
        },
        border: {
          subtle: "#E5E7EB",
          light: "#F3F4F6",
        },
        badge: {
          scheduledBg: "#FFEDD5",
          scheduledText: "#C2410C",
          sentBg: "#F3F4F6",
          sentText: "#4B5563",
          failedBg: "#FEE2E2",
          failedText: "#B91C1C",
        }
      },
      width: {
        sidebar: "180px",
      }
    },
  },
  plugins: [],
}
