import { useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { BackHandler } from 'react-native';

import { ApiError, NETWORK_ERROR_MESSAGE } from '../api/client';
import { useUserState } from '../auth/useUser';
import ConfirmDialog from '../components/ConfirmDialog';
import { useFeatures } from '../features/useFeatures';
import { useFrameCatalogMap } from '../frames/catalog';
import {
  DECK_SIZE,
  fetchHeadsCategories,
  fetchHeadsDeck,
  parseDeck,
  submitFinish,
  type HeadsCategory,
  type HeadsDeck,
  type HeadsSeconds,
} from '../game/headsup';
import { headsUpDevice, type HeadsUpDevice } from '../game/headsupDevice';
import { ANSWER_FLASH_MS, createHeadsEngine, type EngineState, type HeadsEngine } from '../game/headsupEngine';
import type { Services } from '../services';
import HeadsUpSetup, { type CategoryLoad } from './headsup/HeadsUpSetup';
import { HeadsUpPlay, HeadsUpReady, HeadsUpTimeUp, type SensorState } from './headsup/HeadsUpRound';
import HeadsUpSummary, { BETA_FRAME_CODE, type FinishState } from './headsup/HeadsUpSummary';

// เกม "ทายนักเตะบนหัว" (T-2106 · RM-19 · UX-50…UX-59) — เครื่องเดียว ไม่มีห้อง/socket · guest กับสมาชิกเล่นได้เหมือนกัน (requireAuth ไม่ใช่ requireMember)
// ลำดับจอ: ตั้งค่า (แนวตั้ง) → นับ 3 → กำลังเล่น (แนวนอน) → หมดเวลา → สรุปผล (แนวตั้ง)
//
// ไม่ย้ายตรรกะตัดสินมาไว้ในแอป (MA-13): server สุ่มชุดและตรวจสิทธิ์หมวด · "เล่นจบ" ตัดสินจาก deckToken ตอนเรียก /finish · แอปไม่ส่งคะแนน
// - เรียก /finish เฉพาะเกมที่เล่นจนหมดเวลา (หรือการ์ดหมดชุด) · ออกกลางเกม (ยืนยันแล้ว) = กลับหน้าแรก ไม่มีสรุป ไม่เรียก /finish ไม่มีแถบกรอบ
// - /finish: 500 → ลองซ้ำด้วย token เดิมไม่เกิน 3 ครั้ง (submitFinish) · 400 → "ไม่นับเป็นเกมที่เล่นจบ" แบบเรียบ ๆ · ผลเกมแสดงเสมอ
// - แนวนอน/กันจอดับ/เซ็นเซอร์/AppState อยู่ที่ `device` (ฉีดได้เพื่อทดสอบ) — ลองบนเครื่องจริงเท่านั้น (T-2603)
// - ปิด/เปิดจอนี้อ่านจาก features.headsup ที่ _layout (Stack.Protected) — จอนี้ไม่ฝังค่าเอง (RM-8)
type Phase = 'setup' | 'ready' | 'play' | 'timeup' | 'summary';
type Round = { deck: HeadsDeck; seconds: HeadsSeconds; codes: string[]; label: string };

export const DEFAULT_SECONDS: HeadsSeconds = 60;
export const DEFAULT_PICKED = 2; // ค่าเริ่ม: 2 หมวดแรก (ยกมาจากเว็บเดิม — UX-51)
export const CATEGORIES_ERROR_TEXT = 'โหลดหมวดนักเตะไม่สำเร็จ';
export const SERVER_SILENT_TEXT = 'เซิร์ฟเวอร์ไม่ตอบ กรุณาลองใหม่';
export const EMPTY_DECK_TEXT = 'หมวดที่เลือกยังไม่มีนักเตะ';
export const DECK_FAILED_TEXT = 'เตรียมชุดนักเตะไม่สำเร็จ';

const noopSubscribe = () => () => undefined;
const noState = () => null;
function useEngineState(engine: HeadsEngine | null): EngineState | null {
  return useSyncExternalStore(engine ? engine.subscribe : noopSubscribe, engine ? engine.get : noState, engine ? engine.get : noState);
}

type DeckResult = { ok: true; deck: HeadsDeck } | { ok: false; message: string };

export default function HeadsUpScreen({
  services,
  device = headsUpDevice,
}: {
  services: Pick<Services, 'api' | 'user' | 'frames' | 'features'>;
  device?: HeadsUpDevice;
}) {
  const router = useRouter();
  const { user } = useUserState(services.user);
  const assetUrls = useFrameCatalogMap(services.frames);
  // โหมด full (betaFrame ปิด) ไม่มีการแจกกรอบ → สรุปไม่พูดถึงกรอบเลย แม้ /finish จะล้ม (#95) · อ่านจาก features ไม่ฝังค่า (RM-8)
  const { features } = useFeatures(services.features);

  const [phase, setPhase] = useState<Phase>('setup');
  const [categories, setCategories] = useState<CategoryLoad>({ status: 'loading' });
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [seconds, setSeconds] = useState<HeadsSeconds>(DEFAULT_SECONDS);
  const [starting, setStarting] = useState(false);
  const [startError, setStartError] = useState<string | null>(null);
  const [round, setRound] = useState<Round | null>(null);
  const [engine, setEngine] = useState<HeadsEngine | null>(null);
  const [sensor, setSensor] = useState<SensorState>('checking');
  const [readyEpoch, setReadyEpoch] = useState(0);
  const [finish, setFinish] = useState<FinishState | null>(null);
  const [leaveOpen, setLeaveOpen] = useState(false);
  const [abandoned, setAbandoned] = useState(false); // ยืนยันออกแล้ว — จอไม่ถือรอบนี้อีก (ระหว่างแอนิเมชันถอยกลับ)
  const [againBusy, setAgainBusy] = useState(false);
  const [againError, setAgainError] = useState<string | null>(null);

  const engineRef = useRef<HeadsEngine | null>(null);
  const mounted = useRef(true);
  const touched = useRef(false); // ผู้เล่นแตะเลือกหมวดเองแล้ว → ไม่ตั้งค่าเริ่มทับ
  const finishRun = useRef(0);
  const finishedFor = useRef<HeadsEngine | null>(null);
  const leaveOpenRef = useRef(false); // อ่านได้ใน handler ที่จับค่าเก่า (ปุ่มย้อนกลับของ Android)
  const pausedByLeave = useRef(false); // กล่องออกจากเกมหยุดเวลาเอง (ไม่ใช่ผู้เล่นพักไว้ก่อน) → ยกเลิกแล้วเล่นต่อให้
  const es = useEngineState(engine);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  // ---------- หมวด ----------
  const fetchCategories = useCallback(async () => {
    let list: HeadsCategory[];
    try {
      list = await fetchHeadsCategories(services.api);
    } catch (err) {
      if (!mounted.current) return;
      setCategories({ status: 'error', message: err instanceof ApiError && err.status === 0 ? NETWORK_ERROR_MESSAGE : CATEGORIES_ERROR_TEXT });
      return;
    }
    if (!mounted.current) return;
    setCategories({ status: 'ready', list });
    // ค่าเริ่ม 2 หมวดแรก (ครั้งแรกเท่านั้น) · หมวดที่หายไปจากรายการถูกเอาออกจากที่เลือก
    setSelected((prev) => {
      const codes = new Set(list.map((c) => c.code));
      const kept = [...prev].filter((c) => codes.has(c));
      if (kept.length === 0 && !touched.current) return new Set(list.slice(0, DEFAULT_PICKED).map((c) => c.code));
      return new Set(kept);
    });
  }, [services.api]);

  useEffect(() => {
    void fetchCategories(); // state เริ่มเป็น loading อยู่แล้ว
  }, [fetchCategories]);

  const retryCategories = () => {
    setCategories({ status: 'loading' });
    void fetchCategories();
  };

  const toggle = (code: string) => {
    touched.current = true;
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(code)) next.delete(code);
      else next.add(code);
      return next;
    });
  };

  // ---------- ขอชุดการ์ด ----------
  const requestDeck = useCallback(
    async (codes: string[], secs: HeadsSeconds): Promise<DeckResult> => {
      try {
        const deck = parseDeck(await fetchHeadsDeck(services.api, codes, DECK_SIZE, secs));
        if (!deck) return { ok: false, message: DECK_FAILED_TEXT };
        if (deck.players.length === 0) return { ok: false, message: EMPTY_DECK_TEXT };
        return { ok: true, deck };
      } catch (err) {
        if (err instanceof ApiError) return { ok: false, message: err.status === 0 ? SERVER_SILENT_TEXT : err.message || DECK_FAILED_TEXT };
        return { ok: false, message: DECK_FAILED_TEXT };
      }
    },
    [services.api],
  );

  const setLeave = (open: boolean) => {
    leaveOpenRef.current = open;
    setLeaveOpen(open);
  };

  const beginRound = (next: Round) => {
    setAbandoned(false);
    finishRun.current++;
    engineRef.current = null;
    setEngine(null);
    setFinish(null);
    setSensor('checking');
    setReadyEpoch(0);
    setLeave(false);
    setRound(next);
    setPhase('ready');
  };

  async function start() {
    if (starting || categories.status !== 'ready') return;
    const picked = categories.list.filter((c) => selected.has(c.code));
    if (picked.length === 0) return;
    setStarting(true);
    setStartError(null);
    const codes = picked.map((c) => c.code);
    const res = await requestDeck(codes, seconds);
    if (!mounted.current) return;
    setStarting(false);
    if (!res.ok) {
      setStartError(res.message);
      return;
    }
    beginRound({ deck: res.deck, seconds, codes, label: picked.map((c) => c.nameTh).join(' · ') });
  }

  async function playAgain() {
    if (!round || againBusy) return;
    setAgainBusy(true);
    setAgainError(null);
    const res = await requestDeck(round.codes, round.seconds);
    if (!mounted.current) return;
    setAgainBusy(false);
    if (!res.ok) {
      setAgainError(res.message);
      return;
    }
    beginRound({ ...round, deck: res.deck });
  }

  // กล่อง "ออกจากเกมนี้?" หยุดเวลาไว้ระหว่างถาม (ผู้ใช้ตัดสิน 2026-12-12): นาฬิกาหยุด · เอียง/แตะไม่รับ · หมดเวลาไม่ได้
  // ยกเลิก = เล่นต่อจากเวลาที่เหลือ (ปลดตัวตรวจเอียงจนตั้งตรงใหม่) · ถ้าเปิดจากจอพักอยู่แล้ว ยกเลิกแล้วยังพักอยู่ให้กด "เล่นต่อ" เอง
  // เปิดซ้ำตอนกล่องเปิดอยู่ = ไม่ทำอะไร (ไม่เขียนทับว่าใครหยุดเวลา) · รอบจบแล้ว (เลยเส้นตายก่อน interval เดิน) = ไม่เปิดกล่องทับจอหมดเวลา
  const openLeave = () => {
    if (leaveOpenRef.current) return;
    const e = engineRef.current;
    e?.tick();
    if (e?.get().status === 'ended') return;
    pausedByLeave.current = e?.get().status === 'playing';
    if (pausedByLeave.current) e?.pause();
    setLeave(true);
  };
  const cancelLeave = () => {
    if (pausedByLeave.current) engineRef.current?.resume();
    pausedByLeave.current = false;
    setLeave(false);
  };
  // ยืนยันออก: ปิดรอบก่อนเดินทาง (ไม่เรียก /finish แม้นาฬิกาจะเดินเลยเส้นตายระหว่างแอนิเมชันถอย) — #93
  const confirmLeave = () => {
    finishRun.current++;
    finishedFor.current = engineRef.current;
    engineRef.current?.pause();
    pausedByLeave.current = false;
    setAbandoned(true);
    setLeave(false);
    goHome();
  };

  const backToSetup = () => {
    finishRun.current++;
    engineRef.current = null;
    setEngine(null);
    setRound(null);
    setFinish(null);
    setAgainError(null);
    setAbandoned(false);
    setLeave(false);
    setPhase('setup');
  };

  const goHome = () => {
    if (router.canGoBack()) router.back();
    else router.replace('/');
  };

  // ---------- นับ 3 จบ → เริ่มจับเวลาเล่น ----------
  const roundForReady = round;
  const onReadyDone = useCallback(() => {
    if (!roundForReady) return;
    const e = createHeadsEngine({ cards: roundForReady.deck.players, seconds: roundForReady.seconds, flashMs: ANSWER_FLASH_MS });
    engineRef.current = e;
    setEngine(e);
    setPhase('play');
  }, [roundForReady]);

  const inRound = phase === 'ready' || phase === 'play';
  const landscape = inRound || phase === 'timeup';

  // เซ็นเซอร์เอียง: เริ่มตั้งแต่นับ 3 (ตัวตรวจต้องเห็นเครื่องตั้งตรงก่อนถึงจะนับ) · ไม่ได้/ไม่ได้สิทธิ์ = ใช้ปุ่มแตะต่อ
  useEffect(() => {
    if (!inRound) return undefined;
    let stop: (() => void) | null = null;
    let cancelled = false;
    void device.startTilt((u) => engineRef.current?.feedTilt(u)).then((s) => {
      if (cancelled) {
        s?.();
        return;
      }
      stop = s;
      setSensor(s ? 'ok' : 'none');
    });
    return () => {
      cancelled = true;
      stop?.();
    };
  }, [inRound, device]);

  // แนวนอนเฉพาะจอเล่น (ready → play → timeup) แล้วล็อกกลับแนวตั้งเมื่อออก/ไปสรุป (RM-19 3.6)
  useEffect(() => {
    if (!landscape) return undefined;
    void device.lockLandscape();
    return () => {
      void device.lockPortrait();
    };
  }, [landscape, device]);

  // จอไม่ดับระหว่างรอบ
  useEffect(() => {
    if (!inRound) return undefined;
    void device.keepAwake(true);
    return () => {
      void device.keepAwake(false);
    };
  }, [inRound, device]);

  // AppState ไม่ active (สายเข้า · สลับแอป · ล็อกจอ): กำลังเล่น → พัก (เวลาหยุด · ไม่รับคำตอบ · ต้องกด "เล่นต่อ") · ตอนนับ 3 → เริ่มนับใหม่ (UX-58)
  useEffect(() => {
    if (!inRound) return undefined;
    return device.watchActive((active) => {
      if (active) return;
      if (engineRef.current) engineRef.current.pause();
      else setReadyEpoch((n) => n + 1);
    });
  }, [inRound, device]);

  // ---------- /finish: เฉพาะรอบที่เล่นจนจบ ----------
  const runFinish = useCallback(async () => {
    if (!round) return;
    const run = ++finishRun.current;
    setFinish({ status: 'saving' });
    const outcome = await submitFinish(services.api, round.deck.deckToken);
    if (!mounted.current || run !== finishRun.current) return;
    if (outcome.kind === 'done') {
      setFinish({ status: 'done', granted: outcome.granted, newlyGranted: outcome.newlyGranted });
      // guest ถูกใส่กรอบให้เอง — ดึงโปรไฟล์ใหม่ให้หน้าแรก/โปรไฟล์เห็นกรอบ
      if (outcome.newlyGranted) void services.user.refresh();
    } else if (outcome.kind === 'notCounted') setFinish({ status: 'notCounted' });
    else setFinish({ status: 'failed' });
  }, [round, services.api, services.user]);

  // รอบจบ (หมดเวลา/การ์ดหมด) → จอหมดเวลา
  useEffect(() => {
    if (phase !== 'play' || !engine) return undefined;
    const check = () => {
      if (engine.get().status !== 'ended') return;
      leaveOpenRef.current = false;
      setLeaveOpen(false);
      setPhase('timeup');
      // /finish เฉพาะรอบที่เล่นจนจบ (ครั้งเดียวต่อรอบ) · ผลแสดงที่จอสรุป
      if (finishedFor.current !== engine) {
        finishedFor.current = engine;
        void runFinish();
      }
    };
    check();
    return engine.subscribe(check);
  }, [phase, engine, runFinish]);

  // ปุ่มย้อนกลับของ Android: นับ 3 = ยกเลิก · กำลังเล่น/พัก = กล่องยืนยันเดียวกับปุ่ม ออก (UX-54) · หมดเวลา = ไม่ทำอะไร
  useEffect(() => {
    if (phase === 'setup' || phase === 'summary') return undefined;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (phase === 'ready') backToSetup();
      else if (phase === 'play') openLeave();
      return true;
    });
    return () => sub.remove();
    // openLeave/backToSetup อ่านค่าจาก ref + setState เท่านั้น (ไม่ยึดค่า render เก่า) จึงปลอดภัยที่จะไม่ใส่ใน deps
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase]);

  const frameAssetUrl = useMemo(() => assetUrls.get(BETA_FRAME_CODE) ?? null, [assetUrls]);

  if (abandoned) return null; // ออกแล้ว: ไม่วาดอะไร (ไม่ให้จอพัก/จอเล่นกะพริบระหว่างถอยกลับ)

  return (
    <>
      {phase === 'setup' ? (
        <HeadsUpSetup
          categories={categories}
          selected={selected}
          seconds={seconds}
          starting={starting}
          startError={startError}
          onToggle={toggle}
          onSeconds={setSeconds}
          onStart={() => void start()}
          onRetry={retryCategories}
          onBack={goHome}
        />
      ) : null}
      {phase === 'ready' && round ? (
        <HeadsUpReady key={readyEpoch} summary={`${round.label} · ${round.seconds} วินาที`} sensor={sensor} onDone={onReadyDone} onCancel={backToSetup} />
      ) : null}
      {phase === 'play' && engine ? <HeadsUpPlay engine={engine} sensor={sensor} onLeave={openLeave} /> : null}
      {phase === 'timeup' && es ? <HeadsUpTimeUp reason={es.endReason ?? 'time'} onView={() => setPhase('summary')} /> : null}
      {phase === 'summary' && es && round ? (
        <HeadsUpSummary
          judged={es.judged}
          hits={es.hits}
          passes={es.passes}
          seconds={round.seconds}
          finish={finish ?? { status: 'saving' }}
          frameEnabled={features.betaFrame}
          isMember={user?.kind === 'member'}
          userName={user?.publicName}
          avatar={user?.avatar}
          frameAssetUrl={frameAssetUrl}
          againBusy={againBusy}
          againError={againError}
          onRetryFinish={() => void runFinish()}
          onProfile={() => router.push('/profile')}
          onAgain={() => void playAgain()}
          onSettings={backToSetup}
          onHome={goHome}
        />
      ) : null}
      <ConfirmDialog
        testID="headsup-leave-dialog"
        visible={leaveOpen}
        title="ออกจากเกมนี้?"
        message="ออกก่อนหมดเวลา เกมนี้จะไม่นับว่าเล่นจบ"
        confirmLabel="ออกจากเกม"
        destructive
        onCancel={cancelLeave}
        onConfirm={confirmLeave}
      />
    </>
  );
}
