// 위젯 "회사 티켓"에 쓸 회사 — 지금 위젯이 열린 사이트의 회사(specs/010).
//
// 예전에는 고객에게 연결된 회사 전부의 공개 티켓을 보여 줘, 엉뚱하게 쌓인 회사
// (관리자 화면 접속이 섞인 이규정↔심퍼티쿠시 등)의 티켓이 다른 고객사 사람에게 보였다.
// - companyIds 배열이 오면(inbox가 사이트 회사로 정함, 빈 배열 = 회사 없음) 그 중
//   **고객에게 연결된 회사만** 쓴다. 사이트 회사 이름은 브라우저가 보내는 값이라,
//   연결 확인 없이 쓰면 이름만 바꿔 남의 회사 티켓을 볼 수 있다.
//   (위젯 접속 때 사이트 회사는 고객에게 연결되므로 정상 사용에는 지장이 없다.)
// - 안 오면(예전 위젯·다른 경로) 예전처럼 고객의 회사를 쓴다.

type SendCoreMessage = (args: {
  subdomain: string;
  action: string;
  data: Record<string, unknown>;
  isRPC?: boolean;
  defaultValue?: unknown;
}) => Promise<any>;

const customerCompanyIds = async (
  sendCoreMessage: SendCoreMessage,
  subdomain: string,
  customerId: string,
): Promise<string[]> => {
  const customer = await sendCoreMessage({
    subdomain,
    action: 'customers.findOne',
    data: { _id: customerId },
    isRPC: true,
    defaultValue: null,
  });

  if (customer && customer.companyIds && customer.companyIds.length > 0) {
    return customer.companyIds;
  }

  const linked = await sendCoreMessage({
    subdomain,
    action: 'conformities.savedConformity',
    data: {
      mainType: 'customer',
      mainTypeId: customerId,
      relTypes: ['company'],
    },
    isRPC: true,
    defaultValue: [],
  });

  return linked && linked.length > 0 ? linked : [];
};

export const widgetCompanyTicketCompanyIds = async (
  sendCoreMessage: SendCoreMessage,
  subdomain: string,
  customerId: string,
  siteCompanyIds?: string[] | null,
): Promise<string[]> => {
  if (!Array.isArray(siteCompanyIds)) {
    return customerCompanyIds(sendCoreMessage, subdomain, customerId);
  }

  if (siteCompanyIds.length === 0) {
    return [];
  }

  const linked = await customerCompanyIds(
    sendCoreMessage,
    subdomain,
    customerId,
  );

  return siteCompanyIds.filter((id) => linked.includes(id));
};
