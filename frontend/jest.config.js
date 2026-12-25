const nextJest = require("next/jest.js");

const createJestConfig = nextJest({ dir: "./" });

const jestConfig = createJestConfig({
  setupFilesAfterEnv: ["<rootDir>/jest.setup.ts"],
  testEnvironment: "jest-environment-jsdom",
  moduleNameMapper: {
    "^server-only$": "<rootDir>/src/test/leer.ts",
    "^@/(.*)$": "<rootDir>/src/$1",
  },
  collectCoverageFrom: ["src/**/*.{ts,tsx}", "!src/test/**", "!src/**/*.d.ts"],
});

// Diese Pakete gibt es nur als ES-Module, Jest muss sie selbst übersetzen
const ESM = ["next-intl", "use-intl", "intl-messageformat", "@formatjs", "icu-minify"];

module.exports = async () => ({
  ...(await jestConfig()),
  transformIgnorePatterns: [`/node_modules/(?!(${ESM.join("|")})/)`, "^.+\\.module\\.(css|sass|scss)$"],
});
