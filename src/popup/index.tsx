import React, { useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import { Provider } from 'react-redux';
import { PersistGate } from 'redux-persist/integration/react';
import '../style.css';
import { store, persistor } from '../store';
import { useTheme } from '../hooks/useTheme';
import { useI18n } from '../hooks/useI18n';
import styles from './index.module.css';

const WelcomePage: React.FC = () => {
  const { t } = useI18n();
  useTheme();

  useEffect(() => {
    document.title = t('extensionName');
  }, [t]);

  return (
    <div className={styles.container}>
      <div className={styles.welcomeCard}>
        <div className={styles.logoBadge} aria-hidden="true">
          <svg
            width="28"
            height="28"
            viewBox="0 0 24 24"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
          >
            <rect
              x="3"
              y="4"
              width="18"
              height="16"
              rx="4"
              stroke="currentColor"
              strokeWidth="1.8"
            />
            <path
              d="M3 9h18"
              stroke="currentColor"
              strokeWidth="1.6"
              strokeLinecap="round"
            />
            <circle cx="6.5" cy="6.5" r="0.9" fill="currentColor" />
            <circle cx="9.2" cy="6.5" r="0.9" fill="currentColor" />
            <circle
              cx="11.5"
              cy="14"
              r="2.2"
              stroke="currentColor"
              strokeWidth="1.6"
            />
            <path
              d="M13.2 15.7L15 17.5"
              stroke="currentColor"
              strokeWidth="1.6"
              strokeLinecap="round"
            />
          </svg>
        </div>
        <span className={styles.brandPill}>{t('extensionName')}</span>
        <h1 className={styles.welcomeTitle}>{t('popup_welcomeMessage')}</h1>
        <p className={styles.welcomeDescription}>
          {t('extensionDescription') || t('popup_welcome')}
        </p>
      </div>
    </div>
  );
};

const Popup: React.FC = () => {
  useTheme();

  useEffect(() => {
    document.body.classList.add('popup', styles.popupPage);
    return () => {
      document.body.classList.remove('popup', styles.popupPage);
    };
  }, []);

  return <WelcomePage />;
};

const container = document.getElementById('root');
if (container) {
  const root = createRoot(container);

  root.render(
    <Provider store={store}>
      <PersistGate loading={null} persistor={persistor}>
        <Popup />
      </PersistGate>
    </Provider>,
  );
}
