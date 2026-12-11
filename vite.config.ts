import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
export default defineConfig({
  plugins: [react(), tailwindcss()],
  build: {
    // Split the big vendors out of the single 1 MB chunk so the browser can
    // cache them separately and the first load only fetches what the
    // homepage shell needs. Route pages are lazy-loaded in App.tsx, so
    // their code lands in per-route chunks instead of the initial bundle.
    rollupOptions: {
      output: {
        manualChunks: {
          "react-vendor": ["react", "react-dom", "react-router-dom"],
          supabase: ["@supabase/supabase-js"],
          motion: ["framer-motion"],
          icons: ["lucide-react"],
        },
      },
    },
  },
});
