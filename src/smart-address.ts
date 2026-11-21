export type SmartAddressKind = "search" | "url";

export type SmartAddress = {
  kind: SmartAddressKind;
  url: string;
};

function createSearchAddress(query: string): SmartAddress {
  const searchUrl = new URL("https://www.google.com/search");
  searchUrl.searchParams.set("q", query);
  return { kind: "search", url: searchUrl.toString() };
}

function isLocalHost(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/\.$/, "");
  if (host === "localhost" || host.endsWith(".localhost")) return true;
  const ipv4Parts = host.split(".");
  return (ipv4Parts.length === 4
    && ipv4Parts.every(part => /^\d{1,3}$/.test(part) && Number(part) <= 255)
    && Number(ipv4Parts[0]) === 127)
    || host === "[::1]";
}

function isIpAddress(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/\.$/, "");
  if (host.startsWith("[") && host.endsWith("]") && host.includes(":")) return true;

  const ipv4Parts = host.split(".");
  return ipv4Parts.length === 4
    && ipv4Parts.every(part => /^\d{1,3}$/.test(part) && Number(part) <= 255);
}

function isDomainHost(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/\.$/, "");
  const labels = host.split(".");
  if (labels.length < 2) return false;
  if (!labels.every(label =>
    label.length > 0
    && label.length <= 63
    && /^[a-z\d](?:[a-z\d-]*[a-z\d])?$/i.test(label)
  )) {
    return false;
  }

  const topLevelDomain = labels[labels.length - 1];
  return /^[a-z]{2,63}$/i.test(topLevelDomain)
    || /^xn--[a-z\d-]{2,59}$/i.test(topLevelDomain);
}

export function resolveSmartAddress(value: string): SmartAddress | null {
  const input = value.trim();
  if (!input) return null;

  if (/^https?:/i.test(input)) {
    try {
      const url = new URL(input);
      if (["http:", "https:"].includes(url.protocol) && url.hostname) {
        return { kind: "url", url: url.toString() };
      }
    } catch {
      return null;
    }
    return null;
  }

  if (/^(?:file|javascript|data|tauri|asset|ftp|mailto|tel):/i.test(input)) {
    return null;
  }
  if (/^[a-z][a-z\d+.-]*:\/\//i.test(input)) return null;

  let httpsCandidate: URL;
  try {
    httpsCandidate = new URL(`https://${input}`);
  } catch {
    return createSearchAddress(input);
  }

  const hostname = httpsCandidate.hostname;
  if (!isLocalHost(hostname) && !isIpAddress(hostname) && !isDomainHost(hostname)) {
    return createSearchAddress(input);
  }

  const protocol = isLocalHost(hostname) ? "http:" : "https:";
  httpsCandidate.protocol = protocol;
  return { kind: "url", url: httpsCandidate.toString() };
}
