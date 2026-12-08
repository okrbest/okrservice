// tickets-api 테스트는 widgets의 jest로 돌린다(quickstart 참고)
import { widgetCompanyTicketCompanyIds } from '../src/widgetCompanyTickets';

describe('widgetCompanyTicketCompanyIds — 위젯 "회사 티켓"에 쓸 회사', () => {
  it('사이트 회사가 고객에게 연결된 회사면 그 회사만 쓴다(다른 연결 회사는 빼고)', async () => {
    const send = jest
      .fn()
      .mockResolvedValueOnce({
        _id: 'cust',
        companyIds: ['co-site', 'co-wrong'],
      });

    await expect(
      widgetCompanyTicketCompanyIds(send, 'sub', 'cust', ['co-site']),
    ).resolves.toEqual(['co-site']);
  });

  it('사이트 회사가 고객과 연결돼 있지 않으면 쓰지 않는다(브라우저에서 회사 이름을 바꿔 남의 회사 티켓을 보는 것 차단)', async () => {
    const send = jest
      .fn()
      .mockResolvedValueOnce({ _id: 'cust', companyIds: ['co-mine'] });

    await expect(
      widgetCompanyTicketCompanyIds(send, 'sub', 'cust', ['co-other']),
    ).resolves.toEqual([]);
  });

  it('사이트 회사가 빈 배열이면 회사 티켓 없음', async () => {
    const send = jest.fn();

    await expect(
      widgetCompanyTicketCompanyIds(send, 'sub', 'cust', []),
    ).resolves.toEqual([]);
    expect(send).not.toHaveBeenCalled();
  });

  it('companyIds를 안 보내면(예전 위젯) 예전처럼 고객의 companyIds', async () => {
    const send = jest
      .fn()
      .mockResolvedValueOnce({ _id: 'cust', companyIds: ['a', 'b'] });

    await expect(
      widgetCompanyTicketCompanyIds(send, 'sub', 'cust'),
    ).resolves.toEqual(['a', 'b']);
    expect(send.mock.calls[0][0].action).toBe('customers.findOne');
  });

  it('예전 방식에서 고객 companyIds가 없으면 회사 연결(conformity)로', async () => {
    const send = jest
      .fn()
      .mockResolvedValueOnce({ _id: 'cust' })
      .mockResolvedValueOnce(['c1']);

    await expect(
      widgetCompanyTicketCompanyIds(send, 'sub', 'cust', null),
    ).resolves.toEqual(['c1']);
    expect(send.mock.calls[1][0]).toEqual(
      expect.objectContaining({
        action: 'conformities.savedConformity',
        data: {
          mainType: 'customer',
          mainTypeId: 'cust',
          relTypes: ['company'],
        },
      }),
    );
  });
});
