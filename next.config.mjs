const backend = process.env.RENDER_API_ORIGIN;
if (backend) {
  const url = new URL(backend);
  if (url.origin !== backend || url.protocol !== "https:" ||
      !url.hostname.endsWith(".onrender.com") || process.env.RENDER === "true")
    throw Error("Set RENDER_API_ORIGIN only on the frontend to the HTTPS Render service origin");
}

export default {
  serverExternalPackages: ["@libsql/client", "libsql"],
  poweredByHeader: false,
  async rewrites() {
    return {
      beforeFiles: backend ? ["/api", "/healthz"].map(source => ({ source, destination: backend + source })) : [],
    };
  },
};
