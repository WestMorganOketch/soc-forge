import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./src/**/*.{js,ts,jsx,tsx,mdx}"],
  theme: {
    extend: {
      colors: {
        forge: {
          base: "#080d13",
          panel: "#111a22",
          line: "#24323e",
          mint: "#66e3b4",
          muted: "#91a4b4",
          learner: "#a3ff12",
          facilitator: "#43e5ed",
          admin: "#ffbf5b",
        },
      },
    },
  },
  plugins: [],
};

export default config;
