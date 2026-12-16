import { expect, test } from "bun:test";
import { build } from "astro";
import { mkdtemp, mkdir, readFile, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { parse } from "node-html-parser";
import siteConfig from "../astro.config";

// The review page deliberately remains accessible and noindex. Only its sitemap
// membership changes; similarly named public pages must remain discoverable.
for (const trailingSlash of ["never", "always"] as const) {
  test(`generated XML excludes review with trailingSlash=${trailingSlash}`, async () => {
    const root = await mkdtemp(join(tmpdir(), "rentier-sitemap-"));
    try {
      await symlink(fileURLToPath(new URL("../node_modules/", import.meta.url)), join(root, "node_modules"), "dir");
      const routes = [
        "index", "vibe-coding/index", "vibe-coding/review",
        "vibe-coding/reviews", "blog/review", "test-avif",
        "wizard-links", "go/example", "medium-import/example",
      ];
      for (const route of routes) {
        const file = join(root, "src/pages", `${route}.astro`);
        await mkdir(join(file, ".."), { recursive: true });
        await writeFile(file, "<!doctype html><html><head><title>Fixture</title></head><body>Fixture</body></html>");
      }
      const integration = siteConfig.integrations?.find(
        (item) => item && "name" in item && item.name === "@astrojs/sitemap",
      );
      if (!integration) throw new Error("Missing production sitemap integration");
      await build({
        root,
        cacheDir: join(root, ".cache"),
        configFile: false,
        site: siteConfig.site,
        trailingSlash,
        integrations: [integration],
        logLevel: "silent",
      });
      const xml = await readFile(join(root, "dist/sitemap-0.xml"), "utf8");
      const locations = parse(xml).querySelectorAll("loc").map((node) => node.textContent);
      const suffix = trailingSlash === "always" ? "/" : "";
      expect(locations.sort()).toEqual([
        `https://rentierdigital.xyz${suffix}`,
        `https://rentierdigital.xyz/blog/review${suffix}`,
        `https://rentierdigital.xyz/vibe-coding${suffix}`,
        `https://rentierdigital.xyz/vibe-coding/reviews${suffix}`,
      ]);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  }, 30_000);
}
