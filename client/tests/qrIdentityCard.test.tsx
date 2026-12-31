import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import QRCode from 'qrcode';
import type { User } from '@shared/models/user.model.js';
import { QRIdentityCard, QRIdentityCardModal } from '@ui/profile_management/QRIdentityCard.js';
import { EducatorSettingsPanel } from '@ui/educator_dashboard/EducatorSettingsPanel.js';

describe('Reusable QRIdentityCard & Educator Settings integration', () => {
  beforeEach(() => {
    vi.spyOn(QRCode, 'toDataURL').mockResolvedValue(
      'data:image/png;base64,fakeQrCode123' as unknown as never,
    );
  });

  afterEach(() => {
    vi.restoreAllMocks();
    document.body.classList.remove('ms-printing-qr-card');
  });

  it('renders real avatarUrl photo when set and clean initials fallback when absent', async () => {
    const { rerender } = render(
      <QRIdentityCard
        role="educator"
        fullName="Cikgu Amina Razak"
        primarySubtitle="PPDK Educator"
        avatarUrl="data:image/jpeg;base64,realAvatar"
        qrValue="BEGIN:VCARD\nFN:Cikgu Amina Razak\nEND:VCARD"
        metaLeft={[{ label: 'Centre', value: 'PPDK USM' }]}
        metaRight={[{ label: 'Email', value: 'amina@ppdk.usm.my' }]}
      />,
    );

    const img = screen.getByAltText('Cikgu Amina Razak profile photo') as HTMLImageElement;
    expect(img.src).toContain('data:image/jpeg;base64,realAvatar');
    expect(await screen.findByAltText('QR code for Cikgu Amina Razak')).toBeTruthy();

    rerender(
      <QRIdentityCard
        role="student"
        fullName="Aiman Hakim"
        primarySubtitle="Primary · Standard 3"
        avatarUrl={null}
        qrValue="https://mindspark-teal.vercel.app/#/learner-login?qr=tok123"
      />,
    );

    expect(screen.queryByAltText('Aiman Hakim profile photo')).toBeNull();
    expect(screen.getByText('AH')).toBeTruthy();
    expect(screen.getByText('LEARNER PASS')).toBeTruthy();
  });

  it('opens QRIdentityCardModal from Educator Settings -> Profile with Copy Image and Print Card', async () => {
    const printSpy = vi.spyOn(window, 'print').mockImplementation(() => {});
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
    const dialog = await screen.findByRole('dialog', { name: /Cikgu Amina QR Identity Card/i });
    expect(dialog).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Copy Image' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Print Card' })).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Print Card' }));
    await waitFor(() => {
      expect(printSpy).toHaveBeenCalled();
    });
  });

  it('gracefully falls back when ClipboardItem image write is unavailable', async () => {
    render(
      <QRIdentityCardModal
        open
        onClose={vi.fn()}
        role="student"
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
