import { act, renderHook, waitFor } from '@testing-library/react';
import { requestHrBridge } from '../clientTools';
import { useMenuPermission } from '../useMenuPermission';

jest.mock('../clientTools', () => ({ requestHrBridge: jest.fn() }));

const bridge = requestHrBridge as jest.Mock;

const mobileBody = (progFiles: string[]) =>
  JSON.stringify({
    Message: '',
    Result: progFiles.map((progFile, index) => ({
      lvl: 4,
      menuCd: `303-${index}`,
      progFile,
      dataRwType: 'W',
    })),
  });

const configBody = (value: string) =>
  JSON.stringify({
    result: { mobileChkYesNo: value, workChkYesNo: value },
  });

type Reply = { ok: boolean; status: number; body: string };

const ok = (body: string): Reply => ({ ok: true, status: 200, body });
const fail: Reply = { ok: false, status: 0, body: 'bridge: path not allowed' };

/** 경로별로 응답을 따로 풀어 줄 수 있는 브리지 */
const deferredBridge = () => {
  const pending = new Map<string, (value: Reply) => void>();
  bridge.mockImplementation(
    (spec: { path: string }) =>
      new Promise<Reply>((resolve) => {
        pending.set(spec.path, resolve);
      }),
  );
  return {
    resolve: (path: string, value: Reply) => pending.get(path)?.(value),
  };
};

describe('useMenuPermission', () => {
  afterEach(() => bridge.mockReset());

  it('모바일 메뉴 목록과 출퇴근 체크 옵션을 조회한다', () => {
    deferredBridge();
    renderHook(() => useMenuPermission());

    expect(bridge).toHaveBeenCalledTimes(2);
    expect(bridge).toHaveBeenCalledWith(
      expect.objectContaining({ path: '/getMobileMenuList.do', form: {} }),
    );
    expect(bridge).toHaveBeenCalledWith(
      expect.objectContaining({
        path: '/CFGConfigMgr.do',
        form: { cmd: 'getConfigValueMain' },
      }),
    );
  });

  it('확인 전에는 비밀번호변경만 열리고 출퇴근 체크는 숨긴다', () => {
    deferredBridge();
    const { result } = renderHook(() => useMenuPermission());

    expect(result.current.status).toBe('loading');
    expect(result.current.canOpenMenu('/MobileChgPwd.do')).toBe(true);
    expect(result.current.canOpenMenu('/MobileMain.do')).toBe(false);
    expect(result.current.canOpenMenu('/MobileLeaveAppl.do')).toBe(false);
  });

  it('모바일 권한이 오면 해당 메뉴가 열린다', async () => {
    const pending = deferredBridge();
    const { result } = renderHook(() => useMenuPermission());

    await act(async () => {
      pending.resolve(
        '/getMobileMenuList.do',
        ok(mobileBody(['/MobileLeaveAppl.do'])),
      );
    });

    await waitFor(() =>
      expect(result.current.canOpenMenu('/MobileLeaveAppl.do')).toBe(true),
    );
    expect(result.current.status).toBe('ready');
  });

  it('모바일 조회가 실패하면 failed — 비밀번호변경만 열린다', async () => {
    const pending = deferredBridge();
    const { result } = renderHook(() => useMenuPermission());

    await act(async () => {
      pending.resolve('/getMobileMenuList.do', fail);
      pending.resolve('/CFGConfigMgr.do', fail);
    });

    await waitFor(() => expect(result.current.status).toBe('failed'));
    expect(result.current.canOpenMenu('/MobileChgPwd.do')).toBe(true);
    expect(result.current.canOpenMenu('/MobileMain.do')).toBe(false);
    expect(result.current.canOpenMenu('/MobileLeaveAppl.do')).toBe(false);
  });

  it('출퇴근 옵션이 YES이면 출퇴근 체크가 열린다', async () => {
    const pending = deferredBridge();
    const { result } = renderHook(() => useMenuPermission());

    await act(async () => {
      pending.resolve('/CFGConfigMgr.do', ok(configBody('YES')));
    });

    await waitFor(() =>
      expect(result.current.canOpenMenu('/MobileMain.do')).toBe(true),
    );
  });

  it('출퇴근 옵션이 NO이면 출퇴근 체크가 열리지 않는다', async () => {
    const pending = deferredBridge();
    const { result } = renderHook(() => useMenuPermission());

    await act(async () => {
      pending.resolve('/CFGConfigMgr.do', ok(configBody('NO')));
      pending.resolve(
        '/getMobileMenuList.do',
        ok(mobileBody(['/MobileMain.do'])),
      );
    });

    await waitFor(() => expect(result.current.status).toBe('ready'));
    expect(result.current.canOpenMenu('/MobileMain.do')).toBe(false);
  });
});

describe('useMenuPermission — 화면이 닫힌 뒤', () => {
  afterEach(() => bridge.mockReset());

  it('닫힌 뒤 도착한 응답은 반영하지 않는다(경고 없음)', async () => {
    const pending = deferredBridge();
    const errorSpy = jest
      .spyOn(console, 'error')
      .mockImplementation(() => undefined);
    const { unmount } = renderHook(() => useMenuPermission());

    unmount();
    await act(async () => {
      pending.resolve(
        '/getMobileMenuList.do',
        ok(mobileBody(['/MobileLeaveAppl.do'])),
      );
      pending.resolve('/CFGConfigMgr.do', ok(configBody('YES')));
    });

    expect(errorSpy).not.toHaveBeenCalled();
    errorSpy.mockRestore();
  });
});
