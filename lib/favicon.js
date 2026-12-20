// Client-safe helper: derive a platform favicon from a result URL, so every
// "network" row has a visual even when the connector has no profile photo.
export function faviconFor(url) {
  try {
    const h = new URL(url).hostname;
    return `https://icons.duckduckgo.com/ip3/${h}.ico`;
  } catch {
    return null;
  }
}
