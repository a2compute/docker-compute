import js from "@eslint/js";
import globals from "globals";
import tseslint from "typescript-eslint";
import pluginVue from "eslint-plugin-vue";

export default [
  {
    ignores: [
      "**/node_modules/**",
      "**/dist/**",
      "api/data/**",
      "api/uploads/**",
      "ui/public/**",
      "scripts/**",
    ],
  },

  // Base JS recommended rules
  js.configs.recommended,

  // Backend TypeScript (api/)
  ...tseslint.configs.recommended.map((cfg) => ({
    ...cfg,
    files: ["api/**/*.ts"],
  })),
  {
    files: ["api/**/*.ts"],
    languageOptions: {
      globals: {
        ...globals.node,
      },
    },
    rules: {
      "@typescript-eslint/no-explicit-any": "error",
      "@typescript-eslint/no-unused-vars": [
        "error",
        {
          argsIgnorePattern: "^_",
          varsIgnorePattern: "^_",
          caughtErrorsIgnorePattern: "^_",
        },
      ],
      "no-empty": ["error", { allowEmptyCatch: true }],
      "prefer-const": "error",
      "no-var": "error",
      eqeqeq: ["error", "always", { null: "ignore" }],
    },
  },

  // CommonJS Node packages (core/, cli/, tests)
  {
    files: ["core/**/*.js", "cli/**/*.js", "api/test/**/*.js"],
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: "commonjs",
      globals: {
        ...globals.node,
      },
    },
    rules: {
      "no-unused-vars": [
        "error",
        {
          argsIgnorePattern: "^_",
          varsIgnorePattern: "^_",
          caughtErrorsIgnorePattern: "^_",
        },
      ],
      "no-empty": ["error", { allowEmptyCatch: true }],
      "prefer-const": "error",
      "no-var": "error",
      eqeqeq: ["error", "always", { null: "ignore" }],
    },
  },

  // Frontend Vue & ESM modules (ui/src/)
  ...pluginVue.configs["flat/essential"].map((cfg) => ({
    ...cfg,
    files: ["ui/src/**/*.vue"],
  })),
  {
    files: ["ui/src/**/*.vue"],
    rules: {
      "vue/multi-word-component-names": "off",
      "vue/no-mutating-props": "warn",
    },
  },
  {
    files: ["ui/src/**/*.{js,vue}", "ui/test/**/*.mjs"],
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: "module",
      globals: {
        ...globals.browser,
        ...globals.node,
      },
    },
    rules: {
      "no-unused-vars": [
        "error",
        {
          argsIgnorePattern: "^_",
          varsIgnorePattern: "^_",
          caughtErrorsIgnorePattern: "^_",
        },
      ],
      "no-empty": ["error", { allowEmptyCatch: true }],
      "prefer-const": "error",
      "no-var": "error",
      eqeqeq: ["error", "always", { null: "ignore" }],
    },
  },
];
