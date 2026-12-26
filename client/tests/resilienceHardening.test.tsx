import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { apiFetch, apiFetchBlob, tokenStorage } from '@infra/authentication/index.js';
import { ApiClientError, SectionErrorBoundary } from '@infra/error_handling/index.js';
import { buildCsvDocument, escapeCsvCell } from '@shared/utils/csvExport.js';

describe('Frontend resilience, PDF guards, error boundaries & CSV safety', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    tokenStorage.clear();
  });

  it('retries idempotent GET on 503 and recovers, but does NOT retry POST on 503', async () => {
    let getCalls = 0;
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (_url, init) => {
      if ((init?.method ?? 'GET') === 'GET') {
        getCalls += 1;
        if (getCalls === 1) {
          return new Response(JSON.stringify({ code: 'SERVICE_UNAVAILABLE', message: 'busy' }), {
            status: 503,
            headers: { 'Content-Type': 'application/json' },
          });
        }
        return new Response(JSON.stringify({ ok: true }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return new Response(JSON.stringify({ code: 'SERVICE_UNAVAILABLE', message: 'busy' }), {
        status: 503,
        headers: { 'Content-Type': 'application/json' },
      });
    });

    const getRes = await apiFetch<{ ok: boolean }>('/dashboard');
    expect(getRes.ok).toBe(true);
    expect(getCalls).toBe(2);

    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ code: 'SERVICE_UNAVAILABLE', message: 'busy' }), {
        status: 503,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    await expect(
      apiFetch('/students', { method: 'POST', body: JSON.stringify({ displayName: 'Aiman' }) }),
    ).rejects.toBeInstanceOf(ApiClientError);
    expect(fetchSpy).toHaveBeenCalledTimes(1);
  });

  it('propagates Retry-After and X-Request-Id on 429 rate-limit errors', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ code: 'TOO_MANY_REQUESTS', message: 'Slow down' }), {
        status: 429,
        headers: {
          'Content-Type': 'application/json',
          'Retry-After': '12',
          'X-Request-Id': 'req-12345678',
        },
      }),
    );

    try {
      await apiFetch('/search?q=aiman');
      expect.unreachable('Expected ApiClientError');
    } catch (err) {
      expect(err).toBeInstanceOf(ApiClientError);
      const apiErr = err as ApiClientError;
      expect(apiErr.status).toBe(429);
      expect(apiErr.retryable).toBe(true);
      expect(apiErr.retryAfterSeconds).toBe(12);
      expect(apiErr.requestId).toBe('req-12345678');
    }
  });

  it('rejects non-PDF HTML responses in apiFetchBlob when application/pdf is expected', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response('<html><body>Proxy error</body></html>', {
        status: 200,
        headers: {
          'Content-Type': 'text/html; charset=utf-8',
          'X-Request-Id': 'req-pdf-guard',
        },
      }),
    );

    await expect(
      apiFetchBlob('/progress/weekly-summary-pdf', { expectedContentType: 'application/pdf' }),
    ).rejects.toMatchObject({
      code: 'INVALID_BINARY_RESPONSE',
      requestId: 'req-pdf-guard',
    });
  });

  it('SectionErrorBoundary isolates crashes and recovers via Try again', () => {
    let shouldCrash = true;
    function UnstablePanel() {
      if (shouldCrash) throw new Error('Simulated render failure');
      return <div>Panel recovered safely</div>;
    }

    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    try {
      render(
        <SectionErrorBoundary sectionName="Progress Reports">
          <UnstablePanel />
        </SectionErrorBoundary>,
      );

      expect(screen.getByRole('alert')).toBeTruthy();
      expect(screen.getByText(/Unable to load Progress Reports/i)).toBeTruthy();

      shouldCrash = false;
      fireEvent.click(screen.getByRole('button', { name: /Try again/i }));
      expect(screen.getByText('Panel recovered safely')).toBeTruthy();
    } finally {
      consoleSpy.mockRestore();
    }
  });

  it('escapes CSV formula injection vectors and preserves Unicode with UTF-8 BOM', () => {
    expect(escapeCsvCell('=CMD("calc")')).toBe('"\'=CMD(""calc"")"');
    expect(escapeCsvCell('=SUM(A1:A2)')).toBe("'=SUM(A1:A2)");
    expect(escapeCsvCell('+1+2')).toBe("'+1+2");
    expect(escapeCsvCell('-5')).toBe("'-5");
    expect(escapeCsvCell('@HYPERLINK("http://evil")')).toBe('"\'@HYPERLINK(""http://evil"")"');
    expect(escapeCsvCell('Aiman, Siti')).toBe('"Aiman, Siti"');

    const doc = buildCsvDocument(['Learner', 'Notes'], [['Aiman', '=1+1']]);
    expect(doc.startsWith('\uFEFFLearner,Notes\r\n')).toBe(true);
    expect(doc).toContain("Aiman,'=1+1");
  });
});
