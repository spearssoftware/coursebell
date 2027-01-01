// A shared link keeps the schedule after the "#", so that opening it in a
// browser never sends the schedule to our web server. The import screen reads
// it from the query, so move it there.
const SHARED_LINK = /^https:\/\/coursebell\.app\/import\/?#(.+)$/;

export function redirectSystemPath({ path }: { path: string; initial: boolean }): string {
  const data = SHARED_LINK.exec(path)?.[1];
  return data ? `/import?${data}` : path;
}
