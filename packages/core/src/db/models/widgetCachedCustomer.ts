// 이메일 없는 위젯 접속에서 브라우저가 기억해 둔 손님(cachedCustomerId)을 다시 쓸지 정한다.
//
// 사이트가 이메일을 넘기지 않으면 서버는 브라우저가 기억한 손님으로 접속을 처리한다.
// 5240 운영자 화면(perioe)에서 고객사를 바꾸면, 이메일 없는 계정("어드민")의 접속이
// 직전에 이메일로 잡힌 실제 사용자(예: 이규정)로 이어져 그 사람 이름이 "어드민"으로 바뀌고
// 엉뚱한 회사가 연결됐다(운영 2026-12-08 15:02).
//
// 이메일이 있는 사람은 이메일 없는 접속에서 다시 쓰지 않는다 → 새 방문자로 처리된다.
// state로 가르지 않는 이유: 사이트가 이메일로 잡은 사용자도 첫 접속 땐 lead로 만들어진다.
// (운영 2026-12: 이메일 있는 고객 대부분이 5240 사이트가 넘긴 이메일, 위젯에 직접 적은 방문자는 몇 명뿐)

type CachedCustomer =
  | {
      state?: string | null;
      primaryEmail?: string | null;
      emails?: string[] | null;
    }
  | null
  | undefined;

const hasEmail = (customer: NonNullable<CachedCustomer>) =>
  Boolean(customer.primaryEmail) ||
  (Array.isArray(customer.emails) && customer.emails.some(Boolean));

export const canReuseCachedWidgetCustomer = (
  customer: CachedCustomer,
): boolean =>
  Boolean(customer) && !hasEmail(customer as NonNullable<CachedCustomer>);
