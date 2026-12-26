import { useEffect } from 'react';
import { useAppSelector, useAppDispatch } from '../store/hooks';
import { setTheme } from '../store';
import { applyThemeColorVariables } from '../utils/initTheme';

export const useTheme = () => {
  const dispatch = useAppDispatch();
  const themeValue = useAppSelector((state) => state.config.theme);
  const themeColor = useAppSelector((state) => state.config.themeColor);

  // 确保 isDarkMode 始终是布尔值（防止字符串 "true"/"false"）
  const isDarkMode =
    typeof themeValue === 'boolean'
      ? themeValue
      : themeValue === 'true' || themeValue === true;

  useEffect(() => {
    const theme = isDarkMode ? 'dark' : 'light';
    document.documentElement.setAttribute('data-theme', theme);
    document.documentElement.style.colorScheme = theme;
  }, [isDarkMode, themeValue]);

  useEffect(() => {
    if (themeColor) {
      applyThemeColorVariables(themeColor);
    }
  }, [themeColor]);

  const toggleTheme = () => {
    dispatch(setTheme(!isDarkMode));
  };

  return {
    isDarkMode,
    toggleTheme,
    loading: false,
  };
};
