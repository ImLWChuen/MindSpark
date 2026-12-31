import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import QRCode from 'qrcode';
import type { User } from '@shared/models/user.model.js';
import { profileService } from '@service/profile_service/index.js';
import {
  QRIdentityCard,
  QRIdentityCardModal,
  QRIdentityCardPrintPortal,
} from '@ui/profile_management/QRIdentityCard.js';
import { parseMindSparkQrPayload } from '@ui/profile_management/QRScannerModal.js';
import { LoginScreen } from '@ui/profile_management/LoginScreen.js';
import { EducatorSettingsPanel } from '@ui/educator_dashboard/EducatorSettingsPanel.js';

describe('Reusable QRIdentityCard, Staff QR Sign-In & Instant Print', () => {
  beforeEach(() => {
    vi.spyOn(QRCode, 'toDataURL').mockResolvedValue(
      'data:image/png;base64,fakeQrCode123' as unknown as never,
    );
  });

  afterEach(() => {
    vi.restoreAllMocks();
    document.body.classList.remove('ms-printing-qr-card');
  });

  it('renders educator photo or initials fallback, and renders coloured animal/insect avatar for students', async () => {
    const { rerender } = render(
      <QRIdentityCard
        role="educator"
        fullName="Cikgu Amina Razak"
        primarySubtitle="PPDK Educator"
        avatarUrl="data:image/jpeg;base64,realAvatar"
        qrValue="https://mindspark-teal.vercel.app/#/?staffQr=msq_abc123456789012345"
        metaLeft={[{ label: 'Centre', value: 'PPDK USM' }]}
        metaRight={[{ label: 'Email', value: 'amina@ppdk.usm.my' }]}
      />,
    );

    const img = screen.getByAltText('Cikgu Amina Razak profile photo') as HTMLImageElement;
    expect(img.src).toContain('data:image/jpeg;base64,realAvatar');
    expect(await screen.findByAltText('QR code for Cikgu Amina Razak')).toBeTruthy();

    rerender(
      <QRIdentityCard
        role="educator"
        fullName="Cikgu Farid"
        primarySubtitle="PPDK Educator"
        avatarUrl={null}
        qrValue="https://mindspark-teal.vercel.app/#/?staffQr=msq_abc123456789012345"
      />,
    );
    expect(screen.getByText('CF')).toBeTruthy();

    rerender(
      <QRIdentityCard
        role="student"
        studentId="stu-aiman-1"
        fullName="Aiman Hakim"
        primarySubtitle="Primary · Standard 3"
        avatarUrl={null}
        avatarColor="#2563EB"
        qrValue="https://mindspark-teal.vercel.app/#/learner-login?qr=tok123"
      />,
    );

    expect(screen.queryByAltText('Aiman Hakim profile photo')).toBeNull();
    const studentAvatar = screen.getByTestId('qr-student-avatar');
    expect(studentAvatar.querySelector('svg')).toBeTruthy();
    expect(screen.getByText('LEARNER PASS')).toBeTruthy();
  });

  it('issues a real Staff QR token in Educator Settings -> Profile with Preview and instant Print Card', async () => {
    const printSpy = vi.spyOn(window, 'print').mockImplementation(() => {});
    const issueSpy = vi.spyOn(profileService, 'issueStaffQrToken').mockResolvedValue({
      qrToken: 'msq_test_staff_token_0123456789abcdef',
      expiresAt: '2027-03-31T00:00:00.000Z',
    });

    const user: User = {
      id: 'edu-1',
      username: 'amina',
      email: 'amina@ppdk.usm.my',
      fullName: 'Cikgu Amina',
      avatarUrl: 'data:image/jpeg;base64,eduPhoto',
      roomNumber: 'Room 2A',
      officePhone: '+60 4-653 2360',
      role: 'EDUCATOR',
      approvalStatus: 'APPROVED',
      hasPassword: true,
      googleConnected: false,
      appleConnected: false,
      termsAcceptedVersion: null,
      privacyAcceptedVersion: null,
      legalAcceptedAt: null,
      isActive: true,
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    };

    render(<EducatorSettingsPanel user={user} onUserUpdated={vi.fn()} onGoToLearners={vi.fn()} />);

    fireEvent.click(screen.getByRole('button', { name: 'Generate QR' }));
    await waitFor(() => {
      expect(issueSpy).toHaveBeenCalledTimes(1);
    });
    const dialog = await screen.findByRole('dialog', { name: /Cikgu Amina QR Identity Card/i });
    expect(dialog).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Copy Image' })).toBeTruthy();
    expect(screen.getAllByRole('button', { name: 'Print Card' }).length).toBeGreaterThan(0);

    fireEvent.click(screen.getByRole('button', { name: 'Close QR card preview' }));
    // Instant Print Card outside modal triggers print directly without reopening modal
    fireEvent.click(screen.getByRole('button', { name: 'Print Card' }));
    await waitFor(() => {
      expect(printSpy).toHaveBeenCalled();
    });
  });

  it('supports instant Print Card portal directly without opening a preview modal', async () => {
    const printSpy = vi.spyOn(window, 'print').mockImplementation(() => {});
    render(
      <QRIdentityCardPrintPortal
        active
        onDone={vi.fn()}
        role="student"
        studentId="stu-1"
        fullName="Aiman"
        primarySubtitle="Primary"
        qrValue="https://mindspark-teal.vercel.app/#/learner-login?qr=tok123"
        qrDataUrl="data:image/png;base64,fakeQrCode123"
      />,
    );

    await waitFor(() => {
      expect(printSpy).toHaveBeenCalled();
    });
  });

  it('parses both Staff QR passes and Student QR passes accurately', () => {
    expect(
      parseMindSparkQrPayload('https://mindspark-teal.vercel.app/#/?staffQr=msq_abc1234567890'),
    ).toEqual({ kind: 'staff', token: 'msq_abc1234567890' });
    expect(parseMindSparkQrPayload('msq_rawtoken9876543210')).toEqual({
      kind: 'staff',
      token: 'msq_rawtoken9876543210',
    });
    expect(
      parseMindSparkQrPayload('https://mindspark-teal.vercel.app/#/learner-login?qr=stu_tok_999'),
    ).toEqual({ kind: 'learner', token: 'stu_tok_999' });
  });

  it('opens the Camera + Gallery QR scanner immediately when clicking Sign in with QR Code', async () => {
    render(<LoginScreen onLoginSuccess={vi.fn()} onNavigate={vi.fn()} />);

    fireEvent.click(screen.getByRole('button', { name: /Sign in with QR Code/i }));
    const scannerDialog = await screen.findByRole('dialog', { name: 'Sign in with QR Code' });
    expect(scannerDialog).toBeTruthy();
    expect(screen.getByRole('button', { name: /Choose from Gallery/i })).toBeTruthy();
  });

  it('gracefully falls back when ClipboardItem image write is unavailable', async () => {
    render(
      <QRIdentityCardModal
        open
        onClose={vi.fn()}
        role="student"
        studentId="stu-2"
        fullName="Mei Ling"
        primarySubtitle="Early Years"
        qrValue="https://mindspark-teal.vercel.app/#/learner-login?qr=tok456"
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Copy Image' }));
    await waitFor(() => {
      expect(screen.getByRole('status')).toBeTruthy();
    });
  });
});
