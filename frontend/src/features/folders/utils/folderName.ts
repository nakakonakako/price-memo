/** Sort by an explicitly stored reading when present, otherwise by the name. */
export function folderSortKey(name: string, reading?: string | null): string {
  return reading?.trim() || name
}

/** Searchable folder text includes the literal name and explicit reading. */
export function folderSearchText(name: string, reading?: string | null): string {
  const normalizedReading = reading?.trim()
  return normalizedReading ? `${name} ${normalizedReading}` : name
}
