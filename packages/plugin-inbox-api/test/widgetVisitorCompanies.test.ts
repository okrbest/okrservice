// inbox-api 테스트는 widgets의 jest로 돌린다(widgetTicketEdit.test.ts 첫 줄 참고)
import { keepOnlySiteCompanyOnFirstEmail } from '../src/widgetVisitorCompanies';

const visitor = { _id: 'visitor-1', primaryEmail: '' };

const sendWith = (company: unknown) =>
  jest.fn(async ({ action }: { action: string }) =>
    action === 'companies.findOne' ? company : { removedTypeIds: [] },
  );

describe('keepOnlySiteCompanyOnFirstEmail — 이메일 없는 방문자에 이메일이 처음 생길 때', () => {
  it('쌓인 회사를 사이트 회사 1개만 남긴다', async () => {
    const send = sendWith({ _id: 'co-site' });

    await keepOnlySiteCompanyOnFirstEmail(send, 'sub', {
      visitor,
      email: 'new@corp.com',
      siteCompanyName: '랩오투원',
    });

    expect(send).toHaveBeenCalledWith(
      expect.objectContaining({
        subdomain: 'sub',
        action: 'conformities.editConformity',
        data: {
          mainType: 'customer',
          mainTypeId: 'visitor-1',
          relType: 'company',
          relTypeIds: ['co-site'],
        },
        isRPC: true,
      }),
    );
  });

  it('이미 이메일이 있던 고객이면 회사를 건드리지 않는다', async () => {
    const send = sendWith({ _id: 'co-site' });

    await keepOnlySiteCompanyOnFirstEmail(send, 'sub', {
      visitor: { _id: 'c-1', primaryEmail: 'old@corp.com' },
      email: 'new@corp.com',
      siteCompanyName: '랩오투원',
    });

    expect(send).not.toHaveBeenCalled();
  });

  it('전화번호로 알려진 고객이면(운영자 방문자가 아님) 건드리지 않는다', async () => {
    const send = sendWith({ _id: 'co-site' });

    await keepOnlySiteCompanyOnFirstEmail(send, 'sub', {
      visitor: { _id: 'c-2', primaryEmail: '', primaryPhone: '01012345678' },
      email: 'new@corp.com',
      siteCompanyName: '랩오투원',
    });

    expect(send).not.toHaveBeenCalled();
  });

  it('뺀 회사를 되돌릴 수 있게 기록을 남긴다', async () => {
    const send = jest.fn(async ({ action }: { action: string }) =>
      action === 'companies.findOne'
        ? { _id: 'co-site' }
        : { addedTypeIds: [], removedTypeIds: ['co-x', 'co-y'] },
    );
    const spy = jest.spyOn(console, 'info').mockImplementation(() => {});

    await keepOnlySiteCompanyOnFirstEmail(send, 'sub', {
      visitor,
      email: 'new@corp.com',
      siteCompanyName: '랩오투원',
    });

    expect(spy).toHaveBeenCalledWith(
      expect.stringContaining('visitor-1'),
      expect.objectContaining({ removedCompanyIds: ['co-x', 'co-y'] }),
    );
    spy.mockRestore();
  });

  it('입력한 이메일이 비어 있으면 건드리지 않는다', async () => {
    const send = sendWith({ _id: 'co-site' });

    await keepOnlySiteCompanyOnFirstEmail(send, 'sub', {
      visitor,
      email: '   ',
      siteCompanyName: '랩오투원',
    });

    expect(send).not.toHaveBeenCalled();
  });

  it('사이트 회사를 모르면(이름 없음·회사 없음) 회사를 지우지 않는다', async () => {
    const noName = sendWith({ _id: 'co-site' });
    await keepOnlySiteCompanyOnFirstEmail(noName, 'sub', {
      visitor,
      email: 'new@corp.com',
      siteCompanyName: null,
    });
    expect(noName).not.toHaveBeenCalled();

    const notFound = sendWith(null);
    await keepOnlySiteCompanyOnFirstEmail(notFound, 'sub', {
      visitor,
      email: 'new@corp.com',
      siteCompanyName: '없는회사',
    });
    expect(notFound).not.toHaveBeenCalledWith(
      expect.objectContaining({ action: 'conformities.editConformity' }),
    );
  });

  it('정리가 실패해도 연락처 저장은 막지 않는다', async () => {
    const send = jest.fn(async ({ action }: { action: string }) => {
      if (action === 'companies.findOne') return { _id: 'co-site' };
      throw new Error('rabbit down');
    });
    const spy = jest.spyOn(console, 'error').mockImplementation(() => {});

    await expect(
      keepOnlySiteCompanyOnFirstEmail(send, 'sub', {
        visitor,
        email: 'new@corp.com',
        siteCompanyName: '랩오투원',
      }),
    ).resolves.toBeUndefined();

    spy.mockRestore();
  });
});
