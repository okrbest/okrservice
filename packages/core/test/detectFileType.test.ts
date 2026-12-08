// core 테스트는 widgets의 jest로 돌린다(rootDir=packages/core)
import { detectFileType, hwpMimeOf } from '../src/data/detectFileType';

describe('hwpMimeOf — 한글 파일 형식', () => {
  it('확장자가 대문자여도 한글 파일로 본다', () => {
    expect(hwpMimeOf('application/x-msi', '보고서.HWP')).toBe(
      'application/haansoft-hwp',
    );
    expect(hwpMimeOf('application/zip', '보고서.Hwpx')).toBe(
      'application/haansoft-hwpml',
    );
  });

  it('소문자도 그대로 된다', () => {
    expect(hwpMimeOf('application/x-msi', 'a.hwp')).toBe(
      'application/haansoft-hwp',
    );
    expect(hwpMimeOf('application/zip', 'a.hwpx')).toBe(
      'application/haansoft-hwpml',
    );
  });

  it('한글 확장자가 아니면 형식을 바꾸지 않는다', () => {
    expect(hwpMimeOf('application/zip', 'a.zip')).toBe('application/zip');
    expect(hwpMimeOf('application/x-msi', 'a.doc')).toBe('application/x-msi');
    expect(hwpMimeOf('image/png', 'a.hwp')).toBe('image/png');
  });
});

// ftyp 상자 하나로 된 영상 파일 앞부분(크기 4바이트 + 'ftyp' + 브랜드 4바이트)
const isoBmff = (brand: string) => {
  const buffer = Buffer.alloc(64);
  buffer.writeUInt32BE(32, 0);
  buffer.write('ftyp', 4, 'ascii');
  buffer.write(brand, 8, 'ascii');
  return buffer;
};

describe('detectFileType — 업로드 파일 형식 판별', () => {
  it('file-type이 아는 mp4(mp42)는 그대로 video/mp4', () => {
    expect(detectFileType(isoBmff('mp42'), 'a.mp4')).toEqual({
      ext: 'mp4',
      mime: 'video/mp4',
    });
  });

  it('file-type이 모르는 mp4 브랜드(iso5·avc1)도 .mp4면 video/mp4로 본다', () => {
    expect(detectFileType(isoBmff('iso5'), 'clip.MP4')).toEqual({
      ext: 'mp4',
      mime: 'video/mp4',
    });
    expect(detectFileType(isoBmff('avc1'), 'clip.mp4')).toEqual({
      ext: 'mp4',
      mime: 'video/mp4',
    });
  });

  it('모르는 브랜드의 .mov·.m4v도 영상으로 본다', () => {
    expect(detectFileType(isoBmff('XAVC'), 'a.mov')).toEqual({
      ext: 'mov',
      mime: 'video/quicktime',
    });
    expect(detectFileType(isoBmff('iso6'), 'a.m4v')).toEqual({
      ext: 'm4v',
      mime: 'video/x-m4v',
    });
  });

  it('영상 상자(ftyp)가 없으면 이름이 .mp4여도 형식을 모른다', () => {
    expect(
      detectFileType(Buffer.from('hello world, not a video'), 'a.mp4'),
    ).toBeNull();
  });

  it('영상 상자가 있어도 영상 확장자가 아니면 모른다', () => {
    expect(detectFileType(isoBmff('iso5'), 'a.exe')).toBeNull();
  });
});
