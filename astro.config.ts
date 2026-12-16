import { defineConfig } from "astro/config";
import tailwindcss from "@tailwindcss/vite";
import { rentierTrackedAffiliateIntegration } from "./scripts/affiliate/integration";
import sitemap from "@astrojs/sitemap";

export default defineConfig({
  site: "https://rentierdigital.xyz",
  trailingSlash: "never",
  compressHTML: true,
  experimental: {
    incrementalBuild: true,
  },
  build: {
    inlineStylesheets: "auto",
  },
  integrations: [
    rentierTrackedAffiliateIntegration(),
    sitemap({
      filter: (page) =>
        !page.includes("/test-avif") &&
        !page.includes("/wizard-links") &&
        !page.includes("/go/") &&
        !page.includes("/medium-import/") &&
        !/^\/vibe-coding\/review\/?$/.test(new URL(page).pathname),
    }),
  ],
  vite: {
    plugins: [tailwindcss()],
  },
});
