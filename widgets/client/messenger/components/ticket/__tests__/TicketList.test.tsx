import '@testing-library/jest-dom';
import React from 'react';
import { render, fireEvent, screen } from '@testing-library/react';
import TicketList from '../TicketList';

jest.mock('../../common/Container', () => ({
  __esModule: true,
  default: ({ children }: { children: React.ReactNode }) => (
    <div>{children}</div>
  ),
}));

// 직접 접수한 티켓이 없는 사람도 "회사 티켓" 탭으로 넘어갈 수 있어야 한다
// (운영 2026-12-22: 한국미쓰비시전기오토메이션 김경환 — 내 티켓 0건이라 탭이 숨어 회사 티켓을 못 봄)
describe('TicketList - 티켓이 없을 때 탭', () => {
  it('내 티켓이 0건이어도 내 티켓/회사 티켓 탭이 보이고, 누르면 회사 티켓으로 바뀐다', () => {
    const onToggle = jest.fn();

    render(
      <TicketList
        tickets={[]}
        loading={false}
        onTicketClick={jest.fn()}
        includeCompanyTickets={false}
        onToggleCompanyTickets={onToggle}
      />,
    );

    expect(screen.getByText('No tickets found')).toBeInTheDocument();
    fireEvent.click(screen.getByText('Company Tickets'));
    expect(onToggle).toHaveBeenCalledTimes(1);
  });

  it('회사 티켓도 0건이면 탭은 남고 "내 티켓으로" 돌아갈 수 있다', () => {
    const onToggle = jest.fn();

    render(
      <TicketList
        tickets={[]}
        loading={false}
        onTicketClick={jest.fn()}
        includeCompanyTickets
        onToggleCompanyTickets={onToggle}
      />,
    );

    fireEvent.click(screen.getByText('My Tickets'));
    expect(onToggle).toHaveBeenCalledTimes(1);
  });

  it('탭 전환 기능이 없으면(고객 정보 없음) 안내만 보인다', () => {
    render(
      <TicketList tickets={[]} loading={false} onTicketClick={jest.fn()} />,
    );

    expect(screen.getByText('No tickets found')).toBeInTheDocument();
    expect(screen.queryByText('Company Tickets')).not.toBeInTheDocument();
  });
});
