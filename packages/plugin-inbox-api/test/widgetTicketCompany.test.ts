// inbox-api 테스트는 widgets의 jest로 돌린다(widgetTicketEdit.test.ts 첫 줄 참고)
import { resolveWidgetTicketCompanyIds } from '../src/widgetTicketCompany';

describe('resolveWidgetTicketCompanyIds — 위젯 티켓에 붙일 회사', () => {
  it('사이트가 넘긴 이름의 회사가 있으면 그 회사 1개만', async () => {
    const send = jest.fn().mockResolvedValue({ _id: 'co-524' });

    await expect(
      resolveWidgetTicketCompanyIds(send, 'sub', '오이사공'),
    ).resolves.toEqual(['co-524']);

    expect(send).toHaveBeenCalledTimes(1);
    expect(send).toHaveBeenCalledWith(
      expect.objectContaining({
        subdomain: 'sub',
        action: 'companies.findOne',
        data: { name: '오이사공' },
        isRPC: true,
      }),
    );
  });

  it('이름은 다듬지 않고 그대로 찾는다(접속 때와 같은 기준)', async () => {
    const send = jest.fn().mockResolvedValue({ _id: 'co' });

    await resolveWidgetTicketCompanyIds(send, 'sub', ' 오이사공 ');

    expect(send.mock.calls[0][0].data).toEqual({ name: ' 오이사공 ' });
  });

  it('그 이름의 회사가 없으면 붙이지 않는다', async () => {
    const send = jest.fn().mockResolvedValue(null);

    await expect(
      resolveWidgetTicketCompanyIds(send, 'sub', '없는회사'),
    ).resolves.toEqual([]);
  });

  it('이름이 없거나 공백뿐이면 찾지도 않고 붙이지 않는다', async () => {
    const send = jest.fn();

    await expect(resolveWidgetTicketCompanyIds(send, 'sub')).resolves.toEqual(
      [],
    );
    await expect(
      resolveWidgetTicketCompanyIds(send, 'sub', '   '),
    ).resolves.toEqual([]);
    await expect(
      resolveWidgetTicketCompanyIds(send, 'sub', null),
    ).resolves.toEqual([]);

    expect(send).not.toHaveBeenCalled();
  });

  it('회사 찾기가 실패해도 접수는 막지 않고 붙이지 않는다', async () => {
    const send = jest.fn().mockRejectedValue(new Error('rpc down'));
    const spy = jest.spyOn(console, 'error').mockImplementation(() => {});

    await expect(
      resolveWidgetTicketCompanyIds(send, 'sub', '오이사공'),
    ).resolves.toEqual([]);

    spy.mockRestore();
  });
});
