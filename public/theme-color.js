document.querySelector('meta[name="theme-color"]').content = getComputedStyle(
  document.documentElement,
)
  .getPropertyValue('--page')
  .trim();
