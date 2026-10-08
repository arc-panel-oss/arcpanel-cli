import tseslint from 'typescript-eslint';
export default tseslint.config(
  { ignores: ['dist/**', 'artifacts/**', 'vendor/**'] },
  ...tseslint.configs.recommended,
  { rules: { '@typescript-eslint/no-explicit-any': 'off' } },
);
