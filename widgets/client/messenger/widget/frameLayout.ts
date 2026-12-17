/** 세로 아이폰 전체(16 Pro Max 440px)까지 전체화면으로 보는 너비 */
export const MOBILE_FRAME_MAX_WIDTH = 480;

/**
 * iPhone·Android 휴대폰. iPad는 기존 데스크톱 패널을 유지한다.
 * (iPad UA에 iPhone이 없는 경우만 제외)
 */
export function isPhoneUserAgent(userAgent: string): boolean {
  if (/iPad/i.test(userAgent)) {
    return false;
  }
  if (/iPhone|iPod/i.test(userAgent)) {
    return true;
  }
  return /Android/i.test(userAgent) && /Mobile/i.test(userAgent);
}

/**
 * 휴대폰이거나 뷰포트가 좁으면 위젯 프레임을 화면 전체로 편다.
 * 5240처럼 레이아웃 너비가 420px을 넘는 웹뷰에서도 아이폰 16(393px)이
 * 오른쪽 아래 데스크톱 패널로 남지 않게 한다.
 */
export function shouldUseFullScreenFrame(
  userAgent: string,
  viewportWidth: number,
): boolean {
  return isPhoneUserAgent(userAgent) || viewportWidth <= MOBILE_FRAME_MAX_WIDTH;
}
