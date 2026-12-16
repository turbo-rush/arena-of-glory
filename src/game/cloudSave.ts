const SUPABASE_URL = "https://ozgjrmjcujnfpmivcqad.supabase.co";
const SUPABASE_PUBLISHABLE_KEY = "sb_publishable_sd2LSwdVb-wpYI-5_f1NWA_ghjZNOG9";
const SAVE_ENDPOINT = SUPABASE_URL + "/functions/v1/tower-save";

type CloudSave = {
  profile?: Record<string, unknown>;
  tower_run?: Record<string, unknown> | null;
  meta?: Record<string, unknown>;
  dungeon_artifacts?: string[];
  dungeon_run?: Record<string, unknown> | null;
  schema_version?: number;
  updated_at?: string;
};

function getInitData(): string {
  return (window as Window & { Telegram?: { WebApp?: { initData?: string } } }).Telegram?.WebApp?.initData ?? "";
}

async function requestCloud(body: Record<string, unknown>): Promise<any> {
  const initData = getInitData();
  if (!initData) throw new Error("telegram_init_data_missing");
  const response = await fetch(SAVE_ENDPOINT, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      apikey: SUPABASE_PUBLISHABLE_KEY,
    },
    body: JSON.stringify({ ...body, initData }),
  });
  const result = await response.json().catch(() => null);
  if (!response.ok || !result?.ok) {
    throw new Error(typeof result?.error === "string" ? result.error : `cloud_request_failed_${response.status}`);
  }
  return result;
}

export async function loadCloudSave(): Promise<CloudSave | null> {
  const result = await requestCloud({ action: "load" });
  return result?.save ?? null;
}

export type CloudSaveStatus = "idle" | "queued" | "saving" | "saved" | "error";
let cloudSaveStatus: CloudSaveStatus = "idle";
const statusListeners = new Set<(status: CloudSaveStatus) => void>();

function setCloudSaveStatus(status: CloudSaveStatus): void {
  cloudSaveStatus = status;
  statusListeners.forEach(listener => listener(status));
}

export function subscribeCloudSaveStatus(listener: (status: CloudSaveStatus) => void): () => void {
  statusListeners.add(listener);
  listener(cloudSaveStatus);
  return () => statusListeners.delete(listener);
}

export function isLocalCloudSaveNewer(remoteUpdatedAt?: string): boolean {
  const localUpdatedAt = Number(window.localStorage.getItem("tod-local-updated-at") || 0);
  const remoteTime = remoteUpdatedAt ? Date.parse(remoteUpdatedAt) : 0;
  return Number.isFinite(localUpdatedAt) && localUpdatedAt > (Number.isFinite(remoteTime) ? remoteTime : 0);
}

let saveQueue: Promise<void> = Promise.resolve();

async function saveWithRetry(snapshot: Record<string, unknown>, attempts = 3): Promise<boolean> {
  setCloudSaveStatus("saving");
  for (let attempt = 0; attempt < attempts; attempt++) {
    try {
      const result = await requestCloud(snapshot);
      if (result) return true;
    } catch {
      // Retry transient network and server errors; local progress remains authoritative offline.
    }
    if (attempt + 1 < attempts) {
      await new Promise(resolve => window.setTimeout(resolve, 500 * (2 ** attempt)));
    }
  }
  return false;
}

export function queueCloudSave(): void {
  if (!getInitData()) return;
  let snapshot: Record<string, unknown>;
  try {
    window.localStorage.setItem("tod-local-updated-at", String(Date.now()));
    const readJson = (key: string, fallback: unknown) => {
      const raw = window.localStorage.getItem(key);
      if (!raw) return fallback;
      try { return JSON.parse(raw); } catch { return fallback; }
    };
    snapshot = {
      action: "save",
      profile: {
        selectedHero: window.localStorage.getItem("tod-selected-hero") || "knight",
        profileName: window.localStorage.getItem("tod-profile-name") || "Путник",
        bestFloor: Number(window.localStorage.getItem("tod-best") || 0),
      },
      towerRun: readJson("tod-run", null),
      meta: readJson("tod-meta", { souls: 0, damage: 0, vitality: 0 }),
      dungeonArtifacts: readJson("tod-dungeon-artifacts", []),
      dungeonRun: readJson("tod-dungeon-run", null),
    };
  } catch {
    return;
  }
  setCloudSaveStatus("queued");
  saveQueue = saveQueue.then(async () => {
    const saved = await saveWithRetry(snapshot);
    setCloudSaveStatus(saved ? "saved" : "error");
  }).catch(() => setCloudSaveStatus("error"));
}
