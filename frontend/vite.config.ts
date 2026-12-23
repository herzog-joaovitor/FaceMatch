/// <reference types="vitest/config" />
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [react()],
  server: {
    // In development, forward API calls to the local backend (`facematch serve`).
    proxy: { "/api": "http://127.0.0.1:8000" },
  },
  test: {
    // The tests expect no API address, but Cloudflare Pages sets one.
    env: { VITE_API_URL: "" },
    environment: "jsdom",
    setupFiles: ["./src/test-setup.ts"],
  },
});
