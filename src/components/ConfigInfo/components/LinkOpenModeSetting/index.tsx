import React from 'react';
import { useAppDispatch, useAppSelector } from '../../../../store/hooks';
import { setIsDirectLink } from '../../../../store';
import Switch from '../../../Switch';
import { useI18n } from '../../../../hooks/useI18n';

const LinkOpenModeSetting: React.FC = () => {
  const dispatch = useAppDispatch();
  const { t } = useI18n();
  const isDirectLinkValue = useAppSelector((state) => state.config.isDirectLink);
  const isDirectLink =
    typeof isDirectLinkValue === 'boolean'
      ? isDirectLinkValue
      : isDirectLinkValue === 'true' || isDirectLinkValue === true;

  const handleToggleDirectLink = (checked: boolean) => {
    dispatch(setIsDirectLink(checked));
  };

  return (
    <div className="common-setting-card">
      <div className="common-setting-label">
        <span className="common-setting-title">{t('settings_linkOpenMode')}</span>
        <span className="common-setting-desc">
          {isDirectLink ? t('settings_linkOpenModeCurrentTab') : t('settings_linkOpenModeNewTab')}
        </span>
      </div>
      <Switch
        checked={isDirectLink}
        onChange={handleToggleDirectLink}
        ariaLabel={t('settings_toggleLinkOpenMode')}
      />
    </div>
  );
};

export default LinkOpenModeSetting;
