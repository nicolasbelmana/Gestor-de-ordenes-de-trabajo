const localHosts = new Set(["localhost", "127.0.0.1", "::1"]);

export function resolveAssetUrl(url: string): string {
  if (!url) return url;

  if (url.startsWith("/uploads/")) {
    if (import.meta.env.DEV) return url;
    const apiUrl = import.meta.env.VITE_API_URL ?? import.meta.env.VITE_API_BASE_URL;
    if (apiUrl && /^https?:\/\//i.test(apiUrl)) {
      return `${new URL(apiUrl).origin}${url}`;
    }
    return url;
  }

  if (/^(blob:|data:)/i.test(url)) return url;

  try {
    const origin = typeof window === "undefined" ? "http://localhost" : window.location.origin;
    const asset = new URL(url, origin);
    if (import.meta.env.DEV && localHosts.has(asset.hostname) && asset.pathname.startsWith("/uploads/")) {
      return `${asset.pathname}${asset.search}${asset.hash}`;
    }
  } catch {
    return url;
  }

  return url;
}
