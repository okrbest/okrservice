// 실행(widgets의 jest 사용):
// cd widgets && npx jest --config '{"rootDir":"../packages/core-ui","testEnvironment":"<rootDir>/../../widgets/node_modules/jest-environment-jsdom","transform":{"^.+\\.tsx?$":["<rootDir>/../../widgets/node_modules/ts-jest",{"tsconfig":{"esModuleInterop":true,"target":"es2019"},"diagnostics":false}]},"testMatch":["<rootDir>/src/__tests__/diagnosticReplay.test.ts"]}'
import { ensureDiagnosticReplay } from '../diagnosticReplay';

const makeReplay = (replayId?: string) => ({
  getReplayId: jest.fn(() => replayId),
  start: jest.fn(),
  flush: jest.fn(() => Promise.resolve()),
});

describe('ensureDiagnosticReplay', () => {
  it('리플레이가 없으면 아무것도 하지 않는다', () => {
    const onError = jest.fn();
    expect(() => ensureDiagnosticReplay(undefined, onError)).not.toThrow();
    expect(onError).not.toHaveBeenCalled();
  });

  it('녹화 중이 아니면 start()로 녹화를 시작한다', () => {
    const replay = makeReplay(undefined);
    ensureDiagnosticReplay(replay, jest.fn());
    expect(replay.start).toHaveBeenCalledTimes(1);
    expect(replay.flush).not.toHaveBeenCalled();
  });

  it('이미 버퍼링/녹화 중이면 start() 대신 flush()로 세션 녹화로 전환한다', () => {
    const replay = makeReplay('replay-id');
    ensureDiagnosticReplay(replay, jest.fn());
    expect(replay.flush).toHaveBeenCalledTimes(1);
    expect(replay.start).not.toHaveBeenCalled();
  });

  it('start()가 던져도 앱으로 번지지 않고 onError로 넘긴다', () => {
    const replay = makeReplay(undefined);
    const error = new Error(
      'Replay buffering is in progress, call `flush()` to save the replay',
    );
    replay.start.mockImplementation(() => {
      throw error;
    });
    const onError = jest.fn();

    expect(() => ensureDiagnosticReplay(replay, onError)).not.toThrow();
    expect(onError).toHaveBeenCalledWith(error);
  });

  it('flush()가 거부돼도 onError로 넘긴다', async () => {
    const replay = makeReplay('replay-id');
    const error = new Error('flush failed');
    replay.flush.mockImplementation(() => Promise.reject(error));
    const onError = jest.fn();

    ensureDiagnosticReplay(replay, onError);
    await Promise.resolve();
    await Promise.resolve();

    expect(onError).toHaveBeenCalledWith(error);
  });
});
