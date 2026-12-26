import React from 'react';
import { useI18n } from '../../../../hooks/useI18n';

interface SyncHistorySettingProps {
  onOpenHistory: () => void;
}

const SyncHistorySetting: React.FC<SyncHistorySettingProps> = ({ onOpenHistory }) => {
  const { t } = useI18n();

  return (
    <div
      className="common-setting-card common-setting-card-interactive"
      role="button"
      tabIndex={0}
      aria-label={t('popup_showHistory')}
      onClick={onOpenHistory}
      onKeyDown={(event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          onOpenHistory();
        }
      }}
    >
      <div className="common-setting-label">
        <span className="common-setting-title">{t('popup_syncTitle')}</span>
        <span className="common-setting-desc">{t('popup_syncDescription')}</span>
      </div>
      <span className="common-setting-chevron" aria-hidden="true">
        <svg width="18" height="18" viewBox="0 0 20 20" fill="none">
          <path
            d="M7.5 4.5L13 10l-5.5 5.5"
            stroke="currentColor"
            strokeWidth="1.75"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </span>
    </div>
  );
};

export default SyncHistorySetting;
