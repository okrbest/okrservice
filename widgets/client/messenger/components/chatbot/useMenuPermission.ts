import * as React from 'react';
import {
  MenuPermissions,
  isMenuAllowed,
  loadAttendanceCheckAllowed,
  loadMenuPermissions,
  menuOpenPath,
} from './menuPermission';

export type MenuPermissionStatus = 'loading' | 'ready' | 'failed';

/**
 * 챗봇 화면을 열 때 직원의 5240 모바일 메뉴 권한과 출퇴근 체크 옵션을 받아 둔다.
 * 메뉴 권한을 받기 전·실패면 비밀번호변경만 열린다.
 * 출퇴근 체크는 옵션이 YES일 때만 열리고, 받기 전·실패면 숨긴다.
 */
export const useMenuPermission = () => {
  const [mobile, setMobile] = React.useState<MenuPermissions | null>(null);
  const [settled, setSettled] = React.useState(false);
  const [attendanceCheckAllowed, setAttendanceCheckAllowed] =
    React.useState(false);

  React.useEffect(() => {
    let alive = true;

    loadMenuPermissions().then((next) => {
      if (!alive) {
        return;
      }
      setMobile(next);
      setSettled(true);
    });

    loadAttendanceCheckAllowed().then((allowed) => {
      if (alive) {
        setAttendanceCheckAllowed(allowed);
      }
    });

    return () => {
      alive = false;
    };
  }, []);

  const status: MenuPermissionStatus = mobile
    ? 'ready'
    : settled
      ? 'failed'
      : 'loading';

  const canOpenMenu = React.useCallback(
    (pathOrUrl: string) =>
      isMenuAllowed(pathOrUrl, mobile, attendanceCheckAllowed),
    [mobile, attendanceCheckAllowed],
  );

  const resolveMenuPath = React.useCallback(
    (pathOrUrl: string) => menuOpenPath(pathOrUrl, mobile),
    [mobile],
  );

  return { status, canOpenMenu, resolveMenuPath };
};
