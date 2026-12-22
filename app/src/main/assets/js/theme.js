import { sunIcon, moonIcon } from './utils.js';

export function setTheme(theme, dom) {
    document.documentElement.setAttribute('data-theme', theme);
    localStorage.setItem('theme', theme);
    dom.themeSwitcher.innerHTML = theme === 'dark' ? sunIcon : moonIcon;
    dom.themeSwitcher.setAttribute('aria-label', theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme');

    if (window.Android && typeof window.Android.setSystemUITheme === 'function') {
        window.Android.setSystemUITheme(theme);
    }

    document.querySelector('meta[name="theme-color"]').setAttribute('content', theme === 'dark' ? '#101111' : '#f2f1ec');
}
