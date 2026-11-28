import tseslint from '@typescript-eslint/eslint-plugin';
import tsparser from '@typescript-eslint/parser';

const baseRules = {
  '@typescript-eslint/no-explicit-any': 'error',
  '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_' }],
  '@typescript-eslint/consistent-type-imports': 'error',
  'no-console': ['warn', { allow: ['warn', 'error'] }],
  eqeqeq: ['error', 'always'],
  'prefer-const': 'error',
};

export default [
  {
    ignores: [
      'dist/**',
      'coverage/**',
      'node_modules/**',
      'playwright-report/**',
      'test-results/**',
      '.husky/**',
      'src/sw.ts',
    ],
  },
  {
    files: ['**/*.ts'],
    languageOptions: {
      parser: tsparser,
      parserOptions: {
        ecmaVersion: 2022,
        sourceType: 'module',
      },
    },
    plugins: {
      '@typescript-eslint': tseslint,
    },
    rules: baseRules,
  },
  {
    files: ['src/domain/**/*.ts'],
    rules: {
      ...baseRules,
      'no-restricted-syntax': [
        'error',
        {
          selector:
            'ImportExpression[source.value=/(application|infrastructure|presentation)\\//]',
          message:
            'Domain layer cannot load application, infrastructure or presentation.',
        },
        {
          selector: "ImportExpression[source.type!='Literal']",
          message:
            'Dynamic imports must name their module with a plain string.',
        },
        {
          selector:
            "NewExpression[callee.name='URL'] > Literal:first-child[value=/(application|infrastructure|presentation)\\//]",
          message:
            'Domain layer cannot load application, infrastructure or presentation.',
        },
      ],
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: [
                '**/application/**',
                '**/infrastructure/**',
                '**/presentation/**',
              ],
              message:
                'Domain layer cannot depend on application, infrastructure, or presentation.',
            },
          ],
        },
      ],
    },
  },
  {
    files: ['src/application/**/*.ts'],
    rules: {
      ...baseRules,
      'no-restricted-syntax': [
        'error',
        {
          selector:
            'ImportExpression[source.value=/(infrastructure|presentation)\\//]',
          message:
            'Application layer cannot load infrastructure or presentation.',
        },
        {
          selector: "ImportExpression[source.type!='Literal']",
          message:
            'Dynamic imports must name their module with a plain string.',
        },
        {
          selector:
            "NewExpression[callee.name='URL'] > Literal:first-child[value=/(infrastructure|presentation)\\//]",
          message:
            'Application layer cannot load infrastructure or presentation.',
        },
      ],
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['**/infrastructure/**', '**/presentation/**'],
              message:
                'Application layer cannot depend on infrastructure or presentation.',
            },
          ],
        },
      ],
    },
  },
  {
    files: ['src/presentation/**/*.ts'],
    rules: {
      ...baseRules,
      'no-restricted-syntax': [
        'error',
        {
          selector: 'ImportExpression[source.value=/infrastructure\\//]',
          message:
            'Presentation receives adapters through AppDeps; only src/main.ts may load infrastructure.',
        },
        {
          selector: "ImportExpression[source.type!='Literal']",
          message:
            'Dynamic imports must name their module with a plain string.',
        },
        {
          selector:
            "NewExpression[callee.name='URL'] > Literal:first-child[value=/infrastructure\\//]",
          message:
            'Presentation receives adapters through AppDeps; only src/main.ts may load infrastructure.',
        },
      ],
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['**/infrastructure/**'],
              message:
                'Presentation receives adapters through AppDeps; only src/main.ts may import infrastructure.',
            },
          ],
        },
      ],
    },
  },
  {
    files: ['src/infrastructure/**/*.ts'],
    rules: {
      ...baseRules,
      'no-restricted-syntax': [
        'error',
        {
          selector: 'ImportExpression[source.value=/presentation\\/(?!ports)/]',
          message:
            'Infrastructure may implement presentation ports, nothing else from presentation.',
        },
        {
          selector: "ImportExpression[source.type!='Literal']",
          message:
            'Dynamic imports must name their module with a plain string.',
        },
        {
          selector:
            "NewExpression[callee.name='URL'] > Literal:first-child[value=/presentation\\/(?!ports)/]",
          message:
            'Infrastructure may implement presentation ports, nothing else from presentation.',
        },
      ],
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['**/presentation/**', '!**/presentation/ports'],
              message:
                'Infrastructure may implement presentation ports, nothing else from presentation.',
            },
          ],
        },
      ],
    },
  },
  {
    files: ['src/domain/**/*.ts', 'src/application/**/*.ts'],
    ignores: ['**/*.test.ts'],
    rules: {
      'no-restricted-globals': [
        'error',
        ...[
          'document',
          'window',
          'indexedDB',
          'navigator',
          'fetch',
          'localStorage',
          'sessionStorage',
          'crypto',
          'globalThis',
          'self',
        ].map((name) => ({
          name,
          message: 'Browser globals belong in infrastructure or presentation.',
        })),
      ],
    },
  },
];
