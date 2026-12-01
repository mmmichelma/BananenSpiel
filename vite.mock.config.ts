// Testbau mit nachgebautem Netz (nur für Mehrspieler-Tests, wird nicht ausgeliefert)
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'path';

export default defineConfig({
  plugins: [react()],
  base: './',
  build: { outDir: 'dist-mock', assetsInlineLimit: 100000000, cssCodeSplit: false, rollupOptions: { output: { inlineDynamicImports: true } } },
  resolve: { alias: { '@supabase/supabase-js': path.resolve(__dirname, 'tests/mock/supabase.ts') } },
});
