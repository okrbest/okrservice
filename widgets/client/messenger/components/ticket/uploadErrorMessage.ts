// 첨부 업로드 오류를 고객이 읽을 한국어로 바꾼다.
// 서버(core checkFile)는 "Invalid configured file type" 같은 영어를, 웹서버(nginx)는 413 HTML 화면을 돌려준다.
// 허용 형식·크기는 운영 설정(WIDGETS_UPLOAD_FILE_TYPES)과 서버 한도(200MB)에 맞춘 안내 문구다.

export const ATTACH_MAX_SIZE_LABEL = '200MB';

/** 첨부 버튼 밑 안내 — 자주 쓰는 형식만 */
export const ATTACH_ALLOWED_HINT = `jpg, png, pdf, 오피스, 한글, mp4, mov 등 · 최대 ${ATTACH_MAX_SIZE_LABEL}`;

const TYPE_ERROR =
  /invalid (configured )?file type|file type is not recognized/i;
const SIZE_ERROR = /too large|maxfilesize|\b413\b/i;

export const uploadErrorMessage = (message?: string | null): string => {
  const text = String(message || '');

  if (TYPE_ERROR.test(text)) {
    return `올릴 수 없는 파일 형식이에요.\n${ATTACH_ALLOWED_HINT}`;
  }

  if (SIZE_ERROR.test(text)) {
    return `파일이 너무 커요. 파일당 ${ATTACH_MAX_SIZE_LABEL}까지 올릴 수 있어요.`;
  }

  return '파일을 올리지 못했어요. 잠시 후 다시 시도해 주세요.';
};
