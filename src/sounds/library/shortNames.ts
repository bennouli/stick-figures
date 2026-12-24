/** The names at the end of these paths, with as many of their folders as it takes to tell them apart. */
export function shortNames(paths: string[]): string[] {
  const names = new Map<string, string>()
  for (const count of [1, 2, 3]) {
    const short = paths.map((path) => path.split('/').slice(-count).join('/'))
    const times = new Map<string, number>()
    for (const name of short) times.set(name, (times.get(name) ?? 0) + 1)
    for (const [index, name] of short.entries()) if (times.get(name) === 1 && !names.has(paths[index])) names.set(paths[index], name)
  }
  return paths.map((path) => names.get(path) ?? path)
}
