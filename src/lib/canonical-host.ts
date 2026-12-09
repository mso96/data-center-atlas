import { canonicalOrigin } from "./site";

/** wrangler.jsonc `name`. The stable workers.dev host is `<name>.<account>.workers.dev`. */
const WORKER_NAME = "data-center-atlas";

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "::1", "0.0.0.0"]);

/** Hostname from a Host header, without a port. Null when the header is empty. */
export function hostnameFromHostHeader(hostHeader: string | null): string | null {
  if (!hostHeader) return null;
  let host = hostHeader.trim().toLowerCase();
  if (!host) return null;
  if (host.startsWith("[")) {
    const end = host.indexOf("]");
    host = end === -1 ? host.slice(1) : host.slice(1, end);
  } else {
    const colon = host.lastIndexOf(":");
    if (colon > -1 && host.indexOf(":") === colon) host = host.slice(0, colon);
  }
  return host.endsWith(".") ? host.slice(0, -1) : host;
}

/**
 * Local dev (`next dev`, OpenNext preview on localhost, wrangler dev) and Cloudflare
 * version/preview hosts. Those hosts are `<prefix>-<worker>.<account>.workers.dev`,
 * not the stable `<worker>.<account>.workers.dev` name.
 */
export function isLocalOrPreviewHost(hostname: string): boolean {
  if (LOCAL_HOSTS.has(hostname) || hostname.endsWith(".localhost") || hostname.endsWith(".local")) return true;
  if (!hostname.endsWith(".workers.dev")) return false;
  const parts = hostname.split(".");
  return parts.length !== 4 || parts[0] !== WORKER_NAME;
}

/**
 * Absolute URL for a 301, or null when this host should be served as-is.
 * The old workers.dev host keeps its path and query on the custom domain.
 */
export function legacyWorkersDevRedirect(hostHeader: string | null, requestUrl: URL): string | null {
  const hostname = hostnameFromHostHeader(hostHeader);
  if (!hostname || isLocalOrPreviewHost(hostname)) return null;
  const [label, account, workers, tld, extra] = hostname.split(".");
  if (extra !== undefined || label !== WORKER_NAME || !account || workers !== "workers" || tld !== "dev") return null;
  const target = new URL(canonicalOrigin);
  target.pathname = requestUrl.pathname;
  target.search = requestUrl.search;
  return target.toString();
}
