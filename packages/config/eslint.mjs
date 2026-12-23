import js from '@eslint/js';
import jsxA11y from 'eslint-plugin-jsx-a11y';
import reactHooks from 'eslint-plugin-react-hooks';
import security from 'eslint-plugin-security';
import globals from 'globals';
import tseslint from 'typescript-eslint';

const AI_LIBRARIES = {
  regex:
    '^(openai|ai|@ai-sdk/.*|@anthropic-ai/.*|@google/(genai|generative-ai)|@mistralai/.*|cohere-ai|groq-sdk|ollama|replicate|together-ai|@huggingface/.*|@aws-sdk/client-bedrock.*|@azure/openai|langchain|@langchain/.*|llamaindex)(/|$)',
  message:
    'This version has no AI. A provider needs a change request, and sits behind AiGateway (TDB 5.11).',
};
const HTTP_LIBRARIES = {
  regex: '^((node:)?(http|https|http2)|undici|axios|got|ky|node-fetch|superagent)$',
  allowTypeImports: true,
  message: 'Use fetchAllowed from egress.ts, which checks the list of allowed hosts.',
};
const AI_HOSTS =
  'openai\\.com|anthropic\\.com|generativelanguage\\.googleapis|aiplatform\\.googleapis|bedrock|mistral\\.ai|cohere\\.(ai|com)|groq\\.com|huggingface\\.co|openrouter\\.ai';

/** Shared rules for every workspace. Apps add their framework rules on top. */
export default tseslint.config(
  {
    ignores: [
      '**/dist/**',
      '**/.next/**',
      '**/coverage/**',
      '**/storybook-static/**',
      'docs/design/**',
      'apps/web/public/pdf/**',
    ],
  },
  js.configs.recommended,
  security.configs.recommended,
  { languageOptions: { globals: globals.node } },
  {
    files: ['**/*.ts', '**/*.tsx'],
    extends: [tseslint.configs.strictTypeChecked],
    languageOptions: { parserOptions: { projectService: true } },
    rules: {
      '@typescript-eslint/no-extraneous-class': ['error', { allowWithDecorator: true }],
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_', caughtErrors: 'all' },
      ],
      '@typescript-eslint/restrict-template-expressions': ['error', { allowNumber: true }],
    },
  },
  {
    files: ['**/*.tsx'],
    extends: [jsxA11y.flatConfigs.strict, reactHooks.configs.flat.recommended],
    languageOptions: { globals: globals.browser },
  },
  { files: ['apps/web/public/*.js'], languageOptions: { globals: globals.browser } },
  {
    // Flags every typed lookup by key. Strict index checks in TypeScript cover the real risk.
    rules: { 'security/detect-object-injection': 'off' },
  },
  {
    files: ['**/*.ts', '**/*.tsx'],
    rules: {
      '@typescript-eslint/no-restricted-imports': ['error', { patterns: [AI_LIBRARIES] }],
      'no-restricted-syntax': [
        'error',
        {
          selector: `:matches(Literal[value=/${AI_HOSTS}/], TemplateElement[value.raw=/${AI_HOSTS}/])`,
          message: AI_LIBRARIES.message,
        },
      ],
    },
  },
  {
    files: ['apps/api/src/**/*.ts'],
    ignores: ['apps/api/src/egress.ts'],
    rules: {
      'no-restricted-globals': ['error', { name: 'fetch', message: HTTP_LIBRARIES.message }],
      '@typescript-eslint/no-restricted-imports': [
        'error',
        { patterns: [AI_LIBRARIES, HTTP_LIBRARIES] },
      ],
    },
  },
);
