import '@testing-library/jest-dom';
import React from 'react';
import { render, fireEvent, screen } from '@testing-library/react';
import Container from '../index';

const mockToggle = jest.fn();
const mockSetIsZoomed = jest.fn();
const mockPostMessage = jest.fn();
let mockIsZoomed = false;
let mockSessionExpiredNotice = false;

jest.mock('../../../../../utils', () => ({
  postMessage: (...args: unknown[]) => mockPostMessage(...args),
}));

jest.mock('../../../../context/Router', () => ({
  useRouter: () => ({
    setActiveRoute: jest.fn(),
    get isZoomed() {
      return mockIsZoomed;
    },
    setIsZoomed: mockSetIsZoomed,
    get sessionExpiredNotice() {
      return mockSessionExpiredNotice;
    },
  }),
}));

jest.mock('../../../../context/Conversation', () => ({
  useConversation: () => ({
    toggle: mockToggle,
  }),
}));

jest.mock('../../../BottomNavBar', () => ({
  __esModule: true,
  default: () => null,
}));

describe('Container - 헤더 닫기', () => {
  beforeEach(() => {
    mockToggle.mockClear();
    mockSetIsZoomed.mockClear();
    mockPostMessage.mockClear();
    mockIsZoomed = false;
    mockSessionExpiredNotice = false;
  });

  it('크게보기 옆에 닫기 버튼이 있다', () => {
    render(
      <Container showBackButton={false}>
        <div>content</div>
      </Container>,
    );
    expect(screen.getByLabelText('크게보기')).toBeInTheDocument();
    expect(screen.getByTestId('widget-close-button')).toBeInTheDocument();
  });

  it('닫기를 누르면 위젯을 닫는다', () => {
    render(
      <Container showBackButton={false}>
        <div>content</div>
      </Container>,
    );
    fireEvent.click(screen.getByTestId('widget-close-button'));
    expect(mockToggle).toHaveBeenCalledWith(false);
  });

  it('확대된 상태에서 닫으면 확대도 푼다', () => {
    mockIsZoomed = true;
    render(
      <Container showBackButton={false}>
        <div>content</div>
      </Container>,
    );
    fireEvent.click(screen.getByTestId('widget-close-button'));
    expect(mockSetIsZoomed).toHaveBeenCalledWith(false);
    expect(mockPostMessage).toHaveBeenCalledWith(
      'fromMessenger',
      'ERXES_MESSENGER_ZOOM',
      { zoom: false },
    );
    expect(mockToggle).toHaveBeenCalledWith(false);
  });
});
