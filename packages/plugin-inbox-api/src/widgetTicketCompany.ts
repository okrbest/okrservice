// 위젯 티켓에 붙일 회사 — 접수한 순간 위젯이 열린 사이트가 넘긴 회사(companyData.name) 1개만.
//
// 예전에는 companyIds 없이 티켓을 만들어, tickets가 고객에게 연결된 회사를 전부 붙였다.
// 한 이메일을 여러 고객사 어드민 계정이 함께 쓰면 엉뚱한 회사가 줄줄이 붙었다
// (운영 2026-12-08 티켓 20261208-0003: 회사 8개). specs/009-widget-ticket-site-company 참고.
//
// - 이름은 다듬지 않고 그대로 찾는다: 위젯 접속(widgetsMessengerConnect)도 같은 이름으로 찾거나 만든다.
// - 이름이 없거나, 회사가 없거나, 찾기가 실패하면 빈 배열 → 티켓에 회사를 붙이지 않는다.
//   빈 배열이어도 넘겨야 tickets의 "고객 회사 전부 자동 채우기"가 돌지 않는다.
// - 접수 중에 회사를 새로 만들지 않는다.

type SendCoreMessage = (args: {
  subdomain: string;
  action: string;
  data: Record<string, unknown>;
  isRPC?: boolean;
  defaultValue?: unknown;
}) => Promise<any>;

export const resolveWidgetTicketCompanyIds = async (
  sendCoreMessage: SendCoreMessage,
  subdomain: string,
  companyName?: string | null,
): Promise<string[]> => {
  if (typeof companyName !== 'string' || !companyName.trim()) {
    return [];
  }

  try {
    const company = await sendCoreMessage({
      subdomain,
      action: 'companies.findOne',
      data: { name: companyName },
      isRPC: true,
      defaultValue: null,
    });

    return company && company._id ? [String(company._id)] : [];
  } catch (error) {
    // 회사를 못 찾아도 티켓 접수는 막지 않는다
    console.error('위젯 티켓 회사 찾기 실패:', error);
    return [];
  }
};
