export async function formatMailHTML(source: string) {
  if (!source.trim()) return source
  const [{ format }, html] = await Promise.all([
    import('prettier/standalone'),
    import('prettier/plugins/html')
  ])
  return format(source, { parser: 'html', plugins: [html], tabWidth: 2, printWidth: 100 })
}
