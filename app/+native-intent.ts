import { AppState, Platform } from 'react-native';

// A shared link keeps the schedule after the "#", so that opening it in a
// browser never sends the schedule to our web server. The import screen reads
// it from the query, so move it there. coursebell:// links, from the web page
// and from older versions, go the same way: expo-router decodes their query
// twice, which breaks any schedule whose base64 contains a "+".
// Some services add their own query to a web link; it's dropped.
const SHARED_LINK = /^(?:https:\/\/coursebell\.app\/import\/?(?:\?[^#]*)?#|coursebell:\/\/import\/?\?)(.+)$/;

// Android hands a link to a backgrounded app before the app is back on screen,
// and React Native drops an alert raised before then. The import screen is
// blank apart from its alert, so hold the link until the app is active.
function whenActive(): Promise<void> {
  if (Platform.OS !== 'android' || AppState.currentState === 'active') return Promise.resolve();
  return new Promise((resolve) => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state !== 'active') return;
      sub.remove();
      resolve();
    });
  });
}

export function redirectSystemPath({ path, initial }: { path: string; initial: boolean }): string | Promise<string> {
  const data = SHARED_LINK.exec(path)?.[1];
  const route = data ? `/import?${data}` : path;
  return initial ? route : whenActive().then(() => route);
}
