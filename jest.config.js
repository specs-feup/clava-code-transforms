import { weaverConfig } from "@specs-feup/clava/code/WeaverConfiguration.js";

const config = {
  preset: "ts-jest/presets/default-esm",
  transform: {
    '^.+\\.tsx?$': [
      'ts-jest',
      {
        useESM: true,
        tsconfig: 'tsconfig.jest.json',
        diagnostics: { ignoreCodes: [151002] }
      },
    ],
  },
  extensionsToTreatAsEsm: ['.ts'],
  transformIgnorePatterns: [],
  testEnvironment: "@specs-feup/lara/jest/jestEnvironment.js",
  testEnvironmentOptions: {
    weaverConfig,
  },
  workerIdleMemoryLimit: '1GB',
  maxWorkers: 1,
  globalSetup: "@specs-feup/lara/jest/jestGlobalSetup.js",
  globalTeardown: "@specs-feup/lara/jest/jestGlobalTeardown.js",
  setupFiles: ["@specs-feup/lara/jest/setupFiles/sharedJavaModule.js"],
  collectCoverage: false,
  coverageDirectory: "coverage",
  coverageReporters: ["text", "lcov"],
  collectCoverageFrom: ["src/**/*[^.d].(t|j)s"],
  coverageProvider: "v8",
  moduleNameMapper: {
    "(.+)\\.js": "$1",
  }
};

export default config;
