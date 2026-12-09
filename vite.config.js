import { defineConfig } from "vite";
import { resolve } from "node:path";

export default defineConfig({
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
        admin: resolve(process.cwd(), "www/admin.html"),
        privacy: resolve(process.cwd(), "www/privacy.html"),
        examguard: resolve(process.cwd(), "www/examguard.html"),
        examguardActivities: resolve(process.cwd(), "www/examguard-activities.html"),
        examguardLive: resolve(process.cwd(), "www/examguard-live.html"),
        institution: resolve(process.cwd(), "www/institution.html")
      }
    }
  }
});
