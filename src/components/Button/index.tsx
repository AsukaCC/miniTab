import React, { useMemo, useEffect } from 'react';
import { useAppSelector } from '../../store/hooks';
import {
  applyThemeColorVariables,
  getContrastTextColor,
} from '../../utils/initTheme';
import styles from './index.module.css';

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  /**
   * 按钮变体
   * - primary: 主要强调按钮（跟随主题色）
   * - danger: 危险操作按钮（柔和语义红）
   * - info: 次要/中性功能按钮（用于导入、导出等辅助动作）
   */
  variant?: 'primary' | 'danger' | 'info';
  /**
   * 按钮尺寸
   */
  size?: 'small' | 'medium' | 'large';
  /**
   * 是否显示加载状态
   */
  loading?: boolean;
  /**
   * 是否全宽
   */
  fullWidth?: boolean;
  /**
   * 图标（ReactNode）
   */
  icon?: React.ReactNode;
  /**
   * 图标位置
   */
  iconPosition?: 'left' | 'right';
  /**
   * 是否为仅图标按钮
   */
  iconOnly?: boolean;
}

const Button: React.FC<ButtonProps> = ({
  variant = 'primary',
  size = 'medium',
  loading = false,
  fullWidth = false,
  icon,
  iconPosition = 'left',
  iconOnly = false,
  className,
  children,
  disabled,
  style,
  ...props
}) => {
  const isDisabled = disabled || loading;
  const themeColor = useAppSelector((state) => state.config.themeColor);

  useEffect(() => {
    if (themeColor) {
      applyThemeColorVariables(themeColor);
    }
  }, [themeColor]);

  const buttonClasses = [
    styles.button,
    styles[variant],
    styles[size],
    iconOnly && styles.iconOnly,
    fullWidth && styles.fullWidth,
    loading && styles.loading,
    className,
  ]
    .filter(Boolean)
    .join(' ');

  const spinnerStyle = useMemo(() => {
    if (variant === 'primary' && themeColor && loading && !iconOnly) {
      return {
        borderTopColor: getContrastTextColor(themeColor),
      } as React.CSSProperties;
    }
    return undefined;
  }, [variant, themeColor, loading, iconOnly]);

  const renderContent = () => {
    if (loading) {
      return (
        <>
          <span className={styles.spinner} style={spinnerStyle} />
          {children && !iconOnly && <span>{children}</span>}
        </>
      );
    }

    if (iconOnly) {
      return icon ? <span className={styles.icon}>{icon}</span> : children;
    }

    if (icon && children) {
      return (
        <>
          {iconPosition === 'left' && <span className={styles.icon}>{icon}</span>}
          {children}
          {iconPosition === 'right' && <span className={styles.icon}>{icon}</span>}
        </>
      );
    }

    if (icon) {
      return <span className={styles.icon}>{icon}</span>;
    }

    return children;
  };

  return (
    <button
      className={buttonClasses}
      disabled={isDisabled}
      style={style}
      {...props}
    >
      {renderContent()}
    </button>
  );
};

export default Button;
