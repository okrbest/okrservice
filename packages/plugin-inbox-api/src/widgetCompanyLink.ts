// 위젯 연결(widgetsMessengerConnect) 때 고객사 페이지가 넘긴 회사에 고객을 연결한다.
//
// 예전에는 conformities.create로 접속할 때마다 같은 연결을 새로 만들어, 한 고객에 같은 회사 연결이
// 수천 개 쌓였다(운영 2026-12: 하혜조↔한국미쓰비시전기오토메이션 2,858개).
// addConformity는 같은 연결이 이미 있으면 새로 만들지 않는다. 서로 다른 회사는 각각 한 번씩 연결된다.

type SendCoreMessage = (args: {
  subdomain: string;
  action: string;
  data: Record<string, unknown>;
  isRPC?: boolean;
  defaultValue?: unknown;
}) => Promise<unknown>;

export const linkWidgetCustomerToCompany = async (
  sendCoreMessage: SendCoreMessage,
  subdomain: string,
  customerId?: string | null,
  companyId?: string | null,
): Promise<void> => {
  if (!customerId || !companyId) {
    return;
  }

  try {
    await sendCoreMessage({
      subdomain,
      action: 'conformities.addConformity',
      data: {
        mainType: 'customer',
        mainTypeId: customerId,
        relType: 'company',
        relTypeId: companyId,
      },
      isRPC: true,
      defaultValue: null,
    });
  } catch (error) {
    // 회사 연결 실패로 위젯 접속까지 막지 않는다
    console.error('위젯 고객의 회사 연결 실패:', error);
  }
};
