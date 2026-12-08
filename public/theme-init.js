(() => {
  let appearance = {};
  try {
    appearance = JSON.parse(localStorage.getItem('priyogpt.appearance.v1')) || {};
  } catch {
    // Device settings still work when storage is unavailable.
  }
  const preference = ['light', 'dark'].includes(appearance.theme)
    ? appearance.theme
    : 'system';
  const root = document.documentElement;
  root.dataset.theme =
    preference === 'system'
      ? matchMedia('(prefers-color-scheme: dark)').matches
        ? 'dark'
        : 'light'
      : preference;
  root.dataset.themePreference = preference;
})();
