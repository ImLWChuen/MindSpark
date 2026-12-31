import { useCallback, useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { ArrowLeft, Camera, ImageUp, KeyRound, QrCode, Sparkles, X } from 'lucide-react';
import type { Student } from '@shared/models/index.js';
import type { User } from '@shared/models/user.model.js';
import { learnerAuthService } from '@service/learner_auth/index.js';
import { profileService } from '@service/profile_service/index.js';
import { parseMindSparkQrPayload } from '@ui/profile_management/QRScannerModal.js';
import './LearnerHome.css';

export interface LearnerLoginScreenProps {
  initialQrToken?: string;
  permissionNotice?: string | null;
  onLoginSuccess: (student: Student) => void;
  onStaffLoginSuccess?: (user: User) => void;
  onBackToEducatorLogin: () => void;
}

/**
 * Extracts the raw QR token from either a full magic link
 * (e.g. https://app.example/#/learner-login?qr=...) or a bare token string.
 */
function extractQrToken(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  const match = /[?&#]qr=([^&#]+)/i.exec(trimmed);
  if (match?.[1]) {
    try {
      return decodeURIComponent(match[1]).trim();
    } catch {
      return match[1].trim();
    }
  }
  return trimmed;
}

export function LearnerLoginScreen({
  initialQrToken,
  permissionNotice,
  onLoginSuccess,
  onStaffLoginSuccess,
  onBackToEducatorLogin,
}: LearnerLoginScreenProps) {
  const [mode, setMode] = useState<'pin' | 'qr'>(initialQrToken ? 'qr' : 'pin');
  const [username, setUsername] = useState('');
  const [pin, setPin] = useState('');
  const [qrToken, setQrToken] = useState(initialQrToken ?? '');
  const [showManualQr, setShowManualQr] = useState(false);
  const [scannerActive, setScannerActive] = useState(false);
  const [cameraStarting, setCameraStarting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);
  const cameraStartingRef = useRef(false);
  const cameraSessionRef = useRef(0);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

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

  useEffect(() => stopCamera, [stopCamera]);

  const submitQrToken = useCallback(
    async (raw: string) => {
      const parsed = parseMindSparkQrPayload(raw);
      if (!parsed) {
        setError('Could not read a valid QR sign-in code. Please try again.');
        return;
      }
      stopCamera();
      setError(null);
      setIsSubmitting(true);
      try {
        if (parsed.kind === 'staff') {
          const staffUser = await profileService.loginWithQrToken(parsed.token);
          if (onStaffLoginSuccess) {
            onStaffLoginSuccess(staffUser);
          } else {
            onBackToEducatorLogin();
          }
          return;
        }
        const student = await learnerAuthService.loginWithQrToken(parsed.token);
        onLoginSuccess(student);
      } catch (err) {
        setError(
          err instanceof Error
            ? err.message
            : 'This QR sign-in code is invalid or no longer active.',
        );
        setIsSubmitting(false);
      }
    },
    [onBackToEducatorLogin, onLoginSuccess, onStaffLoginSuccess, stopCamera],
  );

  // Auto-redeem QR token passed via deep link (#/learner-login?qr=...)
  useEffect(() => {
    if (!initialQrToken || !initialQrToken.trim()) return;
    let cancelled = false;
    setIsSubmitting(true);
    setError(null);
    learnerAuthService
      .loginWithQrToken(extractQrToken(initialQrToken))
      .then((student) => {
        if (!cancelled) onLoginSuccess(student);
      })
      .catch((err) => {
        if (!cancelled) {
          setError(
            err instanceof Error
              ? err.message
              : 'This QR code did not work. Please ask your teacher for a new one.',
          );
          setIsSubmitting(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [initialQrToken, onLoginSuccess]);

  const startCameraScan = useCallback(async () => {
    if (cameraStartingRef.current || streamRef.current) return;
    setError(null);
    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices ||
      typeof navigator.mediaDevices.getUserMedia !== 'function'
    ) {
      setError(
        'Camera is not available on this device. Try uploading the QR image or using Username & PIN.',
      );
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

      // Wait a tick for the video element to mount
      window.requestAnimationFrame(() => {
        if (scanSession !== cameraSessionRef.current) {
          return;
        }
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
                void submitQrToken(code.data);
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
        setError(
          'Camera permission was denied. Allow camera access, upload the QR image, or enter the code manually.',
        );
      }
    } finally {
      if (scanSession === cameraSessionRef.current) {
        cameraStartingRef.current = false;
        setCameraStarting(false);
      }
    }
  }, [stopCamera, submitQrToken]);

  async function handleImageUpload(e: ChangeEvent<HTMLInputElement>) {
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
        setError('No QR code found in that image. Try a clearer photo from your teacher.');
        return;
      }
      await submitQrToken(decoded.data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not read QR code from that image.');
    }
  }

  async function handleSubmitPin(e: FormEvent) {
    e.preventDefault();
    setError(null);

    if (!username.trim() || !pin.trim()) {
      setError('Please enter both your username and PIN.');
      return;
    }

    setIsSubmitting(true);
    try {
      const student = await learnerAuthService.loginWithUsernamePin(username, pin);
      onLoginSuccess(student);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to sign in right now. Please try again.',
      );
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleSubmitManualQr(e: FormEvent) {
    e.preventDefault();
    if (!qrToken.trim()) {
      setError('Please enter your QR sign-in code or link.');
      return;
    }
    await submitQrToken(qrToken);
  }

  return (
    <div className="ms-learner-login-page">
      <main className="ms-learner-login-card" aria-labelledby="learner-login-heading">
        <div style={{ textAlign: 'center', display: 'flex', flexDirection: 'column', gap: '6px' }}>
          <div
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              width: 56,
              height: 56,
              margin: '0 auto 4px',
              borderRadius: '18px',
              background: '#dbeafe',
              color: '#1d4ed8',
            }}
            aria-hidden="true"
          >
            <Sparkles size={28} />
          </div>
          <h1
            id="learner-login-heading"
            style={{ margin: 0, fontSize: '1.6rem', color: '#0f172a' }}
          >
            Student Practice
          </h1>
          <p style={{ margin: 0, color: '#475569', fontSize: '0.98rem' }}>
            Sign in to start today’s activities at home.
          </p>
        </div>

        {permissionNotice && (
          <div className="ms-learner-error" role="status">
            {permissionNotice}
          </div>
        )}

        <div className="ms-learner-login-tabs" role="tablist" aria-label="Sign-in method">
          <button
            type="button"
            role="tab"
            className="ms-learner-login-tab"
            aria-selected={mode === 'pin'}
            onClick={() => {
              stopCamera();
              setMode('pin');
              setError(null);
            }}
          >
            <KeyRound size={15} style={{ verticalAlign: 'middle', marginRight: 6 }} />
            Username &amp; PIN
          </button>
          <button
            type="button"
            role="tab"
            className="ms-learner-login-tab"
            aria-selected={mode === 'qr'}
            onClick={() => {
              setMode('qr');
              setError(null);
              void startCameraScan();
            }}
          >
            <QrCode size={15} style={{ verticalAlign: 'middle', marginRight: 6 }} />
            QR Code
          </button>
        </div>

        {mode === 'pin' ? (
          <form
            onSubmit={handleSubmitPin}
            style={{ display: 'flex', flexDirection: 'column', gap: 16 }}
          >
            <div className="ms-learner-field">
              <label htmlFor="learner-username">Username</label>
              <input
                id="learner-username"
                type="text"
                autoComplete="username"
                placeholder="e.g. ahmad.r"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                disabled={isSubmitting}
              />
            </div>
            <div className="ms-learner-field">
              <label htmlFor="learner-pin">PIN</label>
              <input
                id="learner-pin"
                type="password"
                autoComplete="current-password"
                placeholder="Enter your PIN"
                value={pin}
                onChange={(e) => setPin(e.target.value)}
                disabled={isSubmitting}
              />
            </div>

            {error && (
              <div className="ms-learner-error" role="alert">
                {error}
              </div>
            )}

            <button
              type="submit"
              className="ms-learner-start-btn"
              style={{ width: '100%', minHeight: 54 }}
              disabled={isSubmitting}
            >
              {isSubmitting ? 'Signing in…' : 'Start Learning'}
            </button>
          </form>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <canvas ref={canvasRef} style={{ display: 'none' }} aria-hidden="true" />
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              style={{ display: 'none' }}
              onChange={(e) => void handleImageUpload(e)}
            />

            {scannerActive ? (
              <div className="ms-qr-scanner-frame">
                <video
                  ref={videoRef}
                  playsInline
                  muted
                  className="ms-qr-scanner-video"
                  aria-label="Camera preview for scanning QR sign-in code"
                />
                <div className="ms-qr-scanner-guide" aria-hidden="true" />
                <button
                  type="button"
                  className="ms-qr-scanner-stop"
                  onClick={stopCamera}
                  aria-label="Stop camera"
                >
                  <X size={16} />
                  Stop Camera
                </button>
              </div>
            ) : (
              <button
                type="button"
                className="ms-learner-start-btn"
                style={{ width: '100%', minHeight: 58 }}
                disabled={isSubmitting || cameraStarting}
                onClick={() => void startCameraScan()}
              >
                <Camera size={22} aria-hidden="true" />
                {isSubmitting
                  ? 'Signing in…'
                  : cameraStarting
                    ? 'Starting camera…'
                    : 'Scan QR Code'}
              </button>
            )}

            <button
              type="button"
              className="ms-learner-action-btn"
              style={{ width: '100%' }}
              disabled={isSubmitting}
              onClick={() => fileInputRef.current?.click()}
            >
              <ImageUp size={18} aria-hidden="true" />
              Choose from Gallery
            </button>

            {error && (
              <div className="ms-learner-error" role="alert">
                {error}
              </div>
            )}

            <div style={{ textAlign: 'center' }}>
              <button
                type="button"
                className="ms-learner-manual-toggle"
                onClick={() => setShowManualQr((prev) => !prev)}
              >
                {showManualQr ? 'Hide manual code entry' : 'Enter code manually'}
              </button>
            </div>

            {showManualQr && (
              <form
                onSubmit={handleSubmitManualQr}
                style={{ display: 'flex', flexDirection: 'column', gap: 10 }}
              >
                <div className="ms-learner-field">
                  <label htmlFor="learner-qr-token">QR Sign-In Link or Code</label>
                  <input
                    id="learner-qr-token"
                    type="text"
                    placeholder="Paste link or code from your teacher"
                    value={qrToken}
                    onChange={(e) => setQrToken(e.target.value)}
                    disabled={isSubmitting}
                  />
                </div>
                <button
                  type="submit"
                  className="ms-learner-next-btn"
                  style={{ width: '100%', minHeight: 46 }}
                  disabled={isSubmitting}
                >
                  {isSubmitting ? 'Signing in…' : 'Sign In With Code'}
                </button>
              </form>
            )}
          </div>
        )}

        <button
          type="button"
          className="ms-learner-back-link"
          onClick={() => {
            stopCamera();
            onBackToEducatorLogin();
          }}
        >
          <ArrowLeft size={16} />
          Educator Sign-In
        </button>
      </main>
    </div>
  );
}
