import { type FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import {
  API_URL,
  createCampaign,
  createSender,
  deleteDelivery,
  getCurrentUser,
  getDeliveries,
  getSenders,
  logout,
  type AttachmentPayload,
  type CurrentUser,
  type Delivery,
  type DeliveryStatus,
  type SenderProfile
} from "./api";

const MAX_ATTACHMENT_COUNT = 10;
const MAX_ATTACHMENT_BYTES = 10 * 1024 * 1024;
const MAX_TOTAL_ATTACHMENT_BYTES = 15 * 1024 * 1024;

type PendingAttachment = {
  id: string;
  file: File;
};

function formatFileSize(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === "string" ? reader.result : "";
      const comma = result.indexOf(",");
      resolve(comma >= 0 ? result.slice(comma + 1) : result);
    };
    reader.onerror = () => reject(new Error(`Could not read file "${file.name}"`));
    reader.readAsDataURL(file);
  });
}

type View = "scheduled" | "sent" | "compose";

const EMAIL_PATTERN = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi;
const extractEmails = (text: string) => [...new Set((text.match(EMAIL_PATTERN) ?? []).map((email) => email.toLowerCase()))];
const initials = (name: string) => name.split(" ").map((part) => part[0]).join("").slice(0, 2).toUpperCase();

const SCHEDULED_STATUSES: DeliveryStatus[] = ["SCHEDULED", "PROCESSING", "DEFERRED_BY_RATE_LIMIT"];
const SENT_STATUSES: DeliveryStatus[] = ["SENT", "FAILED"];

function statusBadge(item: Delivery) {
  if (item.status === "SENT") return { label: "Delivered", className: "badge sent" };
  if (item.status === "FAILED") return { label: "Failed", className: "badge failed" };
  if (item.status === "PROCESSING") return { label: "Sending…", className: "badge processing" };
  if (item.status === "DEFERRED_BY_RATE_LIMIT") {
    return { label: `Rate limited · ${new Date(item.scheduledAt).toLocaleTimeString()}`, className: "badge deferred" };
  }
  return { label: new Date(item.scheduledAt).toLocaleString(), className: "badge scheduled" };
}

const isCancellable = (status: DeliveryStatus) =>
  status === "SCHEDULED" || status === "DEFERRED_BY_RATE_LIMIT";

function EmailPreviewModal({
  item,
  onClose,
  onDelete,
  deleting
}: {
  item: Delivery;
  onClose: () => void;
  onDelete?: (item: Delivery) => void;
  deleting?: boolean;
}) {
  const badge = statusBadge(item);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  const senderLabel = item.sender.displayName
    ? `${item.sender.displayName} <${item.sender.email}>`
    : item.sender.email;
  const timeLabel =
    item.status === "SENT" && item.sentAt
      ? { key: "Sent at", value: new Date(item.sentAt).toLocaleString() }
      : item.status === "FAILED" && item.failedAt
        ? { key: "Failed at", value: new Date(item.failedAt).toLocaleString() }
        : { key: "Scheduled", value: new Date(item.scheduledAt).toLocaleString() };

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Email preview" onClick={onClose}>
      <div className="modal-card" onClick={(e) => e.stopPropagation()}>
        <header className="modal-header">
          <div className="modal-title-group">
            <span className={badge.className}>{badge.label}</span>
            <h2>{item.campaign.subject}</h2>
          </div>
          <button type="button" className="modal-close" aria-label="Close preview" onClick={onClose}>
            ×
          </button>
        </header>
        <dl className="modal-meta">
          <div>
            <dt>From</dt>
            <dd>{senderLabel}</dd>
          </div>
          <div>
            <dt>To</dt>
            <dd>{item.recipientEmail}</dd>
          </div>
          <div>
            <dt>{timeLabel.key}</dt>
            <dd>{timeLabel.value}</dd>
          </div>
        </dl>
        {item.status === "FAILED" && item.errorMessage && (
          <div className="form-error" role="alert">
            {item.errorMessage}
          </div>
        )}
        <div className="modal-body">{item.campaign.body}</div>
        {item.campaign.attachments && item.campaign.attachments.length > 0 && (
          <div className="modal-attachments">
            <span className="attach-section-label">
              Attachments ({item.campaign.attachments.length})
            </span>
            <div className="attachment-list">
              {item.campaign.attachments.map((file) => (
                <a
                  key={file.id}
                  className="attachment-chip download"
                  href={`${API_URL}/api/attachments/${encodeURIComponent(file.id)}`}
                  target="_blank"
                  rel="noreferrer"
                  download={file.filename}
                >
                  <span>📎 {file.filename}</span>
                  <small>{formatFileSize(file.sizeBytes)}</small>
                </a>
              ))}
            </div>
          </div>
        )}
        <footer className="modal-footer">
          {item.etherealPreviewUrl ? (
            <a className="modal-link" href={item.etherealPreviewUrl} target="_blank" rel="noreferrer">
              Open in Ethereal ↗
            </a>
          ) : (
            <span className="muted-inline">
              {isCancellable(item.status) ? "Not sent yet — you can still cancel it" : "Sent via configured SMTP server"}
            </span>
          )}
          <div className="modal-footer-actions">
            {onDelete && isCancellable(item.status) && (
              <button
                type="button"
                className="danger-btn"
                disabled={deleting}
                onClick={() => onDelete(item)}
              >
                {deleting ? "Cancelling…" : "Cancel & delete"}
              </button>
            )}
            <button type="button" className="primary small" onClick={onClose}>
              Close
            </button>
          </div>
        </footer>
      </div>
    </div>
  );
}

function DeliveryList({
  view,
  search,
  refreshTick,
  onDeleted
}: {
  view: "scheduled" | "sent";
  search: string;
  refreshTick: number;
  onDeleted: (message: string) => void;
}) {
  const [items, setItems] = useState<Delivery[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [selected, setSelected] = useState<Delivery | null>(null);
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const handleDelete = async (item: Delivery) => {
    setDeletingId(item.id);
    setError("");
    try {
      await deleteDelivery(item.id);
      setItems((prev) => prev.filter((row) => row.id !== item.id));
      setConfirmId(null);
      setSelected((prev) => (prev?.id === item.id ? null : prev));
      onDeleted(`Cancelled and deleted email to ${item.recipientEmail}.`);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not cancel email");
      setConfirmId(null);
    } finally {
      setDeletingId(null);
    }
  };

  const fetchItems = useCallback(
    async (showSpinner: boolean) => {
      if (showSpinner) setLoading(true);
      try {
        const statuses = view === "scheduled" ? SCHEDULED_STATUSES : SENT_STATUSES;
        const { deliveries } = await getDeliveries(statuses, search);
        setItems(deliveries);
        setError("");
      } catch (reason) {
        setError(reason instanceof Error ? reason.message : "Could not load deliveries");
      } finally {
        if (showSpinner) setLoading(false);
      }
    },
    [view, search]
  );

  useEffect(() => {
    void fetchItems(true);
  }, [fetchItems, refreshTick]);

  useEffect(() => {
    const timer = window.setInterval(() => {
      void fetchItems(false);
    }, 3000);
    return () => window.clearInterval(timer);
  }, [fetchItems]);

  if (loading) return <div className="state">Loading your delivery queue…</div>;
  if (error) return <div className="state error">{error}</div>;
  if (!items.length) {
    return (
      <div className="state">
        <span className="empty-orb">✦</span>
        <h2>{search.trim() ? "No matching emails" : `No ${view} emails yet`}</h2>
        <p>
          {search.trim()
            ? "Try a different recipient email or subject."
            : view === "scheduled"
              ? "Compose a campaign to put deliveries in the queue."
              : "Sent email activity will appear here with Ethereal preview links."}
        </p>
      </div>
    );
  }

  return (
    <>
      <div className="list">
        {items.map((item) => {
          const badge = statusBadge(item);
          const cancellable = isCancellable(item.status);
          const confirming = confirmId === item.id;
          const isDeleting = deletingId === item.id;
          return (
            <article className="message" key={item.id}>
              <div className="recipient">To: {item.recipientEmail}</div>
              <span className={badge.className}>{badge.label}</span>
              <div className="message-content">
                <strong>{item.campaign.subject}</strong>
                <span className="message-muted"> · {item.sender.email}</span>
                {item.campaign.attachments && item.campaign.attachments.length > 0 && (
                  <span className="attach-badge" title={`${item.campaign.attachments.length} attachment(s)`}>
                    📎 {item.campaign.attachments.length}
                  </span>
                )}
                {item.status === "FAILED" && item.errorMessage && (
                  <div className="message-error">{item.errorMessage}</div>
                )}
              </div>
              <div className="row-actions">
                <button type="button" className="preview-btn" onClick={() => setSelected(item)}>
                  Preview
                </button>
                {cancellable &&
                  (confirming ? (
                    <>
                      <button
                        type="button"
                        className="danger-btn solid"
                        disabled={isDeleting}
                        onClick={() => void handleDelete(item)}
                      >
                        {isDeleting ? "Deleting…" : "Confirm delete"}
                      </button>
                      <button
                        type="button"
                        className="chip-btn"
                        disabled={isDeleting}
                        onClick={() => setConfirmId(null)}
                      >
                        Keep
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      className="danger-btn"
                      onClick={() => setConfirmId(item.id)}
                    >
                      Delete
                    </button>
                  ))}
              </div>
            </article>
          );
        })}
      </div>
      {selected && (
        <EmailPreviewModal
          item={selected}
          onClose={() => setSelected(null)}
          onDelete={(item) => void handleDelete(item)}
          deleting={deletingId === selected.id}
        />
      )}
    </>
  );
}

const QUICK_TEMPLATES = [
  {
    label: "Quick hello",
    subject: "Quick hello from mailflow",
    body: "Hi there,\n\nJust reaching out to check in and make sure everything is going smoothly on your end.\n\nLet me know if you need anything!\n\nBest,"
  },
  {
    label: "Follow-up",
    subject: "Following up on our chat",
    body: "Hi,\n\nI wanted to quickly follow up on my previous note. Would love to hear your thoughts when you have a minute.\n\nThanks!"
  },
  {
    label: "Reminder",
    subject: "Friendly reminder for tomorrow",
    body: "Hi team,\n\nJust a quick reminder about our upcoming deadline tomorrow. Please reach out if anything is blocked.\n\nCheers!"
  }
];

function formatLocalDateTime(date: Date) {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function formatDuration(seconds: number) {
  if (seconds < 60) return `${seconds}s`;
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return secs ? `${mins}m ${secs}s` : `${mins}m`;
}

function Compose({
  user,
  close,
  onScheduled
}: {
  user: CurrentUser;
  close: () => void;
  onScheduled: (message: string) => void;
}) {
  const [senders, setSenders] = useState<SenderProfile[]>([]);
  const [loadingSenders, setLoadingSenders] = useState(true);
  const [senderId, setSenderId] = useState("");
  const [showAddSender, setShowAddSender] = useState(false);
  const [newSenderName, setNewSenderName] = useState(user.name);
  const [newSenderEmail, setNewSenderEmail] = useState(user.email);
  const [newSenderLimit, setNewSenderLimit] = useState("200");
  const [savingSender, setSavingSender] = useState(false);
  const [senderSavedMsg, setSenderSavedMsg] = useState("");

  const [recipientInput, setRecipientInput] = useState("");
  const [recipients, setRecipients] = useState<string[]>([]);
  const [fileSummary, setFileSummary] = useState("");
  const [dragActive, setDragActive] = useState(false);
  const [showAllPills, setShowAllPills] = useState(false);

  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [attachments, setAttachments] = useState<PendingAttachment[]>([]);
  const [attachDragActive, setAttachDragActive] = useState(false);
  const [startsAt, setStartsAt] = useState("");
  const [delaySeconds, setDelaySeconds] = useState("2");
  const [hourlyLimit, setHourlyLimit] = useState("200");

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    setLoadingSenders(true);
    getSenders()
      .then(({ senders: list }) => {
        setSenders(list);
        if (list.length > 0) {
          setSenderId(list[0].id);
          setHourlyLimit(String(list[0].hourlyLimit));
          setShowAddSender(false);
        } else {
          setShowAddSender(true);
        }
      })
      .catch((reason: Error) => setError(reason.message))
      .finally(() => setLoadingSenders(false));
  }, []);

  const selectedSender = useMemo(() => senders.find((s) => s.id === senderId), [senders, senderId]);

  // Also include any valid email currently typed in the box (even before pressing Enter)
  const pendingInputEmails = useMemo(() => extractEmails(recipientInput), [recipientInput]);
  const allRecipients = useMemo(
    () => [...new Set([...recipients, ...pendingInputEmails])],
    [recipients, pendingInputEmails]
  );

  const commitInputEmails = () => {
    if (!recipientInput.trim()) return;
    const found = extractEmails(recipientInput);
    if (!found.length) return;
    setRecipients((prev) => [...new Set([...prev, ...found])]);
    setRecipientInput("");
    setError("");
  };

  const removeRecipient = (email: string) => {
    setRecipients((prev) => prev.filter((item) => item !== email));
    if (pendingInputEmails.includes(email)) {
      setRecipientInput("");
    }
  };

  const handleFile = async (file: File | undefined) => {
    if (!file) return;
    const text = await file.text();
    const found = extractEmails(text);
    setRecipients((prev) => [...new Set([...prev, ...found])]);
    setFileSummary(`${found.length} valid recipient${found.length === 1 ? "" : "s"} added from ${file.name}`);
  };

  const handleSenderChange = (id: string) => {
    setSenderId(id);
    const chosen = senders.find((s) => s.id === id);
    if (chosen) setHourlyLimit(String(chosen.hourlyLimit));
  };

  const handleCreateSender = async () => {
    setError("");
    setSenderSavedMsg("");
    const email = newSenderEmail.trim();
    const displayName = newSenderName.trim();
    const limit = Number(newSenderLimit) || 200;
    if (!displayName || !email) {
      setError("Enter both a sender display name and email address.");
      return;
    }
    setSavingSender(true);
    try {
      const { sender } = await createSender({ email, displayName, hourlyLimit: limit });
      setSenders((prev) => [...prev, sender].sort((a, b) => a.email.localeCompare(b.email)));
      setSenderId(sender.id);
      setHourlyLimit(String(sender.hourlyLimit));
      setShowAddSender(false);
      setSenderSavedMsg(`Saved ${sender.email} (${sender.hourlyLimit}/hr)`);
      window.setTimeout(() => setSenderSavedMsg(""), 3500);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not create sender");
    } finally {
      setSavingSender(false);
    }
  };

  const applyQuickTime = (minutesFromNow: number | "tomorrow9") => {
    if (minutesFromNow === 0) {
      setStartsAt("");
      return;
    }
    const target = new Date();
    if (minutesFromNow === "tomorrow9") {
      target.setDate(target.getDate() + 1);
      target.setHours(9, 0, 0, 0);
    } else {
      target.setMinutes(target.getMinutes() + minutesFromNow);
      target.setSeconds(0, 0);
    }
    setStartsAt(formatLocalDateTime(target));
  };

  const applyTemplate = (template: (typeof QUICK_TEMPLATES)[number]) => {
    setSubject(template.subject);
    setBody(template.body);
  };

  const parsedDelay = Math.max(0, Number(delaySeconds) || 0);
  const parsedLimit = Math.max(1, Number(hourlyLimit) || 1);
  const totalSpanSeconds = allRecipients.length > 1 ? (allRecipients.length - 1) * parsedDelay : 0;
  const deferredCount = Math.max(0, allRecipients.length - parsedLimit);
  const wordCount = body.trim() ? body.trim().split(/\s+/).length : 0;
  const visiblePills = showAllPills ? allRecipients : allRecipients.slice(0, 6);
  const isSendingNow = !startsAt;
  const ctaLabel = submitting
    ? "Scheduling…"
    : isSendingNow
      ? allRecipients.length > 0
        ? `Send now (${allRecipients.length})`
        : "Send now"
      : allRecipients.length > 0
        ? `Schedule (${allRecipients.length})`
        : "Schedule campaign";

  const totalAttachmentBytes = useMemo(
    () => attachments.reduce((sum, item) => sum + item.file.size, 0),
    [attachments]
  );

  const addAttachmentFiles = (fileList: FileList | null | undefined) => {
    if (!fileList?.length) return;
    setError("");
    const incoming = Array.from(fileList);
    const next = [...attachments];
    let runningBytes = next.reduce((sum, item) => sum + item.file.size, 0);

    for (const file of incoming) {
      if (next.length >= MAX_ATTACHMENT_COUNT) {
        setError(`You can attach up to ${MAX_ATTACHMENT_COUNT} files per email.`);
        break;
      }
      if (file.size === 0) {
        setError(`"${file.name}" is empty and was skipped.`);
        continue;
      }
      if (file.size > MAX_ATTACHMENT_BYTES) {
        setError(`"${file.name}" is larger than the 10 MB per-file limit.`);
        continue;
      }
      if (runningBytes + file.size > MAX_TOTAL_ATTACHMENT_BYTES) {
        setError("Total attachments cannot exceed 15 MB per email.");
        break;
      }
      next.push({ id: `${file.name}-${file.size}-${Date.now()}-${Math.random()}`, file });
      runningBytes += file.size;
    }
    setAttachments(next);
  };

  const removeAttachment = (id: string) => {
    setAttachments((prev) => prev.filter((item) => item.id !== id));
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setError("");

    if (!senderId) {
      setError("Add or select a sender profile first.");
      setShowAddSender(true);
      return;
    }
    if (!allRecipients.length) {
      setError("Add at least one valid recipient email (type/paste or upload a CSV/TXT file).");
      return;
    }
    if (!subject.trim()) {
      setError("Subject is required.");
      return;
    }
    if (!body.trim()) {
      setError("Message body is required.");
      return;
    }

    const validDelay = Number(delaySeconds);
    const validLimit = Number(hourlyLimit);
    if (!Number.isInteger(validDelay) || validDelay < 0 || validDelay > 3600) {
      setError("Delay between emails must be a whole number between 0 and 3600 seconds.");
      return;
    }
    if (!Number.isInteger(validLimit) || validLimit < 1 || validLimit > 10000) {
      setError("Hourly limit must be a whole number between 1 and 10000.");
      return;
    }

    const startDate = startsAt ? new Date(startsAt) : new Date();
    if (Number.isNaN(startDate.getTime())) {
      setError("Please enter a valid start time.");
      return;
    }

    setSubmitting(true);
    try {
      const attachmentPayloads: AttachmentPayload[] = await Promise.all(
        attachments.map(async ({ file }) => ({
          filename: file.name,
          contentType: file.type || "application/octet-stream",
          contentBase64: await fileToBase64(file)
        }))
      );
      const result = await createCampaign({
        senderId,
        subject: subject.trim(),
        body: body.trim(),
        recipients: allRecipients,
        startsAt: startDate.toISOString(),
        delaySeconds: validDelay,
        hourlyLimit: validLimit,
        ...(attachmentPayloads.length ? { attachments: attachmentPayloads } : {})
      });
      const attachNote = attachmentPayloads.length
        ? ` with ${attachmentPayloads.length} attachment${attachmentPayloads.length === 1 ? "" : "s"}`
        : "";
      onScheduled(
        `Scheduled ${result.recipientCount} email${result.recipientCount === 1 ? "" : "s"}${attachNote}. Status updates refresh automatically.`
      );
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not schedule campaign");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main className="compose-page">
      <header className="compose-header">
        <button type="button" className="back" onClick={close} aria-label="Back">
          ←
        </button>
        <div>
          <h1>New campaign</h1>
          <p className="compose-subtitle">
            {allRecipients.length > 0
              ? `${allRecipients.length} recipient${allRecipients.length === 1 ? "" : "s"} · ${isSendingNow ? "sends immediately" : `starts ${new Date(startsAt).toLocaleString()}`}`
              : "Draft your email and preview it live"}
          </p>
        </div>
        <button type="submit" form="compose-form" className="primary send-cta" disabled={submitting || loadingSenders}>
          {ctaLabel}
        </button>
      </header>

      <div className="compose-layout">
        <form id="compose-form" className="compose-form" onSubmit={handleSubmit}>
          {error && (
            <div className="form-error" role="alert">
              {error}
            </div>
          )}

          <div className="field-row">
            <span className="field-label">Sender</span>
            <div className="sender-row">
              {loadingSenders ? (
                <span className="muted-inline">Loading senders…</span>
              ) : senders.length > 0 ? (
                <select value={senderId} onChange={(e) => handleSenderChange(e.target.value)}>
                  {senders.map((sender) => (
                    <option key={sender.id} value={sender.id}>
                      {sender.displayName} &lt;{sender.email}&gt; (limit {sender.hourlyLimit}/hr)
                    </option>
                  ))}
                </select>
              ) : (
                <span className="muted-inline">No sender yet — create one below</span>
              )}
              <button type="button" className="text-btn" onClick={() => setShowAddSender((open) => !open)}>
                {showAddSender ? "Cancel" : "+ Add sender"}
              </button>
              {senderSavedMsg && <span className="saved-chip">✓ {senderSavedMsg}</span>}
            </div>
          </div>

          {showAddSender && (
            <div className="sender-card">
              <p className="sender-card-title">Create sender profile</p>
              <div className="sender-card-grid">
                <label className="stacked-field">
                  <span>Display name</span>
                  <input
                    type="text"
                    placeholder="Display name"
                    value={newSenderName}
                    onChange={(e) => setNewSenderName(e.target.value)}
                  />
                </label>
                <label className="stacked-field">
                  <span>Email address</span>
                  <input
                    type="email"
                    placeholder="sender@example.com"
                    value={newSenderEmail}
                    onChange={(e) => setNewSenderEmail(e.target.value)}
                  />
                </label>
                <label className="stacked-field">
                  <span>Hourly limit</span>
                  <input
                    type="number"
                    min="1"
                    max="10000"
                    placeholder="200"
                    value={newSenderLimit}
                    onChange={(e) => setNewSenderLimit(e.target.value)}
                  />
                </label>
              </div>
              <div className="sender-card-actions">
                <button type="button" className="primary small" onClick={handleCreateSender} disabled={savingSender}>
                  {savingSender ? "Saving…" : "Save sender"}
                </button>
              </div>
            </div>
          )}

          <div className="field-row">
            <span className="field-label">Recipients</span>
            <div
              className={`recipient-dropzone${dragActive ? " drag-active" : ""}`}
              onDragOver={(e) => {
                e.preventDefault();
                setDragActive(true);
              }}
              onDragLeave={() => setDragActive(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragActive(false);
                void handleFile(e.dataTransfer.files?.[0]);
              }}
            >
              <div className="recipients-control">
                <input
                  type="text"
                  placeholder="Type email & press Enter, paste a list, or drop CSV/TXT here"
                  value={recipientInput}
                  onChange={(e) => setRecipientInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === ",") {
                      e.preventDefault();
                      commitInputEmails();
                    }
                  }}
                  onBlur={commitInputEmails}
                />
                <label className="upload-btn">
                  <input
                    type="file"
                    accept=".csv,.txt,text/csv,text/plain"
                    onChange={(e) => void handleFile(e.target.files?.[0])}
                  />
                  <span>Upload CSV / TXT</span>
                </label>
              </div>
              {dragActive && <p className="drop-hint">Drop your CSV or TXT file to import emails</p>}
            </div>
          </div>

          {fileSummary && <p className="file-summary">✓ {fileSummary}</p>}
          {allRecipients.length > 0 && (
            <div className="recipient-pills">
              {visiblePills.map((email) => (
                <span className="pill-removable" key={email}>
                  {email}
                  <button
                    type="button"
                    aria-label={`Remove ${email}`}
                    onClick={() => removeRecipient(email)}
                  >
                    ×
                  </button>
                </span>
              ))}
              {allRecipients.length > 6 && (
                <button type="button" className="chip-btn" onClick={() => setShowAllPills((v) => !v)}>
                  {showAllPills ? "Show less" : `+${allRecipients.length - 6} more`}
                </button>
              )}
              <button
                type="button"
                className="clear-btn"
                onClick={() => {
                  setRecipients([]);
                  setRecipientInput("");
                  setFileSummary("");
                }}
              >
                Clear all
              </button>
            </div>
          )}

          <div className="field-row">
            <span className="field-label">Subject</span>
            <div className="input-with-meta">
              <input
                placeholder="What would you like to say?"
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                maxLength={200}
              />
              <span className="char-counter">{subject.length}/200</span>
            </div>
          </div>

          <div className="field-row top-align">
            <span className="field-label">Schedule</span>
            <div className="schedule-block">
              <div className="settings-inline">
                <label className="stacked-field">
                  <span>Start time</span>
                  <input type="datetime-local" value={startsAt} onChange={(e) => setStartsAt(e.target.value)} />
                </label>
                <label className="stacked-field">
                  <span>Delay (sec)</span>
                  <input
                    type="number"
                    min="0"
                    max="3600"
                    value={delaySeconds}
                    onChange={(e) => setDelaySeconds(e.target.value)}
                  />
                </label>
                <label className="stacked-field">
                  <span>Hourly limit</span>
                  <input
                    type="number"
                    min="1"
                    max="10000"
                    value={hourlyLimit}
                    onChange={(e) => setHourlyLimit(e.target.value)}
                  />
                </label>
              </div>
              <div className="chip-row">
                <button type="button" className={`chip-btn${isSendingNow ? " active" : ""}`} onClick={() => applyQuickTime(0)}>
                  Send now
                </button>
                <button type="button" className="chip-btn" onClick={() => applyQuickTime(5)}>
                  +5 min
                </button>
                <button type="button" className="chip-btn" onClick={() => applyQuickTime(30)}>
                  +30 min
                </button>
                <button type="button" className="chip-btn" onClick={() => applyQuickTime(60)}>
                  +1 hour
                </button>
                <button type="button" className="chip-btn" onClick={() => applyQuickTime("tomorrow9")}>
                  Tomorrow 9 AM
                </button>
              </div>
            </div>
          </div>

          <div className="field-row top-align">
            <span className="field-label">Message</span>
            <div
              className={`message-block message-dropzone${attachDragActive ? " drag-active" : ""}`}
              onDragOver={(e) => {
                e.preventDefault();
                setAttachDragActive(true);
              }}
              onDragLeave={() => setAttachDragActive(false)}
              onDrop={(e) => {
                e.preventDefault();
                setAttachDragActive(false);
                addAttachmentFiles(e.dataTransfer.files);
              }}
            >
              <div className="template-row">
                <span className="template-label">Templates:</span>
                {QUICK_TEMPLATES.map((template) => (
                  <button
                    type="button"
                    className="chip-btn"
                    key={template.label}
                    onClick={() => applyTemplate(template)}
                  >
                    {template.label}
                  </button>
                ))}
              </div>
              <textarea
                placeholder="Write a helpful, human email… (drop any files here to attach)"
                rows={10}
                value={body}
                onChange={(e) => setBody(e.target.value)}
              />
              {attachDragActive && (
                <p className="drop-hint">Drop any file(s) here to attach (max 10 MB each, 15 MB total)</p>
              )}
              {attachments.length > 0 && (
                <div className="attachment-list">
                  {attachments.map(({ id, file }) => (
                    <span className="attachment-chip" key={id}>
                      <span>📎 {file.name}</span>
                      <small>{formatFileSize(file.size)}</small>
                      <button
                        type="button"
                        aria-label={`Remove ${file.name}`}
                        onClick={() => removeAttachment(id)}
                      >
                        ×
                      </button>
                    </span>
                  ))}
                </div>
              )}
              <div className="editor-toolbar">
                <label className="attach-btn">
                  <input
                    type="file"
                    multiple
                    onChange={(e) => {
                      addAttachmentFiles(e.target.files);
                      e.target.value = "";
                    }}
                  />
                  <span>📎 Attach files</span>
                </label>
                <span className="attach-limit-note">
                  {attachments.length > 0
                    ? `${attachments.length} file${attachments.length === 1 ? "" : "s"} · ${formatFileSize(totalAttachmentBytes)} / 15 MB`
                    : "Any file type · up to 10 MB each"}
                </span>
                <span className="editor-stats">
                  {wordCount} word{wordCount === 1 ? "" : "s"} · {body.length} chars
                </span>
              </div>
            </div>
          </div>

          <p className="note">
            Every recipient is queued as a durable BullMQ job in Redis, tracked in PostgreSQL, and sent through your
            configured SMTP server. You can preview every email anytime from the Scheduled or Sent tab.
          </p>
        </form>

        <aside className="live-preview-pane" aria-label="Live email preview">
          <div className="preview-card">
            <div className="preview-card-head">
              <span className="live-dot" />
              <span>LIVE PREVIEW</span>
            </div>
            <div className="preview-envelope">
              <div>
                <b>From</b>
                <span>
                  {selectedSender
                    ? `${selectedSender.displayName} <${selectedSender.email}>`
                    : `${user.name} <${user.email}>`}
                </span>
              </div>
              <div>
                <b>To</b>
                <span>
                  {allRecipients.length === 0
                    ? "Add recipients…"
                    : allRecipients.length === 1
                      ? allRecipients[0]
                      : `${allRecipients[0]} (+${allRecipients.length - 1} more)`}
                </span>
              </div>
              <div>
                <b>When</b>
                <span>{isSendingNow ? "Immediately" : new Date(startsAt).toLocaleString()}</span>
              </div>
            </div>
            <h3 className={subject.trim() ? "" : "placeholder-text"}>
              {subject.trim() || "Your subject line appears here"}
            </h3>
            <div className={`preview-body${body.trim() ? "" : " placeholder-text"}`}>
              {body.trim() || "Start typing your message or click a template to see how your email will look."}
            </div>
            {attachments.length > 0 && (
              <div className="preview-attachments">
                <span className="attach-section-label">
                  Attachments ({attachments.length})
                </span>
                <div className="attachment-list">
                  {attachments.map(({ id, file }) => (
                    <span className="attachment-chip" key={id}>
                      <span>📎 {file.name}</span>
                      <small>{formatFileSize(file.size)}</small>
                    </span>
                  ))}
                </div>
              </div>
            )}
          </div>

          <div className="delivery-summary-card">
            <h4>Delivery estimate</h4>
            <div className="estimate-grid">
              <div>
                <small>Recipients</small>
                <strong>{allRecipients.length}</strong>
              </div>
              <div>
                <small>Est. duration</small>
                <strong>{allRecipients.length > 0 ? formatDuration(totalSpanSeconds) : "—"}</strong>
              </div>
              <div>
                <small>Hourly cap</small>
                <strong>{parsedLimit}/hr</strong>
              </div>
            </div>
            {deferredCount > 0 ? (
              <p className="estimate-warn">
                ⚠ {deferredCount} email{deferredCount === 1 ? "" : "s"} exceed the hourly cap and will be deferred to
                the next hour automatically.
              </p>
            ) : (
              <p className="estimate-ok">
                {allRecipients.length > 0
                  ? `✓ All ${allRecipients.length} email${allRecipients.length === 1 ? "" : "s"} fit inside this hour's limit.`
                  : "Add recipients to calculate your delivery timeline."}
              </p>
            )}
          </div>
        </aside>
      </div>
    </main>
  );
}

const authErrorMessages: Record<string, string> = {
  google_not_configured: "Google OAuth is not configured yet. Add GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET to apps/api/.env and restart the API.",
  google_denied: "Google sign-in was cancelled or denied.",
  google_state_invalid: "Google sign-in session could not be verified. Please try again.",
  google_token_failed: "Google token exchange failed. Check your GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, and redirect URI.",
  google_profile_failed: "Could not load your Google profile. Please try again.",
  google_callback_error: "Sign-in failed on the server (check that PostgreSQL is running and migrations are applied)."
};

function PrivacyPolicy() {
  return (
    <main className="login-page">
      <section className="login-card" style={{ width: "min(680px, 100%)" }}>
        <div className="brand">mailflow<span>.</span></div>
        <p className="eyebrow">PRIVACY POLICY</p>
        <h1 style={{ fontSize: "28px" }}>Your data &amp; permissions</h1>
        <p>
          <strong>mailflow.</strong> is a personal email scheduling app. When you sign in with Google, we request your
          basic profile (name, email address, and avatar) solely to create your workspace and authenticate your session.
        </p>
        <p>
          With your consent, the app also requests the <code>gmail.send</code> permission solely to send emails and
          attachments that you explicitly compose and schedule. We never read, search, or modify your inbox.
        </p>
        <p>
          OAuth tokens are encrypted at rest in our database. You can revoke access at any time from your Google
          Account security settings, and you can cancel/delete scheduled emails before delivery directly in the app.
        </p>
        <p style={{ fontSize: "12px", color: "#718077" }}>
          Contact: <a href="mailto:kartikjansari08@gmail.com">kartikjansari08@gmail.com</a>
        </p>
        <a className="google-login" href="/" style={{ marginTop: "20px" }}>
          ← Back to mailflow
        </a>
      </section>
    </main>
  );
}

export function App() {
  const [view, setView] = useState<View>("scheduled");
  const [current, setCurrent] = useState<CurrentUser | null | undefined>(undefined);
  const [searchInput, setSearchInput] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [refreshTick, setRefreshTick] = useState(0);
  const [notice, setNotice] = useState("");

  const authErrorCode = new URLSearchParams(window.location.search).get("authError");
  const authError = authErrorCode ? (authErrorMessages[authErrorCode] ?? "Google sign-in failed. Please try again.") : "";

  useEffect(() => {
    getCurrentUser().then(setCurrent).catch(() => setCurrent(null));
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => setSearchQuery(searchInput), 250);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(""), 6000);
    return () => window.clearTimeout(timer);
  }, [notice]);

  if (window.location.pathname === "/privacy") return <PrivacyPolicy />;
  if (current === undefined) return <div className="auth-state">Checking your secure session…</div>;
  if (!current) {
    return (
      <main className="login-page">
        <section className="login-card">
          <div className="brand">
            mailflow<span>.</span>
          </div>
          <p className="eyebrow">EMAIL DELIVERY STUDIO</p>
          <h1>Schedule with confidence.</h1>
          <p>Plan recipient outreach, protect sender limits, and keep every delivery visible.</p>
          {authError && (
            <div className="auth-error" role="alert">
              {authError}
            </div>
          )}
          <a className="google-login" href={`${API_URL}/auth/google`}>
            G <span>Continue with Google</span>
          </a>
          <small>
            Google is used only to create your secure workspace. ·{" "}
            <a href="/privacy" style={{ color: "#078b49" }}>Privacy Policy</a>
          </small>
        </section>
      </main>
    );
  }

  if (view === "compose") {
    return (
      <Compose
        user={current}
        close={() => setView("scheduled")}
        onScheduled={(message) => {
          setNotice(message);
          setView("scheduled");
          setRefreshTick((tick) => tick + 1);
        }}
      />
    );
  }

  return (
    <div className="shell">
      <aside>
        <div className="brand">
          mailflow<span>.</span>
        </div>
        <div className="account">
          {current.avatarUrl ? (
            <img className="avatar" src={current.avatarUrl} alt="" />
          ) : (
            <div className="avatar">{initials(current.name)}</div>
          )}
          <div>
            <b>{current.name}</b>
            <small>{current.email}</small>
          </div>
        </div>
        <button className="compose" onClick={() => setView("compose")}>
          ＋ Compose
        </button>
        <p className="nav-caption">WORKSPACE</p>
        <nav>
          <button className={view === "scheduled" ? "active" : ""} onClick={() => setView("scheduled")}>
            ◷ Scheduled <span>Queue</span>
          </button>
          <button className={view === "sent" ? "active" : ""} onClick={() => setView("sent")}>
            ↗ Sent <span>History</span>
          </button>
        </nav>
        <div className="sidebar-foot">
          <button onClick={() => void logout().then(() => setCurrent(null))}>Logout</button>
        </div>
      </aside>
      <section className="content">
        <header className="topbar">
          <input
            aria-label="Search deliveries"
            placeholder="Search recipient or subject"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
          />
          <button
            type="button"
            className="refresh-btn"
            aria-label="Refresh"
            title="Refresh"
            onClick={() => setRefreshTick((tick) => tick + 1)}
          >
            ↻
          </button>
        </header>
        {notice && (
          <div className="notice-banner" role="status">
            ✓ {notice}
          </div>
        )}
        <div className="page-title">
          <div>
            <p className="eyebrow">DELIVERY CENTER</p>
            <h1>{view === "scheduled" ? "Scheduled emails" : "Sent emails"}</h1>
          </div>
          <button className="primary" onClick={() => setView("compose")}>
            Compose new email
          </button>
        </div>
        <DeliveryList
          view={view}
          search={searchQuery}
          refreshTick={refreshTick}
          onDeleted={(message) => setNotice(message)}
        />
      </section>
    </div>
  );
}
