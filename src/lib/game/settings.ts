export interface GameSettings {
  /** 소리/효과음 on/off */
  sound: boolean;
  /** 텍스트 속도 (slow/normal/fast) */
  textSpeed: "slow" | "normal" | "fast";
  /** 대화 스킵 on/off */
  skipDialogue: boolean;
}

export const DEFAULT_SETTINGS: GameSettings = {
  sound: true,
  textSpeed: "normal",
  skipDialogue: false,
};

const STORAGE_KEY = "emily.game.settings";

/** 설정을 localStorage에서 로드. 없거나 손상되면 기본값. */
export function loadSettings(): GameSettings {
  if (typeof window === "undefined") return DEFAULT_SETTINGS;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<GameSettings>;
    return { ...DEFAULT_SETTINGS, ...parsed };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

/** 설정을 localStorage에 저장. */
export function saveSettings(settings: GameSettings): void {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
}
