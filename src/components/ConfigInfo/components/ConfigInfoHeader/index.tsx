import React from 'react';
import styles from '../../index.module.css';

export interface ConfigInfoHeaderProps {
  onClose: () => void;
  t: (key: string) => string | undefined;
}

const ConfigInfoHeader: React.FC<ConfigInfoHeaderProps> = ({ onClose, t }) => {
  return (
    <div className={styles.header}>
      <h2 className={styles.settingsTitle}>{t('settings_title') || '设置'}</h2>
      <button
        type="button"
        onClick={onClose}
        aria-label={t('settings_closeSettings')}
        className={styles.closeButton}
      >
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path
            d="M18 6L6 18M6 6l12 12"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
          />
        </svg>
      </button>
    </div>
  );
};

export default ConfigInfoHeader;
