/**
 * 主题与动态强调色工具函数
 */

const HEX_COLOR_PATTERN = /^#?[0-9a-fA-F]{6}$/;

/**
 * 计算十六进制颜色的 WCAG 相对亮度（0-1）
 */
export function getColorLuminance(hex: string): number {
  const normalized = HEX_COLOR_PATTERN.test(hex) ? hex.replace('#', '') : '667eea';
  const r = parseInt(normalized.substring(0, 2), 16) / 255;
  const g = parseInt(normalized.substring(2, 4), 16) / 255;
  const b = parseInt(normalized.substring(4, 6), 16) / 255;

  const [rGamma, gGamma, bGamma] = [r, g, b].map((val) =>
    val <= 0.03928 ? val / 12.92 : Math.pow((val + 0.055) / 1.055, 2.4),
  );

  return 0.2126 * rGamma + 0.7152 * gGamma + 0.0722 * bGamma;
}

/**
 * 根据背景色返回高对比度前景文字颜色
 */
export function getContrastTextColor(backgroundColor: string): string {
  return getColorLuminance(backgroundColor) > 0.44 ? '#111827' : '#ffffff';
}

/**
 * 在 HSL 空间微调颜色明度
 */
export function adjustColorBrightness(hex: string, amount: number): string {
  const normalized = HEX_COLOR_PATTERN.test(hex) ? hex.replace('#', '') : '667eea';
  const r = parseInt(normalized.substring(0, 2), 16) / 255;
  const g = parseInt(normalized.substring(2, 4), 16) / 255;
  const b = parseInt(normalized.substring(4, 6), 16) / 255;

  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  let h = 0;
  let s = 0;
  let l = (max + min) / 2;

  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    switch (max) {
      case r:
        h = ((g - b) / d + (g < b ? 6 : 0)) / 6;
        break;
      case g:
        h = ((b - r) / d + 2) / 6;
        break;
      case b:
        h = ((r - g) / d + 4) / 6;
        break;
    }
  }

  l = Math.max(0, Math.min(1, l + amount));

  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((h * 6) % 2) - 1));
  const m = l - c / 2;

  let rNew = 0;
  let gNew = 0;
  let bNew = 0;
  if (h < 1 / 6) {
    rNew = c;
    gNew = x;
  } else if (h < 2 / 6) {
    rNew = x;
    gNew = c;
  } else if (h < 3 / 6) {
    gNew = c;
    bNew = x;
  } else if (h < 4 / 6) {
    gNew = x;
    bNew = c;
  } else if (h < 5 / 6) {
    rNew = x;
    bNew = c;
  } else {
    rNew = c;
    bNew = x;
  }

  const toHex = (channel: number) =>
    Math.round((channel + m) * 255)
      .toString(16)
      .padStart(2, '0');

  return `#${toHex(rNew)}${toHex(gNew)}${toHex(bNew)}`;
}

/**
 * 将用户设置的主题色同步至全局 CSS 变量
 */
export function applyThemeColorVariables(themeColor?: string): void {
  if (typeof document === 'undefined' || !themeColor || !HEX_COLOR_PATTERN.test(themeColor)) {
    return;
  }

  const normalized = themeColor.startsWith('#') ? themeColor : `#${themeColor}`;
  const luminance = getColorLuminance(normalized);
  const textColor = getContrastTextColor(normalized);
  const hoverColor =
    luminance < 0.12
      ? adjustColorBrightness(normalized, 0.12)
      : adjustColorBrightness(normalized, -0.08);
  const hoverTextColor = getContrastTextColor(hoverColor);

  const raw = normalized.slice(1);
  const r = parseInt(raw.substring(0, 2), 16);
  const g = parseInt(raw.substring(2, 4), 16);
  const b = parseInt(raw.substring(4, 6), 16);

  const rootStyle = document.documentElement.style;
  rootStyle.setProperty('--color-primary', normalized);
  rootStyle.setProperty('--theme-color', normalized);
  rootStyle.setProperty('--color-primary-hover', hoverColor);
  rootStyle.setProperty('--button-primary-bg', normalized);
  rootStyle.setProperty('--button-primary-text', textColor);
  rootStyle.setProperty('--button-primary-hover-bg', hoverColor);
  rootStyle.setProperty('--button-primary-hover-text', hoverTextColor);
  rootStyle.setProperty('--button-shadow', `rgba(${r}, ${g}, ${b}, 0.28)`);
  rootStyle.setProperty('--button-hover-shadow', `rgba(${r}, ${g}, ${b}, 0.38)`);
}

/**
 * 同步初始化主题 - 在 React 渲染前执行，避免主题闪烁
 */
export function initTheme(): void {
  try {
    const getSystemTheme = (): 'light' | 'dark' => {
      if (typeof window !== 'undefined' && window.matchMedia) {
        return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
      }
      return 'light';
    };

    const systemTheme = getSystemTheme();
    document.documentElement.setAttribute('data-theme', systemTheme);

    try {
      const cachedTheme = localStorage.getItem('theme');
      if (cachedTheme !== null) {
        const parsedTheme = JSON.parse(cachedTheme);
        const isDarkMode =
          typeof parsedTheme === 'boolean'
            ? parsedTheme
            : parsedTheme === 'true' || parsedTheme === true;
        document.documentElement.setAttribute('data-theme', isDarkMode ? 'dark' : 'light');
      }
    } catch {
      // localStorage 不可用时保持系统主题
    }
  } catch (error) {
    console.error('Error initializing theme:', error);
    document.documentElement.setAttribute('data-theme', 'light');
  }
}
