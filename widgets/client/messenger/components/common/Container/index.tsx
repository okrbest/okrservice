import * as React from 'react';
import { postMessage } from '../../../../utils';
import BottomNavBar from '../../BottomNavBar';
import {
  IconChevronLeft,
  IconZoomIn,
  IconZoomOut,
} from '../../../../icons/Icons';
import { useConversation } from '../../../context/Conversation';
import { useRouter } from '../../../context/Router';

type Props = {
  withTopBar?: boolean;
  title?: string | React.ReactNode;
  extra?: React.ReactNode;
  children: React.ReactNode;
  withBottomNavBar?: boolean;
  containerStyle?: React.CSSProperties;
  backRoute?: string;
  persistentFooter?: React.ReactNode;
  onBackButton?: () => void;
  showBackButton?: boolean;
  showZoomButton?: boolean;
};

type HeaderAction = 'zoom' | 'close' | null;

// 크게보기와 같은 흰 fill → .top-nav-container에서 #6d6f78로 덮어씀
const IconWidgetClose = () => (
  <svg
    width="20"
    height="20"
    viewBox="0 0 24 24"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
  >
    <path
      d="M18.3 5.71a1 1 0 0 0-1.41 0L12 10.59 7.11 5.7A1 1 0 0 0 5.7 7.11L10.59 12 5.7 16.89a1 1 0 1 0 1.41 1.41L12 13.41l4.89 4.89a1 1 0 0 0 1.41-1.41L13.41 12l4.89-4.89a1 1 0 0 0 0-1.4z"
      fill="white"
    />
  </svg>
);

const headerIconButtonStyle = (isHovered: boolean): React.CSSProperties => ({
  width: '32px',
  height: '32px',
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  borderRadius: '8px',
  background: isHovered ? '#f1f2f5' : 'transparent',
  transition: 'background 0.12s ease',
  cursor: 'pointer',
});

const Container: React.FC<Props> = ({
  children,
  title,
  extra,
  withTopBar = false,
  withBottomNavBar = true,
  containerStyle,
  backRoute,
  persistentFooter,
  onBackButton,
  showBackButton = true,
  showZoomButton = true,
}) => {
  const { setActiveRoute, isZoomed, setIsZoomed, sessionExpiredNotice } =
    useRouter();
  const { toggle } = useConversation();
  const [hoveredAction, setHoveredAction] = React.useState<HeaderAction>(null);

  const handleBackClick = () => {
    if (sessionExpiredNotice) {
      return;
    }
    if (onBackButton) {
      onBackButton();
      return;
    }
    if (backRoute) {
      setActiveRoute(backRoute);
      return;
    }
    setActiveRoute('home');
  };

  const handleZoomToggle = () => {
    if (sessionExpiredNotice) {
      return;
    }
    const newZoomState = !isZoomed;
    setIsZoomed(newZoomState);
    postMessage('fromMessenger', 'ERXES_MESSENGER_ZOOM', {
      zoom: newZoomState,
    });
  };

  const handleCloseWidget = () => {
    if (sessionExpiredNotice) {
      return;
    }
    if (isZoomed) {
      setIsZoomed(false);
      postMessage('fromMessenger', 'ERXES_MESSENGER_ZOOM', { zoom: false });
    }
    toggle(false);
  };

  const shouldShowTopBar = withTopBar || title || showZoomButton;

  return (
    <div
      className="container"
      style={{ paddingTop: 2, boxSizing: 'border-box' }}
    >
      {shouldShowTopBar && (
        // 위쪽 막대는 흰 바탕(sass .top-nav-container) — 브랜드 색 그라데이션 제거
        <div className="top-nav-container" style={{ paddingTop: 8 }}>
          <div className="top-nav" style={containerStyle}>
            {showBackButton && (
              <div className="icon" onClick={handleBackClick}>
                <IconChevronLeft />
              </div>
            )}
            {typeof title === 'string' ? (
              <div className="title">{title}</div>
            ) : (
              title
            )}
            {/* 헤더 오른쪽: 크게보기(옵션) + 닫기 — 런처 X 대신 헤더에서 닫음 */}
            <div
              style={{
                marginLeft: 'auto',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '4px',
              }}
            >
              {showZoomButton && (
                <div
                  className="icon"
                  onClick={handleZoomToggle}
                  onMouseEnter={() => setHoveredAction('zoom')}
                  onMouseLeave={() => setHoveredAction(null)}
                  title="크게보기"
                  aria-label="크게보기"
                  style={headerIconButtonStyle(hoveredAction === 'zoom')}
                >
                  {isZoomed ? <IconZoomOut /> : <IconZoomIn />}
                </div>
              )}
              <div
                className="icon"
                onClick={handleCloseWidget}
                onMouseEnter={() => setHoveredAction('close')}
                onMouseLeave={() => setHoveredAction(null)}
                title="닫기"
                aria-label="닫기"
                data-testid="widget-close-button"
                style={headerIconButtonStyle(hoveredAction === 'close')}
              >
                <IconWidgetClose />
              </div>
            </div>
          </div>
          {extra && <div className="extra-content">{extra}</div>}
        </div>
      )}
      <div className="container-content">{children}</div>
      {persistentFooter && (
        <div className="persistent-footer">{persistentFooter}</div>
      )}
      {withBottomNavBar && <BottomNavBar />}
    </div>
  );
};

export default Container;
