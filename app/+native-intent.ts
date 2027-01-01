// A shared link keeps the schedule after the "#", so that opening it in a
// browser never sends the schedule to our web server. The import screen reads
// it from the query, so move it there. coursebell:// links, from the web page
// and from older versions, go the same way: expo-router decodes their query
// twice, which breaks any schedule whose base64 contains a "+".
// Some services add their own query to a web link; it's dropped.
const SHARED_LINK = /^(?:https:\/\/coursebell\.app\/import\/?(?:\?[^#]*)?#|coursebell:\/\/import\/?\?)(.+)$/;

export function redirectSystemPath({ path }: { path: string; initial: boolean }): string {
  const data = SHARED_LINK.exec(path)?.[1];
  return data ? `/import?${data}` : path;
}
