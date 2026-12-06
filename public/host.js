// Share the launcher's initial metadata between UI features and host monitoring.
export const desktopInfo = fetch('/app-info.json')
  .then((response) => (response.ok ? response.json() : null))
  .catch(() => null);
