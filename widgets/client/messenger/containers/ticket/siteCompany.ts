import { connection } from '../../connection';

// 지금 위젯이 열린 사이트가 넘긴 회사 이름(erxesSettings.messenger.companyData.name). 없으면 undefined.
// 티켓 접수(specs/009)와 "회사 티켓" 목록(specs/010)이 같은 값을 쓴다.
export const siteCompanyName = (): string | undefined => {
  const name = connection.setting?.companyData?.name;
  return typeof name === 'string' && name.trim() ? name : undefined;
};
