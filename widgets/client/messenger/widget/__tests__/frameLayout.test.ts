import {
  isPhoneUserAgent,
  MOBILE_FRAME_MAX_WIDTH,
  shouldUseFullScreenFrame,
} from '../frameLayout';

const IPHONE_16 =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Mobile/15E148 Safari/604.1';
const IPHONE_SE =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 15_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/15.0 Mobile/15E148 Safari/604.1';

describe('shouldUseFullScreenFrame', () => {
  it('아이폰 16은 레이아웃 너비가 420을 넘어도 전체화면이다', () => {
    expect(isPhoneUserAgent(IPHONE_16)).toBe(true);
    expect(shouldUseFullScreenFrame(IPHONE_16, 393)).toBe(true);
    expect(shouldUseFullScreenFrame(IPHONE_16, 980)).toBe(true);
  });

  it('아이폰 SE도 전체화면이다', () => {
    expect(shouldUseFullScreenFrame(IPHONE_SE, 375)).toBe(true);
  });

  it('아이폰 16 Pro Max 너비(440)는 휴대폰 UA 없이도 전체화면이다', () => {
    expect(MOBILE_FRAME_MAX_WIDTH).toBeGreaterThanOrEqual(440);
    expect(shouldUseFullScreenFrame('Mozilla/5.0', 440)).toBe(true);
    expect(shouldUseFullScreenFrame('Mozilla/5.0', 481)).toBe(false);
  });

  it('iPad는 넓은 화면에서 데스크톱 패널을 유지한다', () => {
    const ipad =
      'Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X) AppleWebKit/605.1.15';
    expect(isPhoneUserAgent(ipad)).toBe(false);
    expect(shouldUseFullScreenFrame(ipad, 768)).toBe(false);
  });
});
