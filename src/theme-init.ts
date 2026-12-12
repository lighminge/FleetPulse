try {
  const stored = localStorage.getItem('color-scheme');
  const meta = document.querySelector('meta[name="color-scheme"]');
  if (meta) {
    meta.setAttribute(
      'content',
      stored === 'light' || stored === 'dark' ? stored : 'light dark'
    );
  }
} catch {
  // Ignore storage restrictions
}
