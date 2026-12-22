import js from "@eslint/js";
import prettier from "eslint-config-prettier";
import { createTypeScriptImportResolver } from "eslint-import-resolver-typescript";
import { importX } from "eslint-plugin-import-x";
import { defineConfig, globalIgnores } from "eslint/config";
import tseslint from "typescript-eslint";

const nondeterministic = "Core must stay deterministic: use rng.ts and state.time.";

/** Functions of `Math` whose result the language does not fix to the last bit. */
const NOT_PORTABLE =
  "sin cos tan asin acos atan atan2 sinh cosh tanh hypot exp expm1 log log2 log10 log1p pow cbrt".split(
    " ",
  );

export default defineConfig(
  globalIgnores([
    "**/dist/**",
    "**/dist-e2e/**",
    "apps/api/src/generated/**",
    "docs/**",
    ".claude/**",
    "**/playwright-report/**",
    "**/test-results/**",
  ]),
  js.configs.recommended,
  {
    files: ["**/*.ts"],
    extends: [tseslint.configs.strictTypeChecked],
    plugins: { "import-x": importX },
    languageOptions: {
      parserOptions: {
        projectService: { allowDefaultProject: ["vitest.config.ts"] },
        tsconfigRootDir: import.meta.dirname,
      },
    },
    settings: { "import-x/resolver-next": [createTypeScriptImportResolver()] },
    rules: {
      "import-x/no-cycle": "error",
      "@typescript-eslint/consistent-type-imports": "error",
      "@typescript-eslint/restrict-template-expressions": ["error", { allowNumber: true }],
    },
  },
  {
    // NestJS modules are often nothing but their decorator.
    files: ["apps/api/**/*.ts"],
    rules: {
      "@typescript-eslint/no-extraneous-class": ["error", { allowWithDecorator: true }],
      "@typescript-eslint/no-unsafe-class-instance-assignment": "off",
    },
  },
  {
    files: ["packages/core/src/**/*.ts"],
    ignores: ["**/*.test.ts"],
    rules: {
      "no-restricted-properties": [
        "error",
        { object: "Math", property: "random", message: nondeterministic },
        ...NOT_PORTABLE.map((property) => ({
          ...{ object: "Math", property },
          message: "Differs between browsers in the last bits: use math.ts.",
        })),
      ],
      "no-restricted-globals": [
        "error",
        ...[
          "Date",
          "performance",
          "crypto",
          "setTimeout",
          "setInterval",
          "window",
          "document",
          "process",
          "console",
        ].map((name) => ({ name, message: nondeterministic })),
      ],
      "no-restricted-imports": ["error", { patterns: ["node:*", "@tank/*"] }],
    },
  },
  prettier,
);
