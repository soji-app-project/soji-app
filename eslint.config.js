import js from '@eslint/js'
import boundaries from 'eslint-plugin-boundaries'
import prettier from 'eslint-config-prettier'
import vue from 'eslint-plugin-vue'
import globals from 'globals'
import tseslint from 'typescript-eslint'

// レイヤーの依存方向（docs/ARCHITECTURE.md の表と同じ内容をここで強制する）
const LAYERS = [
  { type: 'domain', pattern: 'src/domain/**' },
  { type: 'application', pattern: 'src/application/**' },
  { type: 'contract', pattern: 'src/contract/**' },
  { type: 'gateway', pattern: 'src/gateway/**' },
  { type: 'infra', pattern: 'src/infra/**' },
  { type: 'server', pattern: 'src/server/**' },
  { type: 'ui', pattern: 'src/ui/**' },
  { type: 'testing', pattern: 'src/testing/**' },
]

const ALLOWED = {
  domain: ['domain'],
  application: ['domain', 'application'],
  contract: ['contract'],
  gateway: ['domain', 'application', 'infra', 'gateway'],
  infra: ['application', 'infra'],
  server: ['domain', 'application', 'contract', 'gateway', 'infra', 'server'],
  ui: ['domain', 'contract', 'ui'],
  testing: ['domain', 'application', 'testing'],
}

export default tseslint.config(
  {
    ignores: [
      'dist',
      '.wrangler',
      'node_modules',
      'migrations',
      'playwright-report',
      'test-results',
      'worker-configuration.d.ts',
      '**/*.d.ts',
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  ...vue.configs['flat/recommended'],
  {
    files: ['**/*.vue'],
    languageOptions: { parserOptions: { parser: tseslint.parser } },
  },
  {
    languageOptions: { globals: { ...globals.browser, ...globals.node } },
    rules: {
      '@typescript-eslint/no-explicit-any': 'error',
      '@typescript-eslint/consistent-type-imports': 'error',
      '@typescript-eslint/no-unused-vars': ['error', { varsIgnorePattern: '^_' }],
      'vue/multi-word-component-names': 'off',
      'vue/require-default-prop': 'off',
      'vue/no-v-html': 'error',
    },
  },
  {
    files: ['src/**/*.{ts,vue}'],
    plugins: { boundaries },
    settings: {
      'boundaries/elements': LAYERS,
      'import/resolver': { typescript: { project: './tsconfig.json' } },
    },
    rules: {
      'boundaries/no-unknown-files': 'off',
      'boundaries/dependencies': [
        'error',
        {
          default: 'disallow',
          policies: Object.entries(ALLOWED).map(([from, allow]) => ({
            from: { element: { type: from } },
            allow: allow.map((type) => ({ to: { element: { type } } })),
          })),
        },
      ],
    },
  },
  {
    // テストは対象のレイヤーに加えて、テスト用の部品を使ってよい
    files: ['src/**/*.spec.ts'],
    rules: { 'boundaries/dependencies': 'off' },
  },
  prettier,
)
