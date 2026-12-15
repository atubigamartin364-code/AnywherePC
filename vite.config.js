import { defineConfig } from "vite";
import { resolve } from "node:path";

export default defineConfig({
  plugins: [{
    name: "anywherepc-global-navigation",
    transformIndexHtml(html) {
      if (html.includes("./src/navigation.js")) return html;
      return html.replace("</body>", '<script type="module" src="./src/navigation.js"></script></body>');
    }
  }],
  envDir: process.cwd(),
  root: "www",
  base: "./",
  build: {
    outDir: "../dist",
    emptyOutDir: true,
    rollupOptions: {
      input: {
        main: resolve(process.cwd(), "www/index.html"),
        register: resolve(process.cwd(), "www/register.html"),
        manual: resolve(process.cwd(), "www/manual.html"),
        recovery: resolve(process.cwd(), "www/recovery.html"),
        relationship: resolve(process.cwd(), "www/relationship.html"),
        office: resolve(process.cwd(), "www/office.html"),
        admin: resolve(process.cwd(), "www/admin.html"),
        downloads: resolve(process.cwd(), "www/downloads.html"),
        privacy: resolve(process.cwd(), "www/privacy.html")
      }
    }
  }
});
