import React from 'react';
import { useAppDispatch, useAppSelector } from '../../../../store/hooks';
import { setThemeColor } from '../../../../store';
import { useI18n } from '../../../../hooks/useI18n';
import { applyThemeColorVariables } from '../../../../utils/initTheme';
import styles from './index.module.css';

const ThemeColorSetting: React.FC = () => {
  const dispatch = useAppDispatch();
  const { t } = useI18n();
  const themeColor = useAppSelector((state) => state.config.themeColor);

  const handleThemeColorChange = (color: string) => {
    dispatch(setThemeColor(color));
    requestAnimationFrame(() => {
      applyThemeColorVariables(color);
    });
  };

  return (
    <div className="common-setting-card">
      <label className="common-setting-label" htmlFor="themeColorInput">
        <span className="common-setting-title">{t('settings_themeColor')}</span>
        <span className="common-setting-desc">{t('settings_themeColorDescription')}</span>
      </label>
      <div className={styles.themeColorPicker}>
        <input
          id="themeColorInput"
          type="color"
          value={themeColor || '#667eea'}
          onChange={(e) => handleThemeColorChange(e.target.value)}
          className={styles.colorInput}
          aria-label={t('settings_selectThemeColor')}
        />
      </div>
    </div>
  );
};

export default ThemeColorSetting;
