// core 테스트는 widgets의 jest로 돌린다(rootDir=packages/core)
import { canReuseCachedWidgetCustomer } from '../src/db/models/widgetCachedCustomer';

describe('canReuseCachedWidgetCustomer — 이메일 없는 접속에서 브라우저가 기억한 손님을 다시 쓸지', () => {
  it('이메일이 없는 익명 방문자는 그대로 다시 쓴다', () => {
    expect(canReuseCachedWidgetCustomer({ state: 'visitor' })).toBe(true);
    expect(
      canReuseCachedWidgetCustomer({
        state: 'lead',
        primaryEmail: '',
        emails: [],
      }),
    ).toBe(true);
  });

  it('이메일이 있는 사람은 다시 쓰지 않는다 — 처음 접속(lead)이어도', () => {
    // 운영자 화면에서 고객사를 바꾸면 직전에 이메일로 잡힌 사람(이규정 등)으로 이어 붙던 문제
    expect(
      canReuseCachedWidgetCustomer({
        state: 'customer',
        primaryEmail: 'kyujung.lee@bullsone.com',
      }),
    ).toBe(false);
    expect(
      canReuseCachedWidgetCustomer({
        state: 'lead',
        primaryEmail: 'new-user@example.com',
      }),
    ).toBe(false);
    expect(
      canReuseCachedWidgetCustomer({
        state: 'lead',
        emails: ['a@example.com'],
      }),
    ).toBe(false);
  });

  it('기억한 손님이 없으면 다시 쓸 것도 없다', () => {
    expect(canReuseCachedWidgetCustomer(null)).toBe(false);
    expect(canReuseCachedWidgetCustomer(undefined)).toBe(false);
  });
});
