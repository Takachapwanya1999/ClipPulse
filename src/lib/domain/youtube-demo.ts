// Reserved test IDs carry a synthetic count. Never substitute these for API failures.
export function simulatedViews(id: string | null) {
  const match = /^CPdemo(\d{5})$/.exec(id ?? "");
  return match ? Number(match[1]) : null;
}

export function isDemoUrl(url: string) {
  return /^https:\/\/youtube\.com\/shorts\/CPdemo[0-9]{5}$/.test(url);
}
