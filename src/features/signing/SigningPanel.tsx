import { useRef, useState, type ReactNode } from 'react';
import { describeError } from '@/features/forms/problems';
import { ApiError, errorMessage, newIdempotencyKey } from '@/api/client';
import type { SignBody } from '@/api/types';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Field, fieldAria } from '@/components/ui/Field';
import { Modal } from '@/components/ui/Modal';
import { Input, Textarea } from '@/components/ui/Input';
import { useAuth } from '@/auth/AuthContext';
import { formatDate } from '@/lib/format';
import { SignatureInput, type SignatureValue } from './SignatureInput';

interface Props {
  slotLabel: string;
  declaration: string;
  contentHash: string | null;
  /** from template.workflow.requires_conflict_confirmation */
  requiresConflictConfirmation: boolean;
  defaultName?: string;
  /** performs the API call; the same idempotency key is reused until it succeeds */
  onSign: (body: SignBody, idempotencyKey: string) => Promise<unknown>;
  /** omitted for external signers when decline is not supported */
  onDecline?: (reason: string) => Promise<unknown>;
  onDone?: () => void;
  /** values for fields with fill_at === this slot (sent as body.data) */
  data?: Record<string, unknown>;
  /** shown above the declaration (e.g. distance control note) */
  notice?: ReactNode;
  /** external signer: ask for name (required) and position */
  collectSigner?: boolean;
  /** called with the raw error so the page can show error.fields next to inputs */
  onError?: (e: unknown) => void;
}

/** Declaration + (conflict) confirmation + signature + sign/decline for one slot. */
export function SigningPanel({ slotLabel, declaration, contentHash, requiresConflictConfirmation, defaultName, onSign, onDecline, onDone, data, notice, collectSigner, onError }: Props) {
  const { user, reloadUser } = useAuth();
  const hasSaved = !collectSigner && !!user?.has_signature;
  const [accepted, setAccepted] = useState(false);
  const [conflict, setConflict] = useState(false);
  const [signature, setSignature] = useState<SignatureValue | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [declineOpen, setDeclineOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [signerName, setSignerName] = useState(defaultName ?? '');
  const [signerPosition, setSignerPosition] = useState('');
  const idemKey = useRef<string | null>(null);

  const ready = accepted && !!signature && !!contentHash && (!requiresConflictConfirmation || conflict) && (!collectSigner || !!signerName.trim());

  async function sign() {
    if (!ready || !signature || !contentHash) return;
    setBusy(true);
    setError(null);
    idemKey.current ??= newIdempotencyKey(); // reused on retry so a double click cannot sign twice
    try {
      await onSign(
        {
          content_hash: contentHash,
          declaration_accepted: true,
          ...(requiresConflictConfirmation ? { conflict_confirmed: conflict } : {}),
          ...signature,
          ...(data && Object.keys(data).length ? { data } : {}),
          ...(collectSigner ? { signer_name: signerName.trim(), ...(signerPosition.trim() ? { signer_position: signerPosition.trim() } : {}) } : {}),
        },
        idemKey.current,
      );
      idemKey.current = null;
      if (signature.save_signature) void reloadUser().catch(() => {}); // has_signature may have changed
      onDone?.();
    } catch (e) {
      if (!(e instanceof ApiError && e.isNetwork)) idemKey.current = null; // real rejection: new attempt, new key
      if (e instanceof ApiError && e.code === 'no_saved_signature') {
        setError('You no longer have a saved signature. Please draw, type or upload one instead.');
        setSignature(null);
        void reloadUser().catch(() => {});
      } else setError(describeError(e));
      onError?.(e);
    } finally {
      setBusy(false);
    }
  }

  async function decline() {
    if (!onDecline) return;
    setBusy(true);
    setError(null);
    try {
      await onDecline(reason.trim());
      setDeclineOpen(false);
      onDone?.();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card title={`Sign: ${slotLabel}`}>
      <div className="stack">
        {notice}
        {collectSigner && (
          <>
            <Field id="signer-name" label="Your full name" required>
              <Input {...fieldAria('signer-name')} value={signerName} onChange={(e) => setSignerName(e.target.value)} />
            </Field>
            <Field id="signer-pos" label="Position">
              <Input {...fieldAria('signer-pos')} value={signerPosition} onChange={(e) => setSignerPosition(e.target.value)} />
            </Field>
          </>
        )}
        <div>
          <div className="field__label">Document fingerprint (SHA-256)</div>
          <div className="hash" data-testid="content-hash">
            {contentHash ?? 'Not available yet'}
          </div>
          <p className="field__help">You are signing exactly this version of the document.</p>
        </div>

        <label className="choice">
          <input type="checkbox" checked={accepted} onChange={(e) => setAccepted(e.target.checked)} />
          <span>{declaration}</span>
        </label>

        {requiresConflictConfirmation && (
          <label className="choice">
            <input type="checkbox" checked={conflict} onChange={(e) => setConflict(e.target.checked)} />
            <span>I confirm that I have no conflict of interest with any supplier on this document.</span>
          </label>
        )}

        <p className="signing-date">Signing date: <strong>{formatDate(new Date().toISOString())}</strong> — recorded automatically when you sign.</p>

        <SignatureInput key={hasSaved ? 'saved' : 'nosaved'} defaultName={defaultName} onChange={setSignature} hasSaved={hasSaved} allowSave={!collectSigner} />

        {error && <Alert tone="error">{error}</Alert>}

        <div className="row">
          <Button variant="primary" disabled={!ready} loading={busy} onClick={sign}>
            Sign
          </Button>
          {onDecline && (
            <Button variant="danger" disabled={busy} onClick={() => setDeclineOpen(true)}>
              Decline
            </Button>
          )}
        </div>
      </div>

      <Modal
        open={declineOpen}
        title="Decline to sign"
        onClose={() => setDeclineOpen(false)}
        footer={
          <>
            <Button onClick={() => setDeclineOpen(false)}>Cancel</Button>
            <Button variant="danger" disabled={!reason.trim()} loading={busy} onClick={decline}>
              Decline
            </Button>
          </>
        }
      >
        <Field id="decline-reason" label="Reason (required)" required>
          <Textarea {...fieldAria('decline-reason')} value={reason} onChange={(e) => setReason(e.target.value)} />
        </Field>
        {error && <Alert tone="error">{error}</Alert>}
      </Modal>
    </Card>
  );
}
