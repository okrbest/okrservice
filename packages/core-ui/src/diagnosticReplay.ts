// 진단 대상 사용자의 세션 리플레이를 표본율과 무관하게 녹화되도록 보장한다.
//
// replaysOnErrorSampleRate > 0 이면 대부분의 세션이 "버퍼 모드"로 시작하는데,
// 이 상태에서 start()를 부르면 Sentry가 예외를 던진다
// ("Replay buffering is in progress, call `flush()` to save the replay").
// useEffect 안에서 이 예외가 잡히지 않으면 React 루트 전체가 내려가 화면이 하얗게 된다.
//
// - 녹화 중이 아님(getReplayId 없음) → start()
// - 버퍼/세션 녹화 중(getReplayId 있음) → flush()
//   (버퍼면 쌓인 내용을 저장하고 세션 녹화로 전환, 세션이면 flush만 예약 — 둘 다 안전)

export interface DiagnosticReplay {
  getReplayId: () => string | undefined;
  start: () => void;
  flush: () => Promise<void>;
}

export const ensureDiagnosticReplay = (
  replay: DiagnosticReplay | undefined,
  onError: (error: unknown) => void,
): void => {
  if (!replay) {
    return;
  }

  try {
    if (replay.getReplayId()) {
      replay.flush().catch(onError);
      return;
    }

    replay.start();
  } catch (error) {
    onError(error);
  }
};
