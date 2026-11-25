import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./src/**/*.{js,ts,jsx,tsx,mdx}"],
  theme: {
    extend: {
      colors: {
        ink: "#14211d",
        mint: "#bdf3d5",
        canvas: "#f5f7f5",
      },
    },
  },
  plugins: [],
};

export default config;
