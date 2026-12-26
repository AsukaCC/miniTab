import React from 'react';
import styles from '../../index.module.css';
import { useI18n } from '../../../../hooks/useI18n';

export interface ConfigInfoSubHeaderProps {
  onBack: () => void;
  title?: string;
  titleKey?: string;
  actions?: React.ReactNode;
}

const ConfigInfoSubHeader: React.FC<ConfigInfoSubHeaderProps> = ({
  onBack,
  title,
  titleKey,
  actions,
}) => {
  const { t } = useI18n();
  const displayTitle = titleKey ? t(titleKey) || title : title;

  return (
    <div className={styles.header}>
      <div className={styles.headerLeft}>
        <button
          type="button"
          onClick={onBack}
          aria-label={t('common_back')}
          className={styles.backButton}
        >
          <svg width="18" height="18" viewBox="0 0 20 20" fill="none" aria-hidden="true">
            <path
              d="M12.5 15.5L7 10l5.5-5.5"
              stroke="currentColor"
              strokeWidth="1.9"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </button>
        {displayTitle && <span className={styles.subHeaderTitle}>{displayTitle}</span>}
      </div>
      {actions && <div className={styles.actions}>{actions}</div>}
    </div>
  );
};

export default ConfigInfoSubHeader;
