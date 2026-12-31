import { useCallback, useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { createPortal } from 'react-dom';
import { Camera, ImageUp, Keyboard, QrCode, X } from 'lucide-react';
import type { Student } from '@shared/models/student.model.js';
import type { User } from '@shared/models/user.model.js';
import { learnerAuthService } from '@service/learner_auth/index.js';
import { profileService } from '@service/profile_service/index.js';
import './QRScannerModal.css';

export type ParsedQrSignIn =
  | { kind: 'staff'; token: string }
  | { kind: 'learner'; token: string }
  | null;

/**
 * Parses either a Staff QR link/token (`#/?staffQr=...`, `#/staff-login?qr=...`, or `msq_...`)
 * or a Student QR link/token (`#/learner-login?qr=...`, or bare learner token).
 */
export function parseMindSparkQrPayload(raw: string): ParsedQrSignIn {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  const staffParamMatch = /[?&#]staffQr=([^&#]+)/i.exec(trimmed);
  if (staffParamMatch?.[1]) {
    try {
      const token = decodeURIComponent(staffParamMatch[1]).trim();
      return token ? { kind: 'staff', token } : null;
    } catch {
      return { kind: 'staff', token: staffParamMatch[1].trim() };
    }
  }

  const qrParamMatch = /[?&#]qr=([^&#]+)/i.exec(trimmed);
  if (qrParamMatch?.[1]) {
    let token = qrParamMatch[1].trim();
    try {
      token = decodeURIComponent(token).trim();
    } catch {
      // Keep raw decoded value
    }
    if (!token) return null;
    if (/staff-login/i.test(trimmed) || token.startsWith('msq_')) {
      return { kind: 'staff', token };
    }
    return { kind: 'learner', token };
  }

  if (trimmed.startsWith('msq_')) {
    return { kind: 'staff', token: trimmed };
  }

  return { kind: 'learner', token: trimmed };
}

export interface QRScannerModalProps {
  open: boolean;
  onClose: () => void;
  onStaffLoginSuccess?: (user: User) => void;
  onLearnerLoginSuccess?: (student: Student) => void;
}

export function QRScannerModal({
  open,
  onClose,
  onStaffLoginSuccess,
  onLearnerLoginSuccess,
}: QRScannerModalProps) {
  const [scannerActive, setScannerActive] = useState(false);
  const [cameraStarting, setCameraStarting] = useState(false);
  const [cameraUnavailable, setCameraUnavailable] = useState(false);
  const [showManual, setShowManual] = useState(false);
  const [manualInput, setManualInput] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);
  const cameraStartingRef = useRef(false);
  const cameraSessionRef = useRef(0);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const closeBtnRef = useRef<HTMLButtonElement | null>(null);

  const stopCamera = useCallback(() => {
    cameraSessionRef.current += 1;
    cameraStartingRef.current = false;
    setCameraStarting(false);
    if (rafRef.current !== null) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.stop();
      }
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setScannerActive(false);
  }, []);

  const submitScannedPayload = useCallback(
    async (raw: string) => {
      const parsed = parseMindSparkQrPayload(raw);
      if (!parsed) {
        setError('Could not read a valid MindSpark QR sign-in code. Please try again.');
        return;
      }

      stopCamera();
      setError(null);
      setIsSubmitting(true);

      try {
        if (parsed.kind === 'staff') {
          const user = await profileService.loginWithQrToken(parsed.token);
          onClose();
          onStaffLoginSuccess?.(user);
          return;
        }

        const student = await learnerAuthService.loginWithQrToken(parsed.token);
        onClose();
        onLearnerLoginSuccess?.(student);
      } catch (err) {
        setError(
          err instanceof Error
            ? err.message
            : 'This QR sign-in code is invalid or no longer active.',
        );
        setIsSubmitting(false);
      }
    },
    [onClose, onLearnerLoginSuccess, onStaffLoginSuccess, stopCamera],
  );

  const startCameraScan = useCallback(async () => {
    if (cameraStartingRef.current || streamRef.current) return;
    setError(null);
    setCameraUnavailable(false);

    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices ||
      typeof navigator.mediaDevices.getUserMedia !== 'function'
    ) {
      setCameraUnavailable(true);
      return;
    }

    const scanSession = ++cameraSessionRef.current;
    cameraStartingRef.current = true;
    setCameraStarting(true);

    try {
      const [{ default: jsQR }, stream] = await Promise.all([
        import('jsqr'),
        navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' } },
          audio: false,
        }),
      ]);

      if (scanSession !== cameraSessionRef.current) {
        for (const track of stream.getTracks()) {
          track.stop();
        }
        return;
      }

      streamRef.current = stream;
      setScannerActive(true);

      window.requestAnimationFrame(() => {
        if (scanSession !== cameraSessionRef.current) return;
        const video = videoRef.current;
        if (!video) {
          stopCamera();
          return;
        }
        video.srcObject = stream;
        void video.play().catch(() => {
          // Autoplay handled by muted + playsInline
        });

        const scanFrame = () => {
          if (
            scanSession !== cameraSessionRef.current ||
            !streamRef.current ||
            !videoRef.current ||
            !canvasRef.current
          ) {
            return;
          }
          const v = videoRef.current;
          const c = canvasRef.current;
          if (v.readyState === v.HAVE_ENOUGH_DATA && v.videoWidth > 0 && v.videoHeight > 0) {
            c.width = v.videoWidth;
            c.height = v.videoHeight;
            const ctx = c.getContext('2d', { willReadFrequently: true });
            if (ctx) {
              ctx.drawImage(v, 0, 0, c.width, c.height);
              const imageData = ctx.getImageData(0, 0, c.width, c.height);
              const code = jsQR(imageData.data, imageData.width, imageData.height, {
                inversionAttempts: 'dontInvert',
              });
              if (code?.data) {
                void submitScannedPayload(code.data);
                return;
              }
            }
          }
          rafRef.current = window.requestAnimationFrame(scanFrame);
        };

        rafRef.current = window.requestAnimationFrame(scanFrame);
      });
    } catch {
      if (scanSession === cameraSessionRef.current) {
        stopCamera();
        setCameraUnavailable(true);
        setError(
          'Camera access was blocked or unavailable. Choose a QR pass from your gallery instead.',
        );
      }
    } finally {
      if (scanSession === cameraSessionRef.current) {
        cameraStartingRef.current = false;
        setCameraStarting(false);
      }
    }
  }, [stopCamera, submitScannedPayload]);

  // Immediately open camera as soon as the QR sign-in modal opens
  useEffect(() => {
    if (!open) {
      stopCamera();
      setError(null);
      setIsSubmitting(false);
      setShowManual(false);
      setManualInput('');
      return;
    }

    closeBtnRef.current?.focus();
    void startCameraScan();

    function handleKey(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        e.stopPropagation();
        stopCamera();
        onClose();
      }
    }
    window.addEventListener('keydown', handleKey);
    return () => {
      window.removeEventListener('keydown', handleKey);
      stopCamera();
    };
  }, [open, onClose, startCameraScan, stopCamera]);

  async function handleGalleryUpload(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setError(null);
    stopCamera();

    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(new Error('Could not read image file.'));
        reader.readAsDataURL(file);
      });

      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error('Could not load QR image.'));
        el.src = dataUrl;
      });

      const { default: jsQR } = await import('jsqr');
      const canvas = document.createElement('canvas');
      canvas.width = img.naturalWidth || img.width;
      canvas.height = img.naturalHeight || img.height;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Could not inspect image.');
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const decoded = jsQR(imageData.data, imageData.width, imageData.height);
      if (!decoded?.data) {
        setError('No QR code found in that image. Try a clearer photo or screenshot of the card.');
        return;
      }
      await submitScannedPayload(decoded.data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not read QR code from that image.');
    }
  }

  async function handleManualSubmit(e: FormEvent) {
    e.preventDefault();
    if (!manualInput.trim() || isSubmitting) return;
    await submitScannedPayload(manualInput);
  }

  if (!open || typeof document === 'undefined') return null;

  return createPortal(
    <div
      className="ms-qrscan-backdrop"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          stopCamera();
          onClose();
        }
      }}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-label="Sign in with QR Code"
        className="ms-qrscan-sheet"
      >
        <div className="ms-qrscan-head">
          <div className="ms-qrscan-head-copy">
            <span className="ms-qrscan-badge" aria-hidden="true">
              <QrCode size={18} strokeWidth={2.2} />
            </span>
            <div>
              <h2 className="ms-qrscan-title">Sign in with QR Code</h2>
              <p className="ms-qrscan-sub">
                Point your camera at a MindSpark educator or student pass, or choose from gallery.
              </p>
            </div>
          </div>
          <button
            ref={closeBtnRef}
            type="button"
            className="ms-qrscan-close"
            aria-label="Close QR scanner"
            onClick={() => {
              stopCamera();
              onClose();
            }}
          >
            <X size={20} strokeWidth={2.2} aria-hidden="true" />
          </button>
        </div>

        <canvas ref={canvasRef} style={{ display: 'none' }} aria-hidden="true" />
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          aria-label="Choose QR image from gallery"
          style={{ display: 'none' }}
          onChange={(e) => void handleGalleryUpload(e)}
        />

        <div className="ms-qrscan-viewport">
          {scannerActive ? (
            <>
              <video
                ref={videoRef}
                playsInline
                muted
                className="ms-qrscan-video"
                aria-label="Live camera preview for scanning MindSpark QR pass"
              />
              <div className="ms-qrscan-reticle" aria-hidden="true" />
            </>
          ) : (
            <div className="ms-qrscan-placeholder">
              <Camera size={32} strokeWidth={1.8} aria-hidden="true" />
              <span>
                {isSubmitting
                  ? 'Signing in…'
                  : cameraStarting
                    ? 'Starting camera…'
                    : cameraUnavailable
                      ? 'Camera unavailable on this browser'
                      : 'Camera paused'}
              </span>
              {!isSubmitting && !cameraStarting && (
                <button
                  type="button"
                  className="ms-qrscan-retry-cam"
                  onClick={() => void startCameraScan()}
                >
                  <Camera size={16} aria-hidden="true" />
                  <span>Open Camera</span>
                </button>
              )}
            </div>
          )}
        </div>

        {error && (
          <div role="alert" className="ms-qrscan-error">
            {error}
          </div>
        )}

        <div className="ms-qrscan-actions">
          <button
            type="button"
            className="ms-qrscan-btn ms-qrscan-btn--gallery"
            disabled={isSubmitting}
            onClick={() => fileInputRef.current?.click()}
          >
            <ImageUp size={18} strokeWidth={2.2} aria-hidden="true" />
            <span>Choose from Gallery</span>
          </button>

          <button
            type="button"
            className="ms-qrscan-manual-link"
            onClick={() => setShowManual((prev) => !prev)}
          >
            <Keyboard size={15} aria-hidden="true" />
            <span>{showManual ? 'Hide manual code entry' : 'Enter code or link manually'}</span>
          </button>
        </div>

        {showManual && (
          <form onSubmit={(e) => void handleManualSubmit(e)} className="ms-qrscan-manual-form">
            <input
              type="text"
              aria-label="QR sign-in link or code"
              autoCapitalize="none"
              autoCorrect="off"
              placeholder="Paste MindSpark QR link or code"
              value={manualInput}
              onChange={(e) => setManualInput(e.target.value)}
              disabled={isSubmitting}
              className="ms-qrscan-manual-input"
            />
            <button
              type="submit"
              className="ms-qrscan-btn ms-qrscan-btn--primary"
              disabled={isSubmitting || !manualInput.trim()}
            >
              {isSubmitting ? 'Signing in…' : 'Continue'}
            </button>
          </form>
        )}
      </section>
    </div>,
    document.body,
  );
}
