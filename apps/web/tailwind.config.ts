/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,ts,jsx,tsx}"],
  theme: {
    extend: {
      fontFamily: {
        serif: ['"Playfair Display"', "Georgia", "serif"],
        sans: ['"Source Sans 3"', "system-ui", "sans-serif"],
      },
      colors: {
        deep: "#1e3a5f",
        shallow: "#6b8cae",
        break: "#a8c686",
        meeting: "#c9a66b",
        buffer: "#b8b8b8",
      },
    },
  },
  plugins: [],
};
