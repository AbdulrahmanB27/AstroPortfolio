import reactHooks from 'eslint-plugin-react-hooks'
import tseslint from 'typescript-eslint'

const only = (...names) => Object.fromEntries(names.map((name) => [name, 'error']))

// Rules that find faults, and no others: how the code looks is not their business, and what TypeScript already
// refuses (names that do not exist, wrong types) is left to it.
const faults = only(
  'for-direction',
  'no-async-promise-executor',
  'no-compare-neg-zero',
  'no-cond-assign',
  'no-constant-binary-expression',
  'no-debugger',
  'no-dupe-else-if',
  'no-dupe-keys',
  'no-duplicate-case',
  'no-fallthrough',
  'no-loss-of-precision',
  'no-self-assign',
  'no-sparse-arrays',
  'no-template-curly-in-string',
  'no-unreachable',
  'no-unsafe-finally',
  'no-unsafe-negation',
  'no-unsafe-optional-chaining',
  'no-useless-backreference',
  'use-isnan',
  'valid-typeof',
)

export default tseslint.config(
  { ignores: ['.playwright-mcp/', 'dist/', 'dist-qa/', 'public/', 'tasks/', 'tools/blender/_work/'] },
  { files: ['**/*.{js,mjs,ts,tsx}'], languageOptions: { parser: tseslint.parser }, rules: faults },
  {
    files: ['src/**/*.{ts,tsx}', 'tests/**/*.ts'],
    plugins: { '@typescript-eslint': tseslint.plugin, 'react-hooks': reactHooks },
    languageOptions: { parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname } },
    rules: {
      ...only(
        '@typescript-eslint/no-array-delete',
        '@typescript-eslint/no-base-to-string',
        '@typescript-eslint/no-floating-promises',
        '@typescript-eslint/no-for-in-array',
        '@typescript-eslint/no-implied-eval',
        '@typescript-eslint/no-unsafe-enum-comparison',
        '@typescript-eslint/only-throw-error',
        '@typescript-eslint/switch-exhaustiveness-check',
        // The scene is drawn by writing to its objects every frame (src/world/rig.ts), which the plugin's other
        // rules take for a mistake.
        'react-hooks/error-boundaries',
        'react-hooks/exhaustive-deps',
        'react-hooks/purity',
        'react-hooks/rules-of-hooks',
        'react-hooks/set-state-in-render',
        'react-hooks/static-components',
      ),
      // a click or a message may start something that takes a while
      '@typescript-eslint/no-misused-promises': ['error', { checksVoidReturn: false }],
    },
  },
  {
    // The studio counts its imports in a ref and counts on when it closes, so a late one is dropped. The rule
    // takes every ref for an element on the page.
    files: ['src/admin/main.tsx'],
    rules: { 'react-hooks/exhaustive-deps': 'off' },
  },
)
