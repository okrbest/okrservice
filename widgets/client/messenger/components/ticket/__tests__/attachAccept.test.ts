import { attachAcceptAttribute } from '../attachAccept';

describe('attachAcceptAttribute — 첨부 파일 선택 창에서 고를 수 있는 형식', () => {
  it('설정이 없으면 제한하지 않는다', () => {
    expect(attachAcceptAttribute([])).toBeUndefined();
    expect(attachAcceptAttribute(undefined)).toBeUndefined();
  });

  it('브라우저가 모르는 한글 형식은 확장자(.hwp/.hwpx)로도 열어 준다', () => {
    const accept = attachAcceptAttribute([
      'application/haansoft-hwp',
      'application/haansoft-hwpml',
    ]) as string;

    expect(accept.split(',')).toEqual(
      expect.arrayContaining([
        'application/haansoft-hwp',
        'application/haansoft-hwpml',
        '.hwp',
        '.hwpx',
      ]),
    );
  });

  it('압축·동영상 등 다른 형식도 확장자를 함께 넣는다', () => {
    const accept = (
      attachAcceptAttribute([
        'application/vnd.rar',
        'application/x-7z-compressed',
        'application/gzip',
        'application/x-tar',
        'video/quicktime',
        'video/x-m4v',
      ]) as string
    ).split(',');

    expect(accept).toEqual(
      expect.arrayContaining(['.rar', '.7z', '.gz', '.tar', '.mov', '.m4v']),
    );
  });

  it('형식 이름은 그대로 두고, 같은 확장자는 한 번만', () => {
    const accept = (
      attachAcceptAttribute([
        'image/jpeg',
        'image/jpeg',
        'text/plain',
      ]) as string
    ).split(',');

    expect(accept.filter((x) => x === '.jpg')).toHaveLength(1);
    expect(accept).toEqual(
      expect.arrayContaining(['image/jpeg', 'text/plain', '.txt']),
    );
  });
});
