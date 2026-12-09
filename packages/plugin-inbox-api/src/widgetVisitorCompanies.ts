// 이메일 없는 위젯 방문자에 이메일이 처음 저장될 때, 쌓인 회사를 지금 사이트의 회사 1개만 남긴다.
//
// 이메일을 넘기지 않는 화면(5240 운영자 화면 perioe 등)에서는 같은 브라우저의 방문자 하나가 계속 쓰여,
// 고객사를 바꿀 때마다 그 방문자에 회사가 하나씩 쌓인다(운영 2026-12-09~10: 한 방문자에 회사 7개).
// 그 방문자가 티켓 접수 화면에서 이메일을 처음 입력하면 그대로 "이메일 있는 고객"이 되어
// 회사 여러 개를 가진 채 남는다 — 그 순간 사이트 회사 1개만 남겨 섞임을 끊는다.
//
// - 이미 이메일이나 전화번호가 있던 고객(운영자 방문자가 아닌 실제 고객)은 건드리지 않는다.
// - 사이트 회사를 모르면(이름 없음·회사 없음) 아무것도 지우지 않는다.
// - 뺀 회사는 로그에 남겨 되돌릴 수 있게 한다.
// - 정리가 실패해도 연락처 저장/티켓 접수는 막지 않는다.
import { resolveWidgetTicketCompanyIds } from './widgetTicketCompany';

type SendCoreMessage = Parameters<typeof resolveWidgetTicketCompanyIds>[0];

interface FirstEmailParams {
  // 연락처를 저장하기 "전"의 고객 기록
  visitor: {
    _id: string;
    primaryEmail?: string | null;
    primaryPhone?: string | null;
  };
  email?: string | null;
  siteCompanyName?: string | null;
}

const filled = (value?: string | null) => !!(value || '').trim();

export const keepOnlySiteCompanyOnFirstEmail = async (
  sendCoreMessage: SendCoreMessage,
  subdomain: string,
  { visitor, email, siteCompanyName }: FirstEmailParams,
): Promise<void> => {
  const knownContact =
    filled(visitor.primaryEmail) || filled(visitor.primaryPhone);

  if (knownContact || !filled(email)) {
    return;
  }

  try {
    const siteCompanyIds = await resolveWidgetTicketCompanyIds(
      sendCoreMessage,
      subdomain,
      siteCompanyName,
    );

    if (siteCompanyIds.length === 0) {
      return;
    }

    const result = await sendCoreMessage({
      subdomain,
      action: 'conformities.editConformity',
      data: {
        mainType: 'customer',
        mainTypeId: String(visitor._id),
        relType: 'company',
        relTypeIds: siteCompanyIds,
      },
      isRPC: true,
      defaultValue: null,
    });

    const removedCompanyIds: string[] = result?.removedTypeIds || [];
    if (removedCompanyIds.length > 0) {
      console.info(`위젯 방문자 ${visitor._id} 회사 정리(첫 이메일)`, {
        keptCompanyIds: siteCompanyIds,
        removedCompanyIds,
      });
    }
  } catch (error) {
    console.error('위젯 방문자 회사 정리 실패:', error);
  }
};
