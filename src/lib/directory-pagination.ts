export const DIRECTORY_PAGE_SIZE = 24;

export function parseDirectoryPage(value: string | null | undefined) {
  if (!value || !/^\d+$/.test(value)) return 1;
  const page = Number(value);
  return Number.isSafeInteger(page) && page > 0 ? page : 1;
}

export function directoryPageCount(total: number) {
  return Math.max(1, Math.ceil(total / DIRECTORY_PAGE_SIZE));
}
