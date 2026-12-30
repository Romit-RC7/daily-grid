import { createLogger, defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// Vite's default proxy error logger can include the full failing URL, including
// OAuth callback query parameters. Replace its proxy diagnostics rather than
// sending the raw URL or underlying error object to the terminal.
const logger = createLogger();
const originalError = logger.error.bind(logger);
logger.error = (message, options) => {
  if (
    /\b(?:http proxy error|ws proxy error|ws proxy socket error)\b/i.test(
      message,
    )
  ) {
    originalError(
      "[ERROR] API_PROXY | Request to backend failed. Check that the backend is running on port 3001.",
      { timestamp: true },
    );
    return;
  }
  originalError(message, options);
};

export default defineConfig({
  plugins: [react()],
  customLogger: logger,
  server: {
    port: 5173,
    strictPort: true,
    proxy: { "/api": { target: "http://localhost:3001", changeOrigin: false } },
  },
});
