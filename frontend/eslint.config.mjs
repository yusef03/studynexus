import next from "eslint-config-next/core-web-vitals";

const config = [{ ignores: [".next/**", "coverage/**", "next-env.d.ts"] }, ...next];

export default config;
