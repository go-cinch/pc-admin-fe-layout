const browserLabels = [
  [/Edg\//, 'Edge'],
  [/Firefox\//, 'Firefox'],
  [/Chrome\//, 'Chrome'],
  [/Safari\//, 'Safari']
] as const;

const systemLabels = [
  [/Android/, 'Android'],
  [/iPhone|iPad/, 'iOS'],
  [/Windows/, 'Windows'],
  [/Macintosh|Mac OS/, 'macOS'],
  [/Linux/, 'Linux']
] as const;

export function clientLabel(agent = '') {
  return [browserLabels, systemLabels]
    .map((options) => options.find(([pattern]) => pattern.test(agent))?.[1])
    .filter(Boolean)
    .join(' / ');
}
