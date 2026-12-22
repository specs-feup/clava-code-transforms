import tsParser from "@typescript-eslint/parser";

const correctnessRules = {
  "constructor-super": "error",
  "for-direction": "error",
  "getter-return": "error",
  "no-async-promise-executor": "error",
  "no-class-assign": "error",
  "no-cond-assign": "error",
  "no-const-assign": "error",
  "no-debugger": "error",
  "no-dupe-args": "error",
  "no-dupe-class-members": "error",
  "no-dupe-else-if": "error",
  "no-dupe-keys": "error",
  "no-duplicate-case": "error",
  "no-ex-assign": "error",
  "no-import-assign": "error",
  "no-unreachable": "error",
  "no-unsafe-finally": "error",
  "use-isnan": "error",
  "valid-typeof": "error",
};

export default [
  {
    ignores: [
      "node_modules/**",
      "dist/**",
      "docs/generated/**",
      "woven_code/**",
      "coverage/**",
      ".tsupgrader/**",
    ],
  },
  {
    files: ["**/*.js"],
    rules: correctnessRules,
  },
  {
    files: ["**/*.ts"],
    languageOptions: { parser: tsParser },
    rules: correctnessRules,
  },
];
