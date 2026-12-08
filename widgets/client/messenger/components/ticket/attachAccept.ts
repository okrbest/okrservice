// 첨부 파일 선택 창(input accept)에 넣을 값 — 허용 형식 이름(MIME)과 확장자를 함께 넣는다.
//
// 브라우저는 파일의 형식 이름을 운영체제에서 가져오는데, 한글(.hwp/.hwpx)·압축 파일 등은
// 형식 이름을 모르는 경우가 많다. 형식 이름만 넣으면 선택 창에서 그 파일을 고를 수 없어
// 위젯 티켓에 hwp가 아예 첨부되지 않았다(운영 2026-12-09). 확장자도 함께 넣어 고를 수 있게 한다.
// 서버(core checkFile)가 파일 내용으로 다시 확인하므로, 여기서는 고를 수만 있게 하면 된다.

const EXTENSIONS_BY_TYPE: Record<string, string[]> = {
  'image/jpeg': ['.jpg', '.jpeg'],
  'image/jpg': ['.jpg', '.jpeg'],
  'image/png': ['.png'],
  'image/gif': ['.gif'],
  'application/pdf': ['.pdf'],
  'application/msword': ['.doc'],
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': [
    '.docx',
  ],
  'application/vnd.ms-excel': ['.xls'],
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': [
    '.xlsx',
  ],
  'application/vnd.ms-powerpoint': ['.ppt'],
  'application/vnd.openxmlformats-officedocument.presentationml.presentation': [
    '.pptx',
  ],
  'text/csv': ['.csv'],
  'text/plain': ['.txt'],
  'application/haansoft-hwp': ['.hwp'],
  'application/haansoft-hwpml': ['.hwpx'],
  'application/zip': ['.zip'],
  'application/vnd.rar': ['.rar'],
  'application/x-rar-compressed': ['.rar'],
  'application/x-7z-compressed': ['.7z'],
  'application/x-tar': ['.tar'],
  'application/gzip': ['.gz'],
  'video/mp4': ['.mp4'],
  'video/quicktime': ['.mov'],
  'video/x-m4v': ['.m4v'],
  'video/webm': ['.webm'],
  'video/mpeg': ['.mpeg', '.mpg'],
  'video/ogg': ['.ogv'],
  'video/3gpp': ['.3gp'],
};

/** 형식 이름에 맞는 확장자(모르면 빈 배열) — 채팅 첨부(react-dropzone)도 같이 쓴다 */
export const extensionsForType = (type: string): string[] =>
  EXTENSIONS_BY_TYPE[type] || [];

export const attachAcceptAttribute = (
  allowedTypes?: string[] | null,
): string | undefined => {
  if (!allowedTypes || allowedTypes.length === 0) {
    return undefined;
  }

  const values = allowedTypes.flatMap((type) => [
    type,
    ...(EXTENSIONS_BY_TYPE[type] || []),
  ]);

  return Array.from(new Set(values)).join(',');
};
