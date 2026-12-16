import { useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ApiError, newIdempotencyKey } from '@/api/client';
import { documentsApi } from '@/api/documents';
import { lookupsApi } from '@/api/lookups';
import { templatesApi } from '@/api/templates';
import type { Doc, FieldDef, Template } from '@/api/types';
import { useAuth } from '@/auth/AuthContext';
import { ReasonModal } from '@/features/cases/ReasonModal';
import { AuditTable } from '@/features/documents/AuditTable';
import { PdfPreview } from '@/features/documents/PdfPreview';
import { FormRenderer, SaveIndicator, useDocumentEditor } from '@/features/forms';
import { previewSlotComputed } from '@/features/forms/computed';
import { isVisible } from '@/features/forms/conditions';
import { PaperForm } from '@/features/paper';
import { SigningPanel } from '@/features/signing/SigningPanel';
import { SubmitSignModal, type SubmitSignature } from '@/features/signing/SubmitSignModal';
import { AssignDelegate } from '@/features/signing/AssignDelegate';
import { SlotList } from '@/features/signing/SlotList';
import { formatDateTime } from '@/lib/format';
import { Alert } from '@/components/ui/Alert';
import { BackLink } from '@/components/ui/BackLink';
import { Button } from '@/components/ui/Button';
import { ErrorState } from '@/components/ui/ErrorState';
import { Icon } from '@/components/ui/Icon';
import { PageSpinner } from '@/components/ui/Spinner';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { TabPanel, Tabs } from '@/components/ui/Tabs';
import { useToast } from '@/components/ui/Toast';
import { describeError } from '@/features/forms/problems';
import './DocumentPage.css';

/** Where "Back" goes when the document was opened directly: its case, or the list of its kind. */
function documentParent(doc: { case_id: string | null; doc_type: string; request_no?: string | null }): { to: string; label: string } {
  if (doc.case_id) return { to: `/cases/${doc.case_id}`, label: doc.request_no ? `case ${doc.request_no}` : 'the case' };
  const lists: Record<string, { to: string; label: string }> = {
    'GR-06': { to: '/requests', label: 'requests' },
    'SE-11': { to: '/expenses', label: 'staff expense claims' },
    'IM-08': { to: '/memos', label: 'memos' },
    'TC-10': { to: '/travel', label: 'travel clearances' },
  };
  return lists[doc.doc_type] ?? { to: '/', label: 'My actions' };
}

export function DocumentPage() {
  const { id = '' } = useParams();
  const docQ = useQuery({ queryKey: ['document', id], queryFn: () => documentsApi.get(id) });
  // the version the document was made with: it is shown exactly as it was filled, signed and printed (archive included)
  const code = docQ.data?.template.code;
  const version = docQ.data?.template.version;
  const tplQ = useQuery({ queryKey: ['template', code, version], queryFn: () => templatesApi.get(code!, { version }), enabled: !!code, staleTime: 5 * 60_000 });

  if (docQ.isLoading) return <PageSpinner />;
  if (docQ.error || !docQ.data) return <ErrorState error={docQ.error} />;
  if (tplQ.isLoading) return <PageSpinner />;
  if (tplQ.error || !tplQ.data) return <ErrorState error={tplQ.error} />;
  // key: remount the editor whenever a new server version/state arrives (submit, revise, sign ...)
  const doc = docQ.data;
  return <DocumentView key={`${doc.id}:${doc.version}:${doc.state}`} doc={doc} template={tplQ.data} />;
}

function DocumentView({ doc, template }: { doc: Doc; template: Template }) {
  const { user } = useAuth();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const toast = useToast();
  const editor = useDocumentEditor(doc, template);
  const [editReqOpen, setEditReqOpen] = useState(false);
  const [cancelOpen, setCancelOpen] = useState(false);
  const submitKey = useRef<string | null>(null);
  // values for fill_at fields, entered while the signing panel is open and sent with the sign call
  const [signData, setSignData] = useState<Record<string, unknown>>({});
  const [signErrors, setSignErrors] = useState<Record<string, string>>({});
  const [signHints, setSignHints] = useState<Record<string, string>>({});
  // last refused submit: shown above the form until the next attempt (a toast disappears too quickly)
  const [submitError, setSubmitError] = useState<string | null>(null);

  const refresh = async () => {
    await qc.invalidateQueries({ queryKey: ['document', doc.id] });
    void qc.invalidateQueries({ queryKey: ['signing-tasks'] });
    if (doc.case_id) {
      void qc.invalidateQueries({ queryKey: ['case', doc.case_id] });
      void qc.invalidateQueries({ queryKey: ['timeline', doc.case_id] });
    }
  };

  // The requester's first box (Prepared / Requested by, Originating Staff, Traveller). The person filling the form is not
  // always the requester: the form names them (Requested By, Originating staff, Issued to). When the submitter is the
  // requester they sign as part of submitting; otherwise the named requester is asked to sign first after submit.
  const firstSeq = Math.min(...template.signature_slots.map((sl) => sl.seq));
  const requesterDef = template.signature_slots.find((sl) => sl.seq === firstSeq && (sl.assign === 'creator' || sl.assign?.startsWith('requester:')));
  const requesterKey = requesterDef?.assign?.startsWith('requester:') ? requesterDef.assign.slice('requester:'.length) : null;
  const requesterField = requesterKey ? template.schema.sections.flatMap((s) => s.fields).find((f) => f.key === requesterKey) : undefined;
  const namedRequester = requesterField && isVisible(requesterField, editor.data) && typeof editor.data[requesterField.key] === 'string'
    ? (editor.data[requesterField.key] as string) || null
    : null;
  const requesterId = requesterDef ? (namedRequester ?? doc.created_by?.id) : undefined;
  const ownSlot = requesterDef && requesterId === user?.id ? requesterDef : undefined;
  const submitsForOther = !!requesterDef && !ownSlot && doc.can.submit;
  const usersQ = useQuery({ queryKey: ['lookups', 'users'], queryFn: lookupsApi.users, staleTime: 5 * 60_000, enabled: submitsForOther });
  const requesterName = submitsForOther ? (usersQ.data?.items.find((u) => u.id === requesterId)?.full_name ?? 'the requester') : null;
  const [signOpen, setSignOpen] = useState(false);
  const [signError, setSignError] = useState<string | null>(null);

  const submit = useMutation({
    mutationFn: async (signature?: SubmitSignature) => {
      setSubmitError(null);
      setSignError(null);
      await editor.flush(); // make sure the server has the latest edits
      submitKey.current ??= newIdempotencyKey();
      return documentsApi.submit(doc.id, submitKey.current, signature);
    },
    onSuccess: async (res) => {
      submitKey.current = null;
      setSignOpen(false);
      const many = res.issued_documents?.length ?? 0;
      toast.success(many > 1 ? `Signed and submitted: ${many} travel clearances issued, one per traveller. Find them under Travel clearance.`
        : ownSlot ? 'Signed and submitted' : submitsForOther ? `Submitted. ${requesterName} has been asked to sign first.` : 'Submitted for signing');
      if (many > 1) void qc.invalidateQueries({ queryKey: ['documents'] });
      await refresh();
    },
    onError: (e: Error) => {
      if (!(e instanceof ApiError && e.isNetwork)) submitKey.current = null;
      // a signature problem stays in the dialog; form problems close it and show next to the fields
      const formProblem = e instanceof ApiError && Object.keys(e.fields).some((f) => f !== 'signature' && f !== 'declaration_accepted' && f !== 'method' && f !== 'signature_image' && f !== 'signature_text');
      if (signOpen && !formProblem) {
        setSignError(describeError(e));
        return;
      }
      setSignOpen(false);
      editor.applyApiError(e); // shows error.fields next to the inputs, with hints
      setSubmitError(describeError(e));
      // field problems are listed on the editable form
      if (e instanceof ApiError && Object.keys(e.fields).length && needsInput) setTab('edit');
      toast.error(e.message);
    },
  });
  const revise = useMutation({
    mutationFn: () => documentsApi.revise(doc.id),
    onSuccess: async () => { toast.success('New draft version created'); await refresh(); },
    onError: (e: Error) => toast.error(e.message),
  });

  const canSignSlots = doc.can.sign;
  const mySlot = doc.slots.find((s) => canSignSlots.includes(s.slot_key));
  const fillFields = template.schema.sections.flatMap((s) => s.fields).filter((f) => f.fill_at && f.fill_at === mySlot?.slot_key);
  const fillAt = fillFields.length ? mySlot?.slot_key : null;
  const onFormChange = (key: string, value: unknown) => {
    if (fillAt && fillFields.some((f) => f.key === key)) setSignData((d) => ({ ...d, [key]: value }));
    else editor.setField(key, value);
  };
  // later-slot fields this user may fill in the draft already (an administrator fills the TC-10 costs while creating it)
  const draftFillSlots = editor.editable
    ? template.signature_slots.filter((s) => s.draft_fill && user?.roles.includes(s.role)).map((s) => s.key)
    : [];
  // People who have something to fill in land on the editable fields; everyone else sees the paper form.
  const needsInput = editor.editable || !!fillAt;
  const [tab, setTab] = useState(needsInput ? 'edit' : 'form');
  const draftFills = template.schema.sections.flatMap((s) => s.fields).filter((f) => f.fill_at && draftFillSlots.includes(f.fill_at));
  const formData = {
    ...editor.data, ...signData,
    ...(fillAt ? previewSlotComputed(fillFields, { ...editor.data, ...signData }) : {}),
    ...(draftFills.length ? previewSlotComputed(draftFills, editor.data) : {}), // live total while the administrator types
  };
  const viewTemplate = travellerDisplayTemplate(template, formData);
  // GR-06 distance control note: help text of travel_category before pi_final_authorization
  const travel = mySlot?.slot_key === 'pi_final_authorization'
    ? template.schema.sections.flatMap((s) => s.fields).find((f) => f.key === 'travel_category')
    : undefined;

  return (
    <div className="docpage">
      <BackLink {...documentParent(doc)} />
      <header className="dp-head">
        <div className="dp-head-main">
          <p className="dp-id">
            <span className="dp-type">{doc.doc_type}</span>
            <span className="dp-version">v{doc.version}</span>
            <StatusBadge status={doc.state} />
          </p>
          <h1>{doc.title}</h1>
          <dl className="dp-meta">
            {doc.request_no && (
              <div><dt>Request</dt><dd>{doc.request_no}</dd></div>
            )}
            {doc.case_id && (
              <div><dt>Case</dt><dd><Link to={`/cases/${doc.case_id}`}>View case</Link></dd></div>
            )}
            <div><dt>Updated</dt><dd>{formatDateTime(doc.updated_at)}</dd></div>
          </dl>
        </div>

        <div className="dp-actions">
          {editor.editable && <SaveIndicator status={editor.status} />}
          {doc.can.submit && (ownSlot
            ? <Button variant="primary" loading={submit.isPending} onClick={() => { setSignError(null); setSignOpen(true); }}><Icon name="edit" size={16} /> Sign &amp; submit</Button>
            : <Button variant="primary" loading={submit.isPending} onClick={() => submit.mutate(undefined)}>{submitsForOther ? `Submit to ${requesterName}` : 'Submit for signing'}</Button>)}
          {doc.can.revise && <Button variant="primary" loading={revise.isPending} onClick={() => revise.mutate()}>Revise</Button>}
          {doc.can.edit_request && <Button onClick={() => setEditReqOpen(true)}>Request edit</Button>}
          {doc.can.cancel && <Button variant="danger" onClick={() => setCancelOpen(true)}>Cancel</Button>}
        </div>
      </header>

      {doc.state === 'returned' && doc.returned_reason && <Alert tone="warning">Returned: {doc.returned_reason}</Alert>}
      {submitError && editor.editable && <Alert tone="error"><strong>Not submitted.</strong> {submitError}</Alert>}
      {submitsForOther && requesterDef && (
        <Alert tone="info">
          You are filling this form for <strong>{requesterName}</strong>. When you submit, they are asked to sign
          {' '}<strong>{requesterDef.label}</strong> first; then it goes to the next signers.
          {requesterField && <> To sign it yourself, set <strong>{requesterField.label}</strong> to your own name.</>}
        </Alert>
      )}
      {!!doc.requester_blocked?.length && (
        <Alert tone="info">
          You requested this document, so you cannot sign its approval box
          {doc.requester_blocked.length > 1 ? 'es' : ''}: <strong>{doc.slots.filter((s) => doc.requester_blocked!.includes(s.slot_key)).map((s) => s.label).join(', ')}</strong>.
          {' '}Another person with that role signs it; the Accountant or an administrator can assign someone to the box.
        </Alert>
      )}
      {(doc.state === 'signed' || doc.state === 'archived') && (
        <Alert tone="success">
          This document is complete. <Link to={`/verify/${doc.id}`}>Verify authenticity</Link>
        </Alert>
      )}

      <div className="dp-toolbar">
        <Tabs
          tabs={[
            { id: 'form', label: 'Form' },
            ...(needsInput ? [{ id: 'edit', label: 'Edit fields' }] : []),
            ...(doc.pdf_available ? [{ id: 'pdf', label: 'PDF' }] : []),
            { id: 'audit', label: 'Audit trail' },
          ]}
          active={tab}
          onChange={setTab}
        />
        {tab === 'form' && <Button size="sm" onClick={() => window.print()}><Icon name="print" size={16} /> Print</Button>}
      </div>

      {(tab === 'form' || tab === 'edit') && (
        <div className={`dp-layout${mySlot ? ' dp-layout--signing' : ''}`}>
          <div className="dp-main">
            {tab === 'form' ? (
              <PaperForm template={viewTemplate} doc={doc} data={formData} />
            ) : (
              <div className="dp-sheet">
                <FormRenderer
                  template={viewTemplate}
                  data={formData}
                  onChange={onFormChange}
                  errors={{ ...editor.errors, ...signErrors }}
                  hints={{ ...editor.hints, ...signHints }}
                  missing={editor.editable ? editor.missing : undefined}
                  draftFillSlots={draftFillSlots}
                  fillAt={fillAt}
                  readOnly={!editor.editable}
                  caseId={doc.case_id}
                  documentId={doc.id}
                />
              </div>
            )}
          </div>
          <aside className="dp-aside" aria-label="Signatures">
            {mySlot && (
              <div className="dp-signing">
                <SigningPanel
                  slotLabel={mySlot.label}
                  declaration={mySlot.declaration}
                  contentHash={doc.content_hash}
                  requiresConflictConfirmation={template.workflow.requires_conflict_confirmation}
                  defaultName={user?.full_name}
                  onSign={(body, key) => documentsApi.sign(doc.id, mySlot.slot_key, body, key)}
                  onDecline={doc.can.decline.includes(mySlot.slot_key) ? (reason) => documentsApi.decline(doc.id, mySlot.slot_key, reason) : undefined}
                  onDone={() => { toast.success('Signed. Thank you.'); void refresh(); }}
                  data={fillAt ? pickKeys(signData, fillFields.map((f) => f.key)) : undefined}
                  notice={travel?.help ? <Alert tone="warning">{travel.help}</Alert> : undefined}
                  onError={(e) => {
                    if (!(e instanceof ApiError)) return;
                    setSignErrors(e.fields);
                    setSignHints(e.hints);
                    // fields to fill at this signature are on the "Edit fields" tab
                    if (fillAt && Object.keys(e.fields).some((k) => fillFields.some((f) => k === f.key || k.startsWith(`${f.key}[`) || k === `${f.key}_other`))) setTab('edit');
                  }}
                />
              </div>
            )}
            <section className="dp-slots" aria-labelledby="dp-slots-h">
              <h2 id="dp-slots-h">Signatures</h2>
              <SlotList slots={doc.slots} documentId={doc.id} />
              {doc.can.assign && <div className="dp-assign"><AssignDelegate doc={doc} onDone={refresh} /></div>}
            </section>
          </aside>
        </div>
      )}
      {tab === 'pdf' && <TabPanel><PdfPreview documentId={doc.id} filename={`${doc.request_no ?? doc.doc_type}-${doc.doc_type}.pdf`} /></TabPanel>}
      {tab === 'audit' && <TabPanel><AuditTab documentId={doc.id} /></TabPanel>}

      {ownSlot && (
        <SubmitSignModal
          open={signOpen}
          onClose={() => setSignOpen(false)}
          slotLabel={ownSlot.label}
          declaration={ownSlot.declaration}
          requiresConflictConfirmation={template.workflow.requires_conflict_confirmation}
          busy={submit.isPending}
          error={signError}
          onSubmit={(signature) => submit.mutate(signature)}
        />
      )}
      <ReasonModal
        open={editReqOpen}
        title="Request edit (voids collected signatures)"
        confirmLabel="Request edit"
        onClose={() => setEditReqOpen(false)}
        onConfirm={async (reason) => {
          await documentsApi.editRequest(doc.id, reason);
          await refresh();
        }}
      />
      <ReasonModal
        open={cancelOpen}
        title="Cancel document"
        confirmLabel="Cancel document"
        danger
        onClose={() => setCancelOpen(false)}
        onConfirm={async (reason) => {
          await documentsApi.cancel(doc.id, reason);
          toast.success('Document cancelled');
          if (doc.case_id) navigate(`/cases/${doc.case_id}`);
          else await refresh();
        }}
      />
    </div>
  );
}

function AuditTab({ documentId }: { documentId: string }) {
  const q = useQuery({ queryKey: ['document-audit', documentId], queryFn: () => documentsApi.audit(documentId) });
  if (q.isLoading) return <PageSpinner />;
  if (q.error) return <ErrorState error={q.error} />;
  return <AuditTable events={q.data?.items ?? []} />;
}

function pickKeys(obj: Record<string, unknown>, keys: string[]): Record<string, unknown> {
  return Object.fromEntries(keys.filter((k) => k in obj).map((k) => [k, obj[k]]));
}

const TC10_COST_FIELDS = new Set(['allowance_per_day', 'accommodation_per_day', 'transport_cost', 'total_amount']);

function travellerDisplayTemplate(template: Template, data: Record<string, unknown>): Template {
  if (template.code !== 'TC-10') return template;

  const external = data.traveller_type === 'external';
  const displayField = (field: FieldDef): FieldDef => ({
    ...field,
    ...(field.options
      ? { options: field.options.map((option) => ({ ...option, label: option.label.replace(/AfS staff/gi, 'AfS-Rwanda') })) }
      : {}),
    ...(field.columns ? { columns: field.columns.map(displayField) } : {}),
    ...(external && TC10_COST_FIELDS.has(field.key)
      ? { visible_if: { field: 'traveller_type', equals: 'internal_afs_staff' } }
      : {}),
  });

  return {
    ...template,
    schema: {
      ...template.schema,
      sections: template.schema.sections.map((section) => ({
        ...section,
        fields: section.fields.map(displayField),
      })),
    },
  };
}
