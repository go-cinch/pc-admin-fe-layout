/** Odd-indexed segments are literal, case-insensitive matches. */
export function searchMatchParts(label: string, query: string): string[] {
  if (!query) return [label];
  const escaped = query.replace(/[.*+?^{}$()|[\]\\]/g, "\\$&");
  return label.split(new RegExp("(" + escaped + ")", "iu"));
}
