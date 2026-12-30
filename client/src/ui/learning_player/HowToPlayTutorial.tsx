import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Pause, Play, RotateCcw, SkipForward } from 'lucide-react';
import type { DevelopmentalTier } from '@shared/models/index.js';
import { useI18n } from '@shared/i18n/index.js';
import { CartoonArt, Confetti, SparkBuddy, TapHand } from './artwork/index.js';
import { preloadVoiceClips, speakPrompt, stopSpeech } from './audioPrompt.js';
import {
  buildTryLine,
  READY_LINE,
  resolveHowToPlayScript,
  TEEN_INTRO_LINE,
  TRY_AGAIN_LINE,
  type DemoCue,
  type DemoQuestion,
  type Shot,
  type TutorialActivity,
} from './howToPlayScript.js';
import './HowToPlayTutorial.css';

const PAUSE_AFTER_SPEECH_MS = 180;
/** Everyday talking speed: short tutorial lines do not need the slower pace used for questions */
const NARRATION_SPEED = 1.12;
/** Some browsers never report the end of speech, so do not wait on it for ever. */
const SPEECH_TIMEOUT_MS = 12000;
const READY_MIN_MS = 1500;

/** Reading time for a caption when there is no voice to follow. */
function silentReadingMs(line: string, minMs: number): number {
  return Math.max(minMs, 600 + line.split(/\s+/).length * 380);
}

export interface HowToPlayTutorialProps {
  activity: TutorialActivity;
  audioEnabled: boolean;
  narrationVolume?: number;
  reduceMotion?: boolean;
  tier?: DevelopmentalTier;
  /** Learner's extra response time, added to the main teaching moments */
  extraTimeMs?: number;
  onFinish: () => void;
}

/**
 * How to play, told as a short narrated cartoon video: Sparky asks, thinks aloud, and taps
 * the answer. It then waits for as long as the learner needs to try one, and starts the
 * activity. It is drawn live rather than filmed, so it is sharp on every screen, works
 * offline, and follows the learner's language, text size and motion settings.
 */
export function HowToPlayTutorial({
  activity,
  audioEnabled,
  narrationVolume = 80,
  reduceMotion = false,
  tier = 'PRIMARY',
  extraTimeMs = 0,
  onFinish,
}: HowToPlayTutorialProps) {
  const { t, locale } = useI18n();
  const { code, type, title } = activity;
  const { watch, tryIt, shots } = useMemo(
    () => resolveHowToPlayScript({ code, type }),
    [code, type],
  );
  /** Position in the video: every shot, then the learner's try, then the send-off */
  const [position, setPosition] = useState(0);
  const [paused, setPaused] = useState(false);
  const [triedWrong, setTriedWrong] = useState(false);
  const captionRef = useRef<HTMLParagraphElement | null>(null);
  const onFinishRef = useRef(onFinish);
  onFinishRef.current = onFinish;

  const shot: Shot | undefined = shots[position];
  const step = shot ? 'WATCH' : position === shots.length ? 'TRY' : 'READY';
  const isTeen = tier === 'TEEN';

  const line = shot
    ? isTeen && shot.scene === 'TITLE'
      ? TEEN_INTRO_LINE
      : shot.line
    : step === 'READY'
      ? READY_LINE
      : triedWrong
        ? TRY_AGAIN_LINE
        : buildTryLine(tryIt);
  const caption = line[locale];
  const minMs = shot?.minMs ?? READY_MIN_MS;
  const lingerMs = shot?.linger ? extraTimeMs : 0;

  const upcomingLines = useMemo(
    () => [...shots.map((s) => s.line.en), buildTryLine(tryIt).en, READY_LINE.en],
    [shots, tryIt],
  );
  useEffect(() => {
    if (audioEnabled && locale === 'en') preloadVoiceClips(upcomingLines);
  }, [audioEnabled, locale, upcomingLines]);

  useEffect(() => {
    if (paused) return;
    const timers: number[] = [];
    const after = (ms: number, run: () => void) => timers.push(window.setTimeout(run, ms));
    let minTimePassed = false;
    let speechDone = true;
    let moved = false;

    function moveOn() {
      if (moved || !minTimePassed || !speechDone) return;
      moved = true;
      if (step === 'READY') onFinishRef.current();
      else setPosition((current) => current + 1);
    }
    function finishSpeech() {
      speechDone = true;
      moveOn();
    }

    const isSpeaking =
      audioEnabled &&
      speakPrompt(caption, true, true, {
        volume: narrationVolume,
        rate: 1,
        clipRate: NARRATION_SPEED,
        onEnd: () => after(PAUSE_AFTER_SPEECH_MS, finishSpeech),
      }).started;

    if (step !== 'TRY') {
      if (isSpeaking) {
        speechDone = false;
        after(SPEECH_TIMEOUT_MS, finishSpeech);
      }
      after((isSpeaking ? minMs : silentReadingMs(caption, minMs)) + lingerMs, () => {
        minTimePassed = true;
        moveOn();
      });
    }

    return () => {
      moved = true;
      timers.forEach((timer) => window.clearTimeout(timer));
      stopSpeech();
    };
  }, [position, step, caption, minMs, lingerMs, paused, audioEnabled, narrationVolume]);

  useEffect(() => {
    // The play button is gone once it is the learner's turn, so give focus somewhere sensible
    if (step === 'TRY') captionRef.current?.focus({ preventScroll: true });
  }, [step]);

  function handleTry(index: number) {
    if (index === tryIt.correctIndex) setPosition(shots.length + 1);
    else setTriedWrong(true);
  }

  function handleWatchAgain() {
    setTriedWrong(false);
    setPaused(false);
    setPosition(0);
  }

  const isCelebrating = step === 'READY' || Boolean(shot?.answered);
  const lastPosition = shots.length + 1;

  return (
    <section
      className="lp-video"
      aria-label={t('tutorial.title')}
      data-testid="how-to-play-tutorial"
      data-step={step}
      data-shot={shot?.id}
      data-reduce-motion={reduceMotion ? 'true' : 'false'}
      data-paused={paused ? 'true' : 'false'}
    >
      <div className={`lp-video-screen lp-video-screen--${type.toLowerCase()}`}>
        <VideoBackdrop />

        {shot?.scene === 'TITLE' || step === 'READY' ? (
          <div className="lp-video-title" key={step}>
            {shot && <h3 className="lp-video-name">{title}</h3>}
            {isTeen ? (
              <span className="lp-video-title-icon" aria-hidden="true">
                <Play size={64} fill="currentColor" />
              </span>
            ) : (
              <span className={`lp-video-host ${isCelebrating ? 'lp-jump' : 'lp-bob'}`}>
                <SparkBuddy pose={isCelebrating ? 'cheer' : 'wave'} size={220} />
              </span>
            )}
          </div>
        ) : (
          <DemoScene
            key={step}
            question={shot ? watch : tryIt}
            shot={shot}
            triedWrong={triedWrong}
            onChoose={shot ? undefined : handleTry}
          />
        )}

        {isCelebrating && <Confetti />}

        <div className="lp-video-caption-row">
          {!isTeen && shot?.scene !== 'TITLE' && step !== 'READY' && (
            <span className={`lp-video-guide ${shot?.answered ? 'lp-jump' : 'lp-bob'}`}>
              <SparkBuddy
                pose={shot?.answered ? 'cheer' : shot?.focus ? 'point' : 'wave'}
                size={120}
              />
            </span>
          )}
          <p
            ref={captionRef}
            tabIndex={-1}
            aria-live="polite"
            className={`lp-video-caption${caption.length > 62 ? ' lp-video-caption--long' : ''}`}
          >
            {caption}
          </p>
        </div>

        {paused && (
          <button
            type="button"
            className="lp-video-big-play"
            aria-label={t('tutorial.play')}
            onClick={() => setPaused(false)}
          >
            <Play size={64} fill="currentColor" aria-hidden="true" />
          </button>
        )}
      </div>

      <div className="lp-video-controls">
        {step === 'WATCH' && (
          <button
            type="button"
            className="btn lp-video-btn"
            aria-label={t(paused ? 'tutorial.play' : 'tutorial.pause')}
            onClick={() => setPaused((prev) => !prev)}
          >
            {paused ? (
              <Play size={26} fill="currentColor" aria-hidden="true" />
            ) : (
              <Pause size={26} fill="currentColor" aria-hidden="true" />
            )}
          </button>
        )}
        {step === 'TRY' && (
          <button type="button" className="btn lp-video-btn" onClick={handleWatchAgain}>
            <RotateCcw size={24} strokeWidth={2.6} aria-hidden="true" />
            <span>{t('tutorial.watchAgain')}</span>
          </button>
        )}
        <div className="lp-video-progress" aria-hidden="true">
          <span style={{ width: `${((position + 1) / (lastPosition + 1)) * 100}%` }} />
        </div>
        {step !== 'READY' && (
          <button type="button" className="btn lp-video-btn" onClick={onFinish}>
            <span>{t('tutorial.skip')}</span>
            <SkipForward size={22} fill="currentColor" aria-hidden="true" />
          </button>
        )}
      </div>
    </section>
  );
}

function VideoBackdrop() {
  return (
    <svg
      className="lp-video-backdrop"
      viewBox="0 0 320 180"
      preserveAspectRatio="xMidYMid slice"
      aria-hidden="true"
    >
      <circle cx="160" cy="84" r="98" className="lp-video-glow" />
      <g className="lp-video-clouds" fill="#FFFFFF" opacity="0.9">
        <path d="M26 34C16 34 14 21 24 19C25 8 41 6 45 16C56 13 61 28 51 34Z" />
        <path d="M268 28C259 28 257 17 266 15C267 6 281 4 284 13C294 10 298 24 289 28Z" />
      </g>
      <path
        className="lp-video-hill-far"
        d="M-200 142C-100 112 -40 112 0 138C40 108 92 112 138 138C190 108 262 106 320 142C400 112 460 112 540 142V240H-200Z"
      />
      <path
        className="lp-video-hill-near"
        d="M-200 160C-120 144 -60 144 0 164C70 140 128 150 176 162C226 146 280 148 320 160C400 144 460 146 540 160V240H-200Z"
      />
    </svg>
  );
}

/** Short answers such as "3" are drawn huge; whole phrases have to fit their card. */
function optionTextClass(label: string, hasPicture: boolean): string {
  if (hasPicture) return label.length > 12 ? 'lp-video-word lp-video-word--long' : 'lp-video-word';
  if (label.length <= 2) return 'lp-video-number';
  return label.length <= 6 ? 'lp-video-number lp-video-number--wide' : 'lp-video-phrase';
}

/** What the question is about: pictures (counted, numbered or in a pattern), a letter or a sign. */
function CueBoard({ cue, shot }: { cue: DemoCue; shot?: Shot }) {
  const { locale } = useI18n();
  const { motifs = [], sign, letter } = cue;
  const className = [
    'lp-video-cue',
    shot?.focus === 'CUE' ? 'lp-video-focus' : '',
    motifs.includes('gap') ? 'lp-video-cue--row' : motifs.length > 3 ? 'lp-video-cue--many' : '',
    sign && motifs.length > 0 ? 'lp-video-cue--signed' : '',
  ];
  return (
    <div className={className.filter(Boolean).join(' ')}>
      {letter && <span className="lp-video-letter">{letter}</span>}
      {motifs.map((motif, idx) => {
        const isBeingCounted = shot?.focus === 'CUE' && idx + 1 === shot.counted;
        const hasNumber = cue.numbered || idx < (shot?.counted ?? 0);
        return (
          <span
            key={idx}
            className={`lp-video-cue-item${isBeingCounted ? ' lp-video-cue-item--now' : ''}`}
            style={{ animationDelay: `${idx * 180}ms` }}
          >
            {motif === 'gap' ? (
              <span className="lp-video-gap">?</span>
            ) : (
              <CartoonArt motif={motif} colorHex={cue.colorHex} size={120} />
            )}
            {hasNumber && <b className="lp-video-count">{idx + 1}</b>}
          </span>
        );
      })}
      {sign && <span className="lp-video-sign">{sign[locale]}</span>}
    </div>
  );
}

function DemoScene({
  question,
  shot,
  triedWrong,
  onChoose,
}: {
  question: DemoQuestion;
  shot?: Shot;
  triedWrong: boolean;
  onChoose?: (index: number) => void;
}) {
  const { t, locale } = useI18n();
  const prompt = question.prompt[locale];
  const showOptions = !shot || Boolean(shot.showOptions);

  return (
    <div className="lp-video-demo">
      <h3 className={`lp-video-prompt${prompt.length > 34 ? ' lp-video-prompt--long' : ''}`}>
        {prompt}
      </h3>
      <CueBoard cue={question.cue} shot={shot} />

      <div
        className={`lp-video-options${showOptions ? '' : ' lp-video-options--hidden'}`}
        role="group"
        aria-label={prompt}
        aria-hidden={showOptions ? undefined : true}
      >
        {question.options.map((option, idx) => {
          const isCorrect = idx === question.correctIndex;
          const className = [
            'lp-video-option',
            shot?.focus === 'ANSWER' && isCorrect && !shot.hand ? 'lp-video-focus' : '',
            shot?.answered && isCorrect ? 'lp-video-option--correct' : '',
            triedWrong && isCorrect ? 'lp-tutorial-glow' : '',
          ];
          return (
            <button
              key={option.label.en}
              type="button"
              className={className.filter(Boolean).join(' ')}
              disabled={!onChoose}
              onClick={() => onChoose?.(idx)}
            >
              {option.motif && (
                <span className="lp-video-pictures" data-count={option.repeat}>
                  {Array.from({ length: option.repeat ?? 1 }, (_, n) => (
                    <CartoonArt
                      key={n}
                      motif={option.motif!}
                      colorHex={option.colorHex}
                      size={120}
                    />
                  ))}
                </span>
              )}
              <span className={optionTextClass(option.label[locale], Boolean(option.motif))}>
                {option.label[locale]}
              </span>
              {shot?.answered && isCorrect && (
                <span className="lp-video-tick" aria-label={t('tutorial.correct')} role="img">
                  <Check size={28} strokeWidth={4} aria-hidden="true" />
                </span>
              )}
              {shot?.hand && isCorrect && (
                <span className="lp-tutorial-hand" aria-hidden="true">
                  <TapHand size={92} />
                </span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}
