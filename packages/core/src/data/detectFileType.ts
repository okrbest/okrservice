// 업로드 파일 형식 판별 — 파일 앞부분(매직 넘버)으로 본다.
//
// file-type 10은 mp4의 ftyp 브랜드 중 일부(mp41·mp42·isom·iso2·mmp4·M4V·dash)만 알아서,
// iso5·iso6·avc1·XAVC 같은 브랜드로 저장된 평범한 mp4를 형식 불명으로 거절했다
// (운영 2026-12 서비스데스크 동영상 첨부 "Invalid file type").
// 파일 안에 영상 상자(ftyp)가 실제로 있고 확장자가 영상일 때만 영상으로 인정한다.
import * as fileType from 'file-type';
import * as path from 'path';

export type DetectedFileType = { ext: string; mime: string };

const ISO_BMFF_VIDEO_MIMES: Record<string, string> = {
  '.mp4': 'video/mp4',
  '.m4v': 'video/x-m4v',
  '.mov': 'video/quicktime',
};

const hasFtypBox = (buffer: Buffer) =>
  buffer.length >= 12 && buffer.toString('ascii', 4, 8) === 'ftyp';

export const detectFileType = (
  buffer: Buffer,
  fileName?: string,
): DetectedFileType | null => {
  const detected = fileType(buffer);

  if (detected) {
    return detected;
  }

  const extension = path.extname(fileName || '').toLowerCase();
  const mime = ISO_BMFF_VIDEO_MIMES[extension];

  if (mime && hasFtypBox(buffer)) {
    return { ext: extension.slice(1), mime };
  }

  return null;
};

// 한글 파일 형식 — 판별기는 hwp를 MSI(x-msi), hwpx를 zip으로 본다. 확장자로 한글 파일임을 정한다.
// 확장자 대소문자는 가리지 않는다(예전에는 소문자만 인정해 "보고서.HWP"가 거절됐다).
export const hwpMimeOf = (mime: string, fileName?: string): string => {
  const extension = path.extname(fileName || '').toLowerCase();

  if (mime === 'application/zip' && extension === '.hwpx') {
    return 'application/haansoft-hwpml';
  }

  if (mime === 'application/x-msi' && extension === '.hwp') {
    return 'application/haansoft-hwp';
  }

  return mime;
};
