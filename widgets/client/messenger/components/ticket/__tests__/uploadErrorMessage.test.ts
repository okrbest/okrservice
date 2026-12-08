import { ATTACH_ALLOWED_HINT, uploadErrorMessage } from '../uploadErrorMessage';

describe('uploadErrorMessage — 첨부 업로드 오류를 고객이 읽을 한국어로', () => {
  it('허용하지 않는 형식', () => {
    expect(uploadErrorMessage('Invalid configured file type')).toBe(
      '올릴 수 없는 파일 형식이에요.\n' + ATTACH_ALLOWED_HINT,
    );
    expect(uploadErrorMessage('Invalid file type')).toBe(
      '올릴 수 없는 파일 형식이에요.\n' + ATTACH_ALLOWED_HINT,
    );
    expect(uploadErrorMessage('File type is not recognized')).toBe(
      '올릴 수 없는 파일 형식이에요.\n' + ATTACH_ALLOWED_HINT,
    );
  });

  it('너무 큰 파일 — 서버·웹서버(413 화면)·업로드 라이브러리 메시지 모두', () => {
    const expected = '파일이 너무 커요. 파일당 200MB까지 올릴 수 있어요.';

    expect(uploadErrorMessage('Too large file')).toBe(expected);
    expect(
      uploadErrorMessage(
        '<html><head><title>413 Request Entity Too Large</title></head></html>',
      ),
    ).toBe(expected);
    expect(
      uploadErrorMessage('maxFileSize exceeded, received 209759376 bytes'),
    ).toBe(expected);
  });

  it('그 밖의 오류나 빈 메시지는 다시 시도 안내', () => {
    const expected = '파일을 올리지 못했어요. 잠시 후 다시 시도해 주세요.';

    expect(
      uploadErrorMessage('Error uploading file to Cloudflare Stream'),
    ).toBe(expected);
    expect(uploadErrorMessage('')).toBe(expected);
    expect(uploadErrorMessage(undefined)).toBe(expected);
  });
});
