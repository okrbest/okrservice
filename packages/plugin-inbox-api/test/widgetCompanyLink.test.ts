// inbox-api 테스트는 widgets의 jest로 돌린다(widgetTicketEdit.test.ts 첫 줄 참고)
import { linkWidgetCustomerToCompany } from '../src/widgetCompanyLink';

describe('linkWidgetCustomerToCompany — 위젯 연결 시 고객↔회사 연결', () => {
  it('이미 있는 연결은 다시 만들지 않는 addConformity로 연결한다(중복 방지)', async () => {
    const send = jest.fn().mockResolvedValue({ _id: 'conf' });

    await linkWidgetCustomerToCompany(send, 'sub', 'cust1', 'comp1');

    expect(send).toHaveBeenCalledTimes(1);
    expect(send).toHaveBeenCalledWith(
      expect.objectContaining({
        subdomain: 'sub',
        action: 'conformities.addConformity',
        data: {
          mainType: 'customer',
          mainTypeId: 'cust1',
          relType: 'company',
          relTypeId: 'comp1',
        },
        isRPC: true,
      }),
    );
    expect(send.mock.calls[0][0].action).not.toBe('conformities.create');
  });

  it('고객이나 회사가 없으면 아무것도 하지 않는다', async () => {
    const send = jest.fn();

    await linkWidgetCustomerToCompany(send, 'sub', '', 'comp1');
    await linkWidgetCustomerToCompany(send, 'sub', 'cust1', undefined);

    expect(send).not.toHaveBeenCalled();
  });

  it('연결에 실패해도 위젯 연결(접속)은 막지 않는다', async () => {
    const send = jest.fn().mockRejectedValue(new Error('rpc down'));
    const spy = jest.spyOn(console, 'error').mockImplementation(() => {});

    await expect(
      linkWidgetCustomerToCompany(send, 'sub', 'cust1', 'comp1'),
    ).resolves.toBeUndefined();

    spy.mockRestore();
  });
});
