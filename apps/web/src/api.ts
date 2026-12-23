const rawEnv = (import.meta as ImportMeta & { env: { DEV?: boolean; VITE_API_URL?: string } }).env;
const API_URL = rawEnv.VITE_API_URL !== undefined ? rawEnv.VITE_API_URL.replace(/\/+$/, "") : (rawEnv.DEV ? "http://localhost:4000" : "");
export { API_URL };

export type DeliveryStatus = "SCHEDULED" | "PROCESSING" | "DEFERRED_BY_RATE_LIMIT" | "SENT" | "FAILED";

export type DeliveryAttachment = {
  id: string;
  filename: string;
  contentType: string;
  sizeBytes: number;
};

export type AttachmentPayload = {
  filename: string;
  contentType: string;
  contentBase64: string;
};

export type Delivery = {
  id: string;
  recipientEmail: string;
  scheduledAt: string;
  sentAt?: string | null;
  failedAt?: string | null;
  status: DeliveryStatus;
  errorMessage?: string | null;
  etherealPreviewUrl?: string | null;
  campaign: { subject: string; body: string; attachments?: DeliveryAttachment[] };
  sender: { email: string; displayName?: string };
};

export type SenderProfile = {
  id: string;
  email: string;
  displayName: string;
  hourlyLimit: number;
};

export type CurrentUser = { id: string; name: string; email: string; avatarUrl: string | null };

async function readErrorMessage(response: Response, fallback: string) {
  try {
    const data = (await response.json()) as { message?: string; issues?: { path?: string[]; message?: string }[] };
    if (data.issues?.length) {
      const issue = data.issues[0];
      const field = issue.path?.join(".") || "input";
      return `${field}: ${issue.message ?? data.message ?? fallback}`;
    }
    return data.message ?? fallback;
  } catch {
    return fallback;
  }
}

export async function getCurrentUser() {
  const response = await fetch(`${API_URL}/auth/me`, { credentials: "include" });
  if (response.status === 401) return null;
  if (!response.ok) throw new Error("Could not check your session");
  return ((await response.json()) as { user: CurrentUser }).user;
}

export async function logout() {
  await fetch(`${API_URL}/auth/logout`, { method: "POST", credentials: "include" });
}

export async function getDeliveries(statuses: DeliveryStatus[], search?: string) {
  const params = new URLSearchParams({ status: statuses.join(",") });
  if (search?.trim()) params.set("search", search.trim());
  const response = await fetch(`${API_URL}/api/deliveries?${params.toString()}`, { credentials: "include" });
  if (!response.ok) throw new Error(await readErrorMessage(response, "Could not load deliveries"));
  return (await response.json()) as { deliveries: Delivery[] };
}

export async function getSenders() {
  const response = await fetch(`${API_URL}/api/senders`, { credentials: "include" });
  if (!response.ok) throw new Error(await readErrorMessage(response, "Could not load senders"));
  return (await response.json()) as { senders: SenderProfile[] };
}

export async function createSender(input: { email: string; displayName: string; hourlyLimit?: number }) {
  const response = await fetch(`${API_URL}/api/senders`, {
    method: "POST",
    credentials: "include",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(input)
  });
  if (!response.ok) throw new Error(await readErrorMessage(response, "Could not create sender"));
  return (await response.json()) as { sender: SenderProfile };
}

export async function deleteDelivery(id: string) {
  const response = await fetch(`${API_URL}/api/deliveries/${encodeURIComponent(id)}`, {
    method: "DELETE",
    credentials: "include"
  });
  if (!response.ok) throw new Error(await readErrorMessage(response, "Could not delete scheduled email"));
}

export async function createCampaign(input: {
  senderId: string;
  subject: string;
  body: string;
  recipients: string[];
  startsAt: string;
  delaySeconds: number;
  hourlyLimit: number;
  attachments?: AttachmentPayload[];
}) {
  const response = await fetch(`${API_URL}/api/campaigns`, {
    method: "POST",
    credentials: "include",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(input)
  });
  if (!response.ok) throw new Error(await readErrorMessage(response, "Could not schedule campaign"));
  return (await response.json()) as { campaignId: string; recipientCount: number; attachmentCount?: number };
}
