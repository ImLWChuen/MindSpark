import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import QRCode from 'qrcode';
import { Check, Copy, Download, Printer, X } from 'lucide-react';
import {
  LearnerAvatar,
  isUploadedAvatarImage,
  resolveAvatarPreset,
} from '@ui/educator_dashboard/LearnerAvatar.js';
import './QRIdentityCard.css';

export interface QRIdentityCardMetaItem {
  label: string;
  value: string;
}

export interface QRIdentityCardProps {
  role: 'educator' | 'student';
  /** Optional student ID used to deterministically match the learner's animal/insect avatar preset. */
  studentId?: string;
  fullName: string;
  primarySubtitle: string;
  organization?: string;
  badgeTag?: string;
  avatarUrl?: string | null;
  avatarPreset?: string | null;
  avatarColor?: string;
  qrValue: string;
  qrCaption?: string;
  metaLeft?: QRIdentityCardMetaItem[];
  metaRight?: QRIdentityCardMetaItem[];
  footerLeft?: string;
  footerRight?: string;
  /** Optional pre-computed QR code data URL. If omitted, generated automatically from `qrValue`. */
  qrDataUrl?: string | null;
}

export interface QRIdentityCardModalProps extends QRIdentityCardProps {
  open: boolean;
  onClose: () => void;
  modalTitle?: string;
}

export interface QRIdentityCardPrintPortalProps extends QRIdentityCardProps {
  active: boolean;
  onDone: () => void;
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'MS';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0] ?? ''}${parts[parts.length - 1][0] ?? ''}`.toUpperCase();
}

function getFirstName(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return parts[0] || name.trim() || 'MindSpark';
}

function slugify(value: string): string {
  return (
    value
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || 'card'
  );
}

function loadImageSafe(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function drawTruncatedText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
) {
  if (ctx.measureText(text).width <= maxWidth) {
    ctx.fillText(text, x, y);
    return;
  }
  let trimmed = text;
  while (trimmed.length > 1 && ctx.measureText(`${trimmed}...`).width > maxWidth) {
    trimmed = trimmed.slice(0, -1);
  }
  ctx.fillText(`${trimmed}...`, x, y);
}

function drawLogoWithWhiteOutline(
  ctx: CanvasRenderingContext2D,
  logoImg: HTMLImageElement,
  x: number,
  y: number,
  size: number,
) {
  // Build a crisp white silhouette offscreen so the dark-blue MindSpark icon stands out on dark card backgrounds
  const pad = 6;
  const off = document.createElement('canvas');
  off.width = size + pad * 2;
  off.height = size + pad * 2;
  const octx = off.getContext('2d');
  if (octx) {
    octx.drawImage(logoImg, pad, pad, size, size);
    octx.globalCompositeOperation = 'source-in';
    octx.fillStyle = '#FFFFFF';
    octx.fillRect(0, 0, off.width, off.height);

    const offsets = [
      [-2.5, 0],
      [2.5, 0],
      [0, -2.5],
      [0, 2.5],
      [-1.8, -1.8],
      [1.8, -1.8],
      [-1.8, 1.8],
      [1.8, 1.8],
    ];
    for (const [ox, oy] of offsets) {
      ctx.drawImage(off, x - pad + ox, y - pad + oy);
    }
  }
  ctx.drawImage(logoImg, x, y, size, size);
}

function serializeSvgElementToDataUrl(svgEl: SVGSVGElement | null): string | null {
  if (!svgEl || typeof XMLSerializer === 'undefined') return null;
  try {
    const clone = svgEl.cloneNode(true) as SVGSVGElement;
    if (!clone.getAttribute('xmlns')) {
      clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
    }
    const raw = new XMLSerializer().serializeToString(clone);
    return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(raw)}`;
  } catch {
    return null;
  }
}

/**
 * Rasterizes the complete QR Identity Card (header geometry, MindSpark logo with crisp white outline,
 * real photo or student coloured animal/insect avatar, name, role, metadata, and scannable QR code)
 * to a 2x HiDPI PNG Blob without any external DOM-capture dependencies.
 */
export async function rasterizeIdentityCardToBlob(
  props: QRIdentityCardProps,
  resolvedQrDataUrl: string | null,
  avatarSvgDataUrl?: string | null,
): Promise<Blob> {
  const W = 760;
  const H = 1140;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Canvas 2D context is unavailable.');
  }

  const isEducator = props.role === 'educator';
  const primaryBg = isEducator ? '#1E3A8A' : '#2563EB';
  const accentColor = isEducator ? '#38BDF8' : '#FACC15';
  const textOnBg = '#FFFFFF';
  const subTextOnBg = isEducator ? '#DBEAFE' : '#EFF6FF';
  const orgText = props.organization || 'PPDK Universiti Sains Malaysia';
  const badgeTag = props.badgeTag || (isEducator ? 'EDUCATOR PASS' : 'LEARNER PASS');

  // Outer card background
  ctx.fillStyle = primaryBg;
  drawRoundedRect(ctx, 0, 0, W, H, 40);
  ctx.fill();
  ctx.save();
  drawRoundedRect(ctx, 0, 0, W, H, 40);
  ctx.clip();

  // Top geometric accent blocks
  ctx.fillStyle = accentColor;
  ctx.fillRect(0, 0, 128, 128);
  ctx.fillRect(0, 290, 92, 180);
  ctx.fillRect(360, 0, 108, 110);

  // Subtle checkerboard pixel accents on top-right
  ctx.fillStyle = 'rgba(255, 255, 255, 0.16)';
  const tile = 32;
  const gridX = 532;
  const gridY = 176;
  for (let r = 0; r < 5; r += 1) {
    for (let c = 0; c < 5; c += 1) {
      if ((r + c) % 2 === 0) {
        ctx.fillRect(gridX + c * tile, gridY + r * tile, tile - 2, tile - 2);
      }
    }
  }

  // Top-right MindSpark brand badge with white-outlined logo
  ctx.fillStyle = 'rgba(255, 255, 255, 0.18)';
  drawRoundedRect(ctx, 474, 44, 238, 62, 31);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.28)';
  ctx.lineWidth = 2;
  ctx.stroke();

  const logoImg = await loadImageSafe('/assets/mindspark-logo-icon.svg');
  if (logoImg) {
    drawLogoWithWhiteOutline(ctx, logoImg, 494, 54, 42);
  }
  ctx.fillStyle = '#FFFFFF';
  ctx.font = '700 28px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
  ctx.textBaseline = 'middle';
  ctx.fillText('MindSpark', logoImg ? 548 : 522, 76);

  // Role tag pill
  ctx.fillStyle = accentColor;
  drawRoundedRect(ctx, 496, 120, 216, 38, 19);
  ctx.fill();
  ctx.fillStyle = '#0F172A';
  ctx.font = '800 17px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(badgeTag, 604, 140);
  ctx.textAlign = 'left';

  // Portrait frame (top-left)
  const avatarX = 56;
  const avatarY = 72;
  const avatarSize = 360;
  ctx.save();
  drawRoundedRect(ctx, avatarX, avatarY, avatarSize, avatarSize, 32);
  ctx.fillStyle = '#FFFFFF';
  ctx.fill();
  ctx.clip();

  const effectivePhoto =
    props.avatarUrl && isUploadedAvatarImage(props.avatarUrl) ? props.avatarUrl : props.avatarUrl;
  const avatarImg = effectivePhoto ? await loadImageSafe(effectivePhoto) : null;

  if (avatarImg) {
    const scale = Math.max(avatarSize / avatarImg.width, avatarSize / avatarImg.height);
    const drawW = avatarImg.width * scale;
    const drawH = avatarImg.height * scale;
    const dx = avatarX + (avatarSize - drawW) / 2;
    const dy = avatarY + (avatarSize - drawH) / 2;
    ctx.drawImage(avatarImg, dx, dy, drawW, drawH);
  } else if (props.role === 'student') {
    const preset = resolveAvatarPreset(
      props.studentId || props.fullName || 'learner',
      props.avatarColor,
      props.avatarPreset,
    );
    const grad = ctx.createLinearGradient(
      avatarX,
      avatarY,
      avatarX + avatarSize,
      avatarY + avatarSize,
    );
    grad.addColorStop(0, preset.bgLight);
    grad.addColorStop(0.54, preset.bgLight);
    grad.addColorStop(1, preset.bgAccent);
    ctx.fillStyle = grad;
    ctx.fillRect(avatarX, avatarY, avatarSize, avatarSize);

    const presetSvgImg = avatarSvgDataUrl ? await loadImageSafe(avatarSvgDataUrl) : null;
    if (presetSvgImg) {
      ctx.drawImage(presetSvgImg, avatarX, avatarY, avatarSize, avatarSize);
    } else {
      ctx.fillStyle = preset.iconPrimary;
      ctx.font = '800 128px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(getInitials(props.fullName), avatarX + avatarSize / 2, avatarY + avatarSize / 2);
      ctx.textAlign = 'left';
    }
  } else {
    ctx.fillStyle = props.avatarColor || '#3B82F6';
    ctx.fillRect(avatarX, avatarY, avatarSize, avatarSize);
    ctx.fillStyle = '#FFFFFF';
    ctx.font = '800 128px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(getInitials(props.fullName), avatarX + avatarSize / 2, avatarY + avatarSize / 2);
    ctx.textAlign = 'left';
  }
  ctx.restore();

  // Crisp white border around portrait
  ctx.strokeStyle = '#FFFFFF';
  ctx.lineWidth = 8;
  drawRoundedRect(ctx, avatarX, avatarY, avatarSize, avatarSize, 32);
  ctx.stroke();

  // Display First Name & Full Name
  const firstName = getFirstName(props.fullName);
  ctx.fillStyle = textOnBg;
  ctx.textBaseline = 'alphabetic';
  ctx.font = '800 72px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
  drawTruncatedText(ctx, firstName, 56, 518, 648);

  ctx.fillStyle = subTextOnBg;
  ctx.font = '600 28px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
  drawTruncatedText(ctx, props.fullName, 56, 560, 648);

  ctx.fillStyle = accentColor;
  ctx.font = '700 23px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
  drawTruncatedText(ctx, props.primarySubtitle, 56, 600, 648);

  // Subtle horizontal divider
  ctx.fillStyle = 'rgba(255, 255, 255, 0.22)';
  ctx.fillRect(56, 626, 648, 2);

  // Lower white panel holding metadata + scannable QR code
  ctx.fillStyle = '#FFFFFF';
  drawRoundedRect(ctx, 48, 654, 664, 386, 28);
  ctx.fill();

  // Left column metadata inside white panel
  const allMeta = [...(props.metaLeft ?? []), ...(props.metaRight ?? [])].slice(0, 4);
  let metaY = 702;
  for (const item of allMeta) {
    ctx.fillStyle = '#64748B';
    ctx.font = '700 16px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
    ctx.fillText(item.label.toUpperCase(), 76, metaY);

    ctx.fillStyle = '#0F172A';
    ctx.font = '600 22px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
    drawTruncatedText(ctx, item.value, 76, metaY + 28, 326);
    metaY += 76;
  }

  // Right column QR Code
  const qrSize = 264;
  const qrX = 424;
  const qrY = 684;
  ctx.fillStyle = '#F8FAFC';
  drawRoundedRect(ctx, qrX - 12, qrY - 12, qrSize + 24, qrSize + 24, 22);
  ctx.fill();
  ctx.strokeStyle = '#E2E8F0';
  ctx.lineWidth = 2;
  ctx.stroke();

  const qrSrc =
    resolvedQrDataUrl ||
    (await QRCode.toDataURL(props.qrValue, {
      width: 320,
      margin: 1,
      errorCorrectionLevel: 'M',
      color: { dark: '#0F172A', light: '#FFFFFF' },
    }));
  const qrImg = await loadImageSafe(qrSrc);
  if (qrImg) {
    ctx.drawImage(qrImg, qrX, qrY, qrSize, qrSize);
  }

  ctx.fillStyle = '#475569';
  ctx.font = '600 17px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(props.qrCaption || 'Scan to sign in', qrX + qrSize / 2, qrY + qrSize + 44);
  ctx.textAlign = 'left';

  // Footer strip
  ctx.fillStyle = subTextOnBg;
  ctx.font = '600 20px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
  ctx.fillText(props.footerLeft || orgText, 56, 1096);
  ctx.textAlign = 'right';
  ctx.fillText(props.footerRight || 'MindSpark', W - 56, 1096);
  ctx.textAlign = 'left';

  ctx.restore();

  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error('Could not export card image.'));
    }, 'image/png');
  });
}

/**
 * Shared visual QR Identity Card component rendered identically for Educators and Students.
 */
export function QRIdentityCard({
  role,
  studentId,
  fullName,
  primarySubtitle,
  organization = 'PPDK Universiti Sains Malaysia',
  badgeTag,
  avatarUrl,
  avatarPreset,
  avatarColor = '#2563EB',
  qrValue,
  qrCaption,
  metaLeft = [],
  metaRight = [],
  footerLeft,
  footerRight = 'MindSpark',
  qrDataUrl: externalQrDataUrl,
}: QRIdentityCardProps) {
  const [generatedQr, setGeneratedQr] = useState<string | null>(externalQrDataUrl ?? null);

  useEffect(() => {
    if (externalQrDataUrl) {
      setGeneratedQr(externalQrDataUrl);
      return;
    }
    if (!qrValue) {
      setGeneratedQr(null);
      return;
    }
    let cancelled = false;
    void QRCode.toDataURL(qrValue, {
      width: 280,
      margin: 1,
      errorCorrectionLevel: 'M',
      color: { dark: '#0f172a', light: '#ffffff' },
    })
      .then((url) => {
        if (!cancelled) setGeneratedQr(url);
      })
      .catch(() => {
        if (!cancelled) setGeneratedQr(null);
      });
    return () => {
      cancelled = true;
    };
  }, [qrValue, externalQrDataUrl]);

  const effectiveTag = badgeTag || (role === 'educator' ? 'EDUCATOR PASS' : 'LEARNER PASS');
  const effectiveCaption = qrCaption || 'Scan to sign in';
  const firstName = getFirstName(fullName);
  const allMeta = [...metaLeft, ...metaRight].slice(0, 4);
  const hasRealPhoto = Boolean(avatarUrl && avatarUrl.trim().length > 0);

  return (
    <article
      className={`ms-qrid-card ms-qrid-card--${role}`}
      aria-label={`${fullName} MindSpark QR identity card`}
      data-testid="qr-identity-card"
    >
      <div className="ms-qrid-geo-tl" aria-hidden="true" />
      <div className="ms-qrid-geo-ml" aria-hidden="true" />
      <div className="ms-qrid-geo-tr" aria-hidden="true" />

      <div className="ms-qrid-top">
        <div className="ms-qrid-portrait">
          {hasRealPhoto ? (
            <img
              src={avatarUrl!}
              alt={`${fullName} profile photo`}
              className="ms-qrid-portrait-img"
            />
          ) : role === 'student' ? (
            <div className="ms-qrid-portrait-preset" data-testid="qr-student-avatar">
              <LearnerAvatar
                studentId={studentId || fullName}
                displayName={fullName}
                avatarColor={avatarColor}
                avatarPreset={avatarPreset}
                size={140}
                shape="rounded"
                style={{ width: '100%', height: '100%', borderRadius: 0 }}
              />
            </div>
          ) : (
            <div
              className="ms-qrid-portrait-initials"
              style={{ backgroundColor: avatarColor }}
              aria-hidden="true"
            >
              {getInitials(fullName)}
            </div>
          )}
        </div>

        <div className="ms-qrid-brand-col">
          <div className="ms-qrid-brand-pill">
            <img
              src="/assets/mindspark-logo-icon.svg"
              alt=""
              aria-hidden="true"
              className="ms-qrid-brand-icon"
            />
            <span>MindSpark</span>
          </div>
          <span className="ms-qrid-role-tag">{effectiveTag}</span>
          <div className="ms-qrid-pixel-grid" aria-hidden="true">
            {Array.from({ length: 16 }, (_, idx) => (
              <span
                key={idx}
                className={
                  (Math.floor(idx / 4) + (idx % 4)) % 2 === 0
                    ? 'ms-qrid-pixel ms-qrid-pixel--on'
                    : 'ms-qrid-pixel'
                }
              />
            ))}
          </div>
        </div>
      </div>

      <div className="ms-qrid-identity">
        <div className="ms-qrid-first-name">{firstName}</div>
        <div className="ms-qrid-full-name">{fullName}</div>
        <div className="ms-qrid-subtitle">{primarySubtitle}</div>
      </div>

      <div className="ms-qrid-body">
        <div className="ms-qrid-meta-list">
          {allMeta.map((item) => (
            <div key={item.label} className="ms-qrid-meta-item">
              <span className="ms-qrid-meta-label">{item.label}</span>
              <span className="ms-qrid-meta-val" title={item.value}>
                {item.value}
              </span>
            </div>
          ))}
        </div>

        <div className="ms-qrid-qr-panel">
          <div className="ms-qrid-qr-frame">
            {generatedQr ? (
              <img src={generatedQr} alt={`QR code for ${fullName}`} className="ms-qrid-qr-img" />
            ) : (
              <div className="ms-qrid-qr-placeholder" aria-busy="true">
                Generating…
              </div>
            )}
          </div>
          <span className="ms-qrid-qr-caption">{effectiveCaption}</span>
        </div>
      </div>

      <div className="ms-qrid-footer">
        <span>{footerLeft || organization}</span>
        <span>{footerRight}</span>
      </div>
    </article>
  );
}

/**
 * Print-only portal that immediately opens the browser Print dialog with ONLY the
 * complete QR Identity Card — no preview modal needed when clicking "Print Card".
 */
export function QRIdentityCardPrintPortal({
  active,
  onDone,
  ...cardProps
}: QRIdentityCardPrintPortalProps) {
  const [resolvedQr, setResolvedQr] = useState<string | null>(cardProps.qrDataUrl ?? null);

  useEffect(() => {
    if (!active) return;
    if (cardProps.qrDataUrl) {
      setResolvedQr(cardProps.qrDataUrl);
      return;
    }
    let cancelled = false;
    void QRCode.toDataURL(cardProps.qrValue, {
      width: 320,
      margin: 1,
      errorCorrectionLevel: 'M',
      color: { dark: '#0f172a', light: '#ffffff' },
    })
      .then((url) => {
        if (!cancelled) setResolvedQr(url);
      })
      .catch(() => {
        if (!cancelled) onDone();
      });
    return () => {
      cancelled = true;
    };
  }, [active, cardProps.qrValue, cardProps.qrDataUrl, onDone]);

  useEffect(() => {
    if (!active || !resolvedQr) return;
    document.body.classList.add('ms-printing-qr-card');
    let cleaned = false;
    const cleanup = () => {
      if (cleaned) return;
      cleaned = true;
      document.body.classList.remove('ms-printing-qr-card');
      onDone();
    };
    window.addEventListener('afterprint', cleanup);
    const frame = window.requestAnimationFrame(() => {
      window.requestAnimationFrame(() => {
        window.print();
      });
    });
    const fallbackTimer = window.setTimeout(cleanup, 1500);
    return () => {
      window.cancelAnimationFrame(frame);
      window.clearTimeout(fallbackTimer);
      window.removeEventListener('afterprint', cleanup);
      document.body.classList.remove('ms-printing-qr-card');
    };
  }, [active, resolvedQr, onDone]);

  if (!active || typeof document === 'undefined') return null;

  return createPortal(
    <div className="ms-qrid-print-only" aria-hidden="true">
      <QRIdentityCard {...cardProps} qrDataUrl={resolvedQr} />
    </div>,
    document.body,
  );
}

/**
 * Full-screen/sheet modal displaying the rendered `<QRIdentityCard />` with:
 * - Copy Image (iPadOS Safari-safe ClipboardItem Promise + graceful PNG download fallback)
 * - Print Card (isolated @media print portal preserving exact card colors)
 */
export function QRIdentityCardModal({
  open,
  onClose,
  modalTitle,
  ...cardProps
}: QRIdentityCardModalProps) {
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(cardProps.qrDataUrl ?? null);
  const [copyState, setCopyState] = useState<'idle' | 'copying' | 'copied' | 'downloaded'>('idle');
  const [feedbackMsg, setFeedbackMsg] = useState<string | null>(null);
  const [printing, setPrinting] = useState(false);
  const closeBtnRef = useRef<HTMLButtonElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    if (cardProps.qrDataUrl) {
      setQrDataUrl(cardProps.qrDataUrl);
      return;
    }
    let cancelled = false;
    void QRCode.toDataURL(cardProps.qrValue, {
      width: 320,
      margin: 1,
      errorCorrectionLevel: 'M',
      color: { dark: '#0f172a', light: '#ffffff' },
    })
      .then((url) => {
        if (!cancelled) setQrDataUrl(url);
      })
      .catch(() => {
        if (!cancelled) setQrDataUrl(null);
      });
    return () => {
      cancelled = true;
    };
  }, [open, cardProps.qrValue, cardProps.qrDataUrl]);

  useEffect(() => {
    if (!open) return;
    setCopyState('idle');
    setFeedbackMsg(null);
    closeBtnRef.current?.focus();

    function handleKey(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    }
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, onClose]);

  function triggerPngDownload(blob: Blob) {
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `mindspark-id-card-${slugify(cardProps.fullName)}.png`;
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  async function handleCopyImage() {
    if (copyState === 'copying') return;
    setCopyState('copying');
    setFeedbackMsg(null);

    const presetSvg = stageRef.current?.querySelector(
      '.ms-qrid-portrait-preset svg',
    ) as SVGSVGElement | null;
    const avatarSvgDataUrl = serializeSvgElementToDataUrl(presetSvg);
    const blobPromise = rasterizeIdentityCardToBlob(cardProps, qrDataUrl, avatarSvgDataUrl);

    try {
      if (
        typeof navigator !== 'undefined' &&
        navigator.clipboard &&
        typeof navigator.clipboard.write === 'function' &&
        typeof ClipboardItem !== 'undefined'
      ) {
        // Pass Promise<Blob> directly inside ClipboardItem to preserve user-gesture context on iPadOS Safari
        const item = new ClipboardItem({ 'image/png': blobPromise });
        await navigator.clipboard.write([item]);
        setCopyState('copied');
        setFeedbackMsg('Card image copied to clipboard.');
        window.setTimeout(() => setCopyState('idle'), 2600);
        return;
      }
      throw new Error('ClipboardItem unsupported');
    } catch {
      try {
        const blob = await blobPromise;
        triggerPngDownload(blob);
        setCopyState('downloaded');
        setFeedbackMsg(
          'Clipboard image copy is not supported in this browser. Downloaded PNG card instead.',
        );
        window.setTimeout(() => setCopyState('idle'), 3200);
      } catch {
        setCopyState('idle');
        setFeedbackMsg('Unable to generate card image. Try Print Card instead.');
      }
    }
  }

  function handlePrintCard() {
    setFeedbackMsg(null);
    setPrinting(true);
  }

  if (!open || typeof document === 'undefined') return null;

  return (
    <>
      {createPortal(
        <div
          className="ms-qrid-backdrop"
          role="presentation"
          onClick={(e) => {
            if (e.target === e.currentTarget) onClose();
          }}
        >
          <section
            role="dialog"
            aria-modal="true"
            aria-label={modalTitle || `${cardProps.fullName} QR Identity Card`}
            className="ms-qrid-sheet"
          >
            <div className="ms-qrid-sheet-head">
              <div>
                <h3 className="ms-qrid-sheet-title">
                  {modalTitle ||
                    (cardProps.role === 'educator'
                      ? 'Educator QR Identity Card'
                      : 'Student QR Identity Card')}
                </h3>
                <p className="ms-qrid-sheet-sub">
                  Copy as an image or print a clean physical pass.
                </p>
              </div>
              <button
                ref={closeBtnRef}
                type="button"
                className="ms-qrid-close-btn"
                aria-label="Close QR card preview"
                onClick={onClose}
              >
                <X size={20} strokeWidth={2.2} aria-hidden="true" />
              </button>
            </div>

            <div className="ms-qrid-sheet-stage" ref={stageRef}>
              <QRIdentityCard {...cardProps} qrDataUrl={qrDataUrl} />
            </div>

            {feedbackMsg && (
              <div role="status" className="ms-qrid-feedback">
                {feedbackMsg}
              </div>
            )}

            <div className="ms-qrid-sheet-actions">
              <button
                type="button"
                className="ms-qrid-action-btn ms-qrid-action-btn--primary"
                disabled={copyState === 'copying'}
                onClick={() => void handleCopyImage()}
              >
                {copyState === 'copied' ? (
                  <Check size={18} strokeWidth={2.4} aria-hidden="true" />
                ) : copyState === 'downloaded' ? (
                  <Download size={18} strokeWidth={2.2} aria-hidden="true" />
                ) : (
                  <Copy size={18} strokeWidth={2.2} aria-hidden="true" />
                )}
                <span>
                  {copyState === 'copying'
                    ? 'Copying…'
                    : copyState === 'copied'
                      ? 'Copied Image'
                      : copyState === 'downloaded'
                        ? 'Downloaded PNG'
                        : 'Copy Image'}
                </span>
              </button>

              <button
                type="button"
                className="ms-qrid-action-btn ms-qrid-action-btn--secondary"
                onClick={handlePrintCard}
              >
                <Printer size={18} strokeWidth={2.2} aria-hidden="true" />
                <span>Print Card</span>
              </button>
            </div>
          </section>
        </div>,
        document.body,
      )}

      <QRIdentityCardPrintPortal
        {...cardProps}
        qrDataUrl={qrDataUrl}
        active={printing}
        onDone={() => setPrinting(false)}
      />
    </>
  );
}
