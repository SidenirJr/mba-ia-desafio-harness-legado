import js from '@eslint/js'
import tseslint from 'typescript-eslint'

// G2: sem variável/import sem uso e sem `any` explícito. Nada é ignorado em src.
export default tseslint.config(
  js.configs.recommended,
  tseslint.configs.recommended,
  {
    rules: {
      '@typescript-eslint/no-unused-vars': 'error',
      '@typescript-eslint/no-explicit-any': 'error',
    },
  },
)
