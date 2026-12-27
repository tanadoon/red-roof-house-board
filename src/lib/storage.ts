import { createClient, SupabaseClient } from "@supabase/supabase-js";
import {
  CreateExpenseInput,
  CreateTaskInput,
  DEFAULT_FRAMING_STEPS,
  DEFAULT_WORK_SIZES,
  Expense,
  FramingSteps,
  ManagedUserRole,
  QuotaMap,
  ShippingHop,
  ShippingHopDraft,
  SupabaseConfig,
  Task,
  TaskStatus,
  TaskStatusHistory,
  UserRole,
  WorkSize,
} from "@/types/task";

const LOCAL_TASKS_KEY = "red_roof_house_tasks_v4";
const LOCAL_QUOTAS_KEY = "red_roof_house_quotas_v2";
const LOCAL_HOPS_KEY = "red_roof_house_shipping_hops_v1";
const LOCAL_STATUS_HISTORY_KEY = "red_roof_house_status_history_v1";
const LOCAL_EXPENSES_KEY = "red_roof_house_expenses_v1";
const LOCAL_SUPABASE_CONFIG_KEY = "kanban_supabase_config_v1";

const DEFAULT_SUPABASE_URL = "https://wlhxsjvopbpxwhxyocvi.supabase.co";
const DEFAULT_SUPABASE_ANON_KEY =
  "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6IndsaHhzanZvcGJweHdoeHlvY3ZpIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTQ4NDU3MDQsImV4cCI6MjExMDQyMTcwNH0.HD65cftiSeOvnaZNU4ahmDGwspct3yshwvquiC6sHV0";

function getCurrentYearMonth(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  return `${y}-${m}`;
}

export function getCurrentBangkokMonth(): string {
  try {
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Bangkok",
      year: "numeric",
      month: "2-digit",
    }).formatToParts(new Date());
    const y = parts.find((p) => p.type === "year")?.value;
    const m = parts.find((p) => p.type === "month")?.value;
    if (y && m) return `${y}-${m}`;
  } catch {
    // Fallback to local time if Intl fails
  }
  return getCurrentYearMonth();
}

export function getDefaultQuotas(): QuotaMap {
  return {
    A2: 10,
    A3: 10,
    A4: 10,
    A5: 10,
    "10x15 cm": 10,
    "13x18 cm": 10,
    "20x25 cm": 10,
    "25x25 cm": 10,
    "35x35 cm": 10,
    "40x50 cm": 10,
    "อื่นๆ": 10,
  };
}

export function loadQuotas(): QuotaMap {
  if (typeof window === "undefined") return getDefaultQuotas();
  try {
    const raw = localStorage.getItem(LOCAL_QUOTAS_KEY);
    if (!raw) {
      const defaults = getDefaultQuotas();
      localStorage.setItem(LOCAL_QUOTAS_KEY, JSON.stringify(defaults));
      return defaults;
    }
    const parsed = JSON.parse(raw);
    return { ...getDefaultQuotas(), ...parsed };
  } catch {
    return getDefaultQuotas();
  }
}

export function saveQuotas(quotas: QuotaMap): void {
  if (typeof window === "undefined") return;
  localStorage.setItem(LOCAL_QUOTAS_KEY, JSON.stringify(quotas));
}

export async function fetchQuotas(): Promise<QuotaMap> {
  const client = getSupabaseClient();
  if (client) {
    const { data, error } = await client
      .from("size_quotas")
      .select("work_size, max_quota");
    if (!error && data && data.length > 0) {
      const merged: QuotaMap = { ...getDefaultQuotas() };
      data.forEach((row: { work_size: string; max_quota: number }) => {
        if (row.work_size in merged) {
          merged[row.work_size as WorkSize] = Number(row.max_quota) || 0;
        }
      });
      saveQuotas(merged);
      return merged;
    }
  }
  return loadQuotas();
}

export async function updateQuota(
  size: WorkSize,
  maxQuota: number
): Promise<void> {
  const current = loadQuotas();
  const updated = { ...current, [size]: maxQuota };
  saveQuotas(updated);

  const client = getSupabaseClient();
  if (client) {
    await client
      .from("size_quotas")
      .upsert(
        {
          work_size: size,
          max_quota: maxQuota,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "work_size" }
      );
  }
}

export function subscribeToRealtimeChanges(onUpdate: () => void): () => void {
  const client = getSupabaseClient();
  const handleStorage = (e: StorageEvent) => {
    if (
      e.key === LOCAL_TASKS_KEY ||
      e.key === LOCAL_QUOTAS_KEY ||
      e.key === LOCAL_HOPS_KEY ||
      e.key === LOCAL_EXPENSES_KEY ||
      e.key === LOCAL_STATUS_HISTORY_KEY
    ) {
      onUpdate();
    }
  };
  const handleVisibility = () => {
    if (document.visibilityState === "visible") {
      onUpdate();
    }
  };

  if (typeof window !== "undefined") {
    window.addEventListener("storage", handleStorage);
    document.addEventListener("visibilitychange", handleVisibility);
  }

  if (!client) {
    return () => {
      if (typeof window !== "undefined") {
        window.removeEventListener("storage", handleStorage);
        document.removeEventListener("visibilitychange", handleVisibility);
      }
    };
  }

  const channel = client
    .channel(`red-roof-realtime-${Date.now()}`)
    .on(
      "postgres_changes",
      { event: "*", schema: "public", table: "tasks" },
      () => {
        onUpdate();
      }
    )
    .on(
      "postgres_changes",
      { event: "*", schema: "public", table: "size_quotas" },
      () => {
        onUpdate();
      }
    )
    .on(
      "postgres_changes",
      { event: "*", schema: "public", table: "shipping_hops" },
      () => {
        onUpdate();
      }
    )
    .on(
      "postgres_changes",
      { event: "*", schema: "public", table: "expenses" },
      () => {
        onUpdate();
      }
    )
    .on(
      "postgres_changes",
      { event: "*", schema: "public", table: "task_status_history" },
      () => {
        onUpdate();
      }
    )
    .subscribe();

  return () => {
    client.removeChannel(channel);
    if (typeof window !== "undefined") {
      window.removeEventListener("storage", handleStorage);
      document.removeEventListener("visibilitychange", handleVisibility);
    }
  };
}

export function getDefaultSampleTasks(): Task[] {
  const ym = getCurrentYearMonth();
  const nowIso = new Date().toISOString();
  return [
    {
      id: "sample-0",
      title: "ฉากร้านดอกไม้ของขวัญวันครบรอบ",
      customer_name: "คุณแพรว (Line: praew_p)",
      customer_phone: "081-234-5678",
      customer_email: "",
      shipping_address: "123/45 ซ.สุขุมวิท 24 แขวงคลองตัน เขตคลองเตย กทม. 10110",
      description: "เพิ่งสรุปบรีฟ รอคิวเริ่มวาดดราฟ",
      status: "todo",
      work_size: "20x25 cm",
      agreed_price: 2500,
      payment_status: "unpaid_deposit",
      deposit_amount: 0,
      shipping_paid: false,
      month: ym,
      due_date: `${ym}-24`,
      delivery_date: `${ym}-28`,
      position: 0,
      created_at: nowIso,
      updated_at: nowIso,
    },
    {
      id: "sample-1",
      title: "งานป๊อปอัพคู่รักแต่งงาน + สัตว์เลี้ยง",
      customer_name: "คุณพลอย (IG: ploy_wed)",
      customer_phone: "089-456-1234",
      customer_email: "",
      shipping_address: "88 หมู่บ้านแกรนด์ ถ.ราชพฤกษ์ ต.บางรักน้อย อ.เมือง จ.นนทบุรี 11000",
      description: "โทนสีพาสเทล เพิ่มน้องหมาคอร์กี้ด้านหน้า 2 ตัว",
      status: "draft",
      work_size: "A3",
      agreed_price: 3800,
      payment_status: "deposit_paid",
      deposit_amount: 1900,
      shipping_paid: false,
      month: ym,
      due_date: `${ym}-18`,
      delivery_date: `${ym}-22`,
      position: 1,
      created_at: nowIso,
      updated_at: nowIso,
    },
    {
      id: "sample-2",
      title: "กรอบรูปบ้านหลังคาแดง ของขวัญขึ้นบ้านใหม่",
      customer_name: "คุณนนท์ (Line: non_k)",
      customer_phone: "092-888-9999",
      customer_email: "",
      shipping_address: "55/9 คอนโดเดอะไลน์ พหลโยธิน แขวงจอมพล เขตจตุจักร กทม. 10900",
      description: "เน้นรายละเอียดสวนหน้าบ้านและป้ายชื่อบ้าน",
      status: "cutting",
      work_size: "35x35 cm",
      agreed_price: 5200,
      payment_status: "deposit_paid",
      deposit_amount: 2500,
      shipping_paid: false,
      month: ym,
      due_date: `${ym}-15`,
      delivery_date: `${ym}-19`,
      position: 2,
      created_at: nowIso,
      updated_at: nowIso,
    },
    {
      id: "sample-3",
      title: "งานวันเกิดธีมคาเฟ่ญี่ปุ่น",
      customer_name: "คุณมายด์",
      customer_phone: "086-777-3322",
      customer_email: "",
      shipping_address: "19/2 ถ.นิมมานเหมินท์ ต.สุเทพ อ.เมือง จ.เชียงใหม่ 50200",
      description: "กรอบไม้สีอ่อน ติดไฟแฟรี่ไลท์ด้านใน",
      status: "framing",
      work_size: "A4",
      agreed_price: 2600,
      payment_status: "deposit_paid",
      deposit_amount: 1300,
      shipping_paid: false,
      month: ym,
      due_date: `${ym}-14`,
      delivery_date: `${ym}-16`,
      position: 3,
      created_at: nowIso,
      updated_at: nowIso,
    },
    {
      id: "sample-4",
      title: "ของขวัญรับปริญญา มศว",
      customer_name: "คุณเจมส์",
      customer_phone: "095-111-2233",
      customer_email: "",
      shipping_address: "42 ซ.อารีย์ 1 แขวงสามเสนใน เขตพญาไท กทม. 10400",
      description: "ฉากหลังตึกคณะ พร้อมช่อดอกไม้จิ๋ว",
      status: "backdrop",
      work_size: "25x25 cm",
      agreed_price: 2400,
      payment_status: "deposit_paid",
      deposit_amount: 1000,
      shipping_paid: false,
      month: ym,
      due_date: `${ym}-21`,
      delivery_date: `${ym}-25`,
      position: 4,
      created_at: nowIso,
      updated_at: nowIso,
    },
    {
      id: "sample-5",
      title: "มินิการ์ดครบรอบแต่งงาน",
      customer_name: "คุณแอน",
      customer_phone: "084-555-6677",
      customer_email: "",
      shipping_address: "101/8 หมู่ 4 ต.ช้างเผือก อ.เมือง จ.เชียงใหม่ 50300",
      description: "แพ็คกล่องของขวัญผูกโบว์สีแดง พร้อมการ์ดอวยพร",
      status: "ready_to_ship",
      work_size: "10x15 cm",
      agreed_price: 1500,
      payment_status: "deposit_paid",
      deposit_amount: 750,
      shipping_paid: false,
      month: ym,
      due_date: `${ym}-16`,
      delivery_date: `${ym}-18`,
      position: 5,
      created_at: nowIso,
      updated_at: nowIso,
    },
    {
      id: "sample-6",
      title: "ฉากครอบครัว 5 คน ทริปภูเขา",
      customer_name: "คุณกิตติ",
      customer_phone: "081-999-8877",
      customer_email: "",
      shipping_address: "77/3 ถ.มิตรภาพ ต.ในเมือง อ.เมือง จ.ขอนแก่น 40000",
      description: "ส่ง EMS แล้ว แจ้งเลขพัสดุเรียบร้อย",
      status: "delivered",
      work_size: "A3",
      agreed_price: 3900,
      payment_status: "fully_paid",
      deposit_amount: 3900,
      shipping_paid: true,
      month: ym,
      due_date: `${ym}-08`,
      delivery_date: `${ym}-10`,
      position: 6,
      created_at: nowIso,
      updated_at: nowIso,
    },
  ];
}

export function getActiveSupabaseConfig(): SupabaseConfig | null {
  const envUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const envKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (
    envUrl &&
    envKey &&
    !envUrl.includes("your-project-id") &&
    !envKey.includes("your-anon-public-key")
  ) {
    return { url: envUrl.trim(), anonKey: envKey.trim() };
  }

  if (typeof window !== "undefined") {
    try {
      const raw = localStorage.getItem(LOCAL_SUPABASE_CONFIG_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as SupabaseConfig;
        if (parsed.url && parsed.anonKey) {
          return { url: parsed.url.trim(), anonKey: parsed.anonKey.trim() };
        }
      }
    } catch {
      // Ignore invalid JSON
    }
  }

  return {
    url: DEFAULT_SUPABASE_URL,
    anonKey: DEFAULT_SUPABASE_ANON_KEY,
  };
}

let cachedClient: SupabaseClient | null = null;
let cachedClientKey = "";

export function getSupabaseClient(): SupabaseClient | null {
  const cfg = getActiveSupabaseConfig();
  if (!cfg) return null;
  const key = `${cfg.url}|${cfg.anonKey}`;
  if (cachedClient && cachedClientKey === key) {
    return cachedClient;
  }
  try {
    cachedClient = createClient(cfg.url, cfg.anonKey);
    cachedClientKey = key;
    return cachedClient;
  } catch {
    return null;
  }
}

export async function fetchCurrentUserRole(userId?: string): Promise<UserRole> {
  const client = getSupabaseClient();
  if (!client || !userId) return "viewer";
  try {
    const { data, error } = await client
      .from("user_roles")
      .select("role")
      .eq("user_id", userId)
      .maybeSingle();
    if (!error && data?.role === "owner") {
      return "owner";
    }
    if (!error && data?.role === "employee") {
      return "employee";
    }
  } catch {
    // Default to viewer
  }
  return "viewer";
}

export async function fetchManagedUsers(): Promise<ManagedUserRole[]> {
  const client = getSupabaseClient();
  if (!client) return [];
  const { data, error } = await client.rpc("owner_list_managed_users");
  if (error) {
    throw new Error(error.message || "ไม่สามารถโหลดรายชื่อผู้ใช้ได้");
  }
  const rows = Array.isArray(data) ? data : [];
  return rows.map((row: Partial<ManagedUserRole>) => ({
    user_id: String(row.user_id || ""),
    email: String(row.email || ""),
    role: row.role === "employee" ? "employee" : "viewer",
    created_at: row.created_at,
  }));
}

export async function setManagedUserRole(
  targetUserId: string,
  newRole: "employee" | "viewer"
): Promise<void> {
  const client = getSupabaseClient();
  if (!client) {
    throw new Error("ฟีเจอร์จัดการสิทธิ์ผู้ใช้ใช้งานได้เมื่อเชื่อมต่อ Supabase เท่านั้น");
  }
  const { error } = await client.rpc("owner_set_user_role", {
    p_target_user_id: targetUserId,
    p_new_role: newRole,
  });
  if (error) {
    throw new Error(error.message || "ไม่สามารถอัปเดตสิทธิ์ผู้ใช้ได้");
  }
}

export async function signInWithEmailPassword(email: string, password: string) {
  const client = getSupabaseClient();
  if (!client) throw new Error("ไม่พบการตั้งค่า Supabase");
  const { data, error } = await client.auth.signInWithPassword({
    email: email.trim(),
    password,
  });
  if (error) throw new Error(error.message);
  return data;
}

export async function signUpWithEmailPassword(email: string, password: string) {
  const client = getSupabaseClient();
  if (!client) throw new Error("ไม่พบการตั้งค่า Supabase");
  const { data, error } = await client.auth.signUp({
    email: email.trim(),
    password,
    options: {
      emailRedirectTo:
        typeof window !== "undefined"
          ? window.location.origin + window.location.pathname
          : undefined,
    },
  });
  if (error) throw new Error(error.message);
  return data;
}

export async function signInWithGoogleOAuth() {
  const client = getSupabaseClient();
  if (!client) throw new Error("ไม่พบการตั้งค่า Supabase");
  const redirectTo =
    typeof window !== "undefined"
      ? window.location.origin + window.location.pathname
      : undefined;
  const { data, error } = await client.auth.signInWithOAuth({
    provider: "google",
    options: { redirectTo },
  });
  if (error) throw new Error(error.message);
  return data;
}

export async function signOutUser() {
  const client = getSupabaseClient();
  if (!client) return;
  await client.auth.signOut();
}

export function loadLocalTasks(): Task[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(LOCAL_TASKS_KEY);
    if (!raw) {
      const defaults = getDefaultSampleTasks();
      localStorage.setItem(LOCAL_TASKS_KEY, JSON.stringify(defaults));
      return defaults;
    }
    return JSON.parse(raw) as Task[];
  } catch {
    return getDefaultSampleTasks();
  }
}

export function saveLocalTasks(tasks: Task[]): void {
  if (typeof window === "undefined") return;
  localStorage.setItem(LOCAL_TASKS_KEY, JSON.stringify(tasks));
}

function filterTasksWithCarryOver(allTasks: Task[], targetMonth: string): Task[] {
  if (targetMonth > getCurrentBangkokMonth()) {
    return allTasks.filter((t) => t.month === targetMonth);
  }
  return allTasks.filter(
    (t) =>
      t.month === targetMonth ||
      (t.month < targetMonth && t.status !== "delivered")
  );
}

export async function fetchTasksByMonth(
  month: string,
  role: UserRole = "owner"
): Promise<{
  tasks: Task[];
  mode: "supabase" | "local";
  error?: string;
}> {
  const client = getSupabaseClient();
  if (client) {
    if (role !== "owner") {
      const isFutureMonth = month > getCurrentBangkokMonth();
      const viewerQuery = client.from("viewer_tasks").select("*");
      const { data, error } = await (isFutureMonth
        ? viewerQuery.eq("month", month)
        : viewerQuery.or(`month.eq.${month},and(month.lt.${month},status.neq.delivered)`))
        .order("position", { ascending: true })
        .order("created_at", { ascending: true });

      if (!error && data) {
        const sanitized = (data as Partial<Task>[]).map((row) => ({
          id: row.id || "",
          title: row.title || "",
          customer_name: row.customer_name || "",
          customer_phone: "",
          customer_email: "",
          shipping_address: "",
          description: row.description || "",
          status: row.status || "todo",
          work_size: row.work_size || "A4",
          frame_type: row.frame_type || "",
          image_type: row.image_type || "",
          framing_steps: row.framing_steps || { ...DEFAULT_FRAMING_STEPS },
          agreed_price: 0,
          payment_status: "unpaid_deposit" as const,
          deposit_amount: 0,
          shipping_paid: false,
          month: row.month || month,
          original_month: row.original_month || row.month || month,
          due_date: row.due_date || null,
          delivery_date: row.delivery_date || null,
          position: row.position ?? 0,
          created_at: row.created_at || "",
          updated_at: row.updated_at || "",
        }));
        const deduped = Array.from(
          new Map(sanitized.map((t) => [t.id, t])).values()
        );
        return { tasks: deduped, mode: "supabase" };
      }
      return {
        tasks: [],
        mode: "supabase",
        error: error?.message || "ไม่สามารถโหลดข้อมูลมุมมอง Viewer ได้",
      };
    }

    const isFutureMonth = month > getCurrentBangkokMonth();
    const baseQuery = client.from("tasks").select("*");
    const { data, error } = await (isFutureMonth
      ? baseQuery.eq("month", month)
      : baseQuery.or(`month.eq.${month},and(month.lt.${month},status.neq.delivered)`))
      .order("position", { ascending: true })
      .order("created_at", { ascending: true });

    if (!error && data) {
      const deduped = Array.from(
        new Map((data as Task[]).map((t) => [t.id, t])).values()
      );
      return { tasks: deduped, mode: "supabase" };
    }
    return {
      tasks: filterTasksWithCarryOver(loadLocalTasks(), month),
      mode: "local",
      error:
        error?.message ||
        "ไม่สามารถเชื่อมต่อ Supabase ได้ ระบบสลับมาใช้ LocalStorage ชั่วคราว",
    };
  }

  const allLocal = loadLocalTasks();
  return {
    tasks: filterTasksWithCarryOver(allLocal, month),
    mode: "local",
  };
}

export async function fetchPastDeliveredTasks(
  month: string,
  role: UserRole = "owner"
): Promise<Task[]> {
  if (role !== "owner") return [];
  const client = getSupabaseClient();
  if (client) {
    const { data, error } = await client
      .from("tasks")
      .select("*")
      .lt("month", month)
      .eq("status", "delivered")
      .order("month", { ascending: false })
      .order("position", { ascending: true });
    if (!error && data) {
      return Array.from(
        new Map((data as Task[]).map((t) => [t.id, t])).values()
      );
    }
  }
  return loadLocalTasks()
    .filter((t) => t.month < month && t.status === "delivered")
    .sort((a, b) => (b.month || "").localeCompare(a.month || ""));
}

export async function createTask(input: CreateTaskInput): Promise<Task> {
  const nowIso = new Date().toISOString();
  const client = getSupabaseClient();

  if (client) {
    const { data, error } = await client
      .from("tasks")
      .insert([
        {
          title: input.title,
          customer_name: input.customer_name,
          customer_phone: input.customer_phone,
          customer_email: input.customer_email || "",
          order_channel: (input.order_channel || "Line").trim() || "Line",
          shipping_address: input.shipping_address,
          description: input.description,
          status: input.status,
          work_size: input.work_size,
          agreed_price: input.agreed_price,
          payment_status: input.payment_status,
          deposit_amount: input.deposit_amount,
          shipping_paid: Boolean(input.shipping_paid),
          month: input.month,
          original_month: (input.original_month || input.month || "").trim(),
          order_date: input.order_date || null,
          frame_type: input.frame_type || "",
          image_type: input.image_type || "",
          framing_steps: input.framing_steps || { ...DEFAULT_FRAMING_STEPS },
          due_date: input.due_date || null,
          delivery_date: input.delivery_date || null,
          position: Date.now() % 1000000,
        },
      ])
      .select()
      .single();

    if (!error && data) {
      return data as Task;
    }
    throw new Error(error?.message || "Failed to create task in Supabase");
  }

  const allLocal = loadLocalTasks();
  const newTask: Task = {
    id:
      typeof crypto !== "undefined" && crypto.randomUUID
        ? crypto.randomUUID()
        : `task-${Date.now()}`,
    title: input.title,
    customer_name: input.customer_name,
    customer_phone: input.customer_phone,
    customer_email: input.customer_email || "",
    order_channel: (input.order_channel || "Line").trim() || "Line",
    shipping_address: input.shipping_address,
    description: input.description,
    status: input.status,
    work_size: input.work_size || DEFAULT_WORK_SIZES[2],
    agreed_price: Number(input.agreed_price) || 0,
    payment_status: input.payment_status || "unpaid_deposit",
    deposit_amount: Number(input.deposit_amount) || 0,
    shipping_paid: Boolean(input.shipping_paid),
    month: input.month,
    original_month: (input.original_month || input.month || "").trim(),
    framing_steps: input.framing_steps || { ...DEFAULT_FRAMING_STEPS },
    due_date: input.due_date || null,
    delivery_date: input.delivery_date || null,
    position: allLocal.length,
    created_at: nowIso,
    updated_at: nowIso,
  };

  const updated = [...allLocal, newTask];
  saveLocalTasks(updated);
  return newTask;
}

export async function updateTask(
  id: string,
  updates: Partial<Omit<Task, "id" | "created_at">>
): Promise<Task> {
  const client = getSupabaseClient();

  if (client) {
    const { data, error } = await client
      .from("tasks")
      .update({ ...updates, updated_at: new Date().toISOString() })
      .eq("id", id)
      .select()
      .single();

    if (!error && data) {
      return data as Task;
    }
    throw new Error(error?.message || "Failed to update task in Supabase");
  }

  const allLocal = loadLocalTasks();
  let updatedTask: Task | null = null;
  const nextTasks = allLocal.map((t) => {
    if (t.id === id) {
      updatedTask = {
        ...t,
        ...updates,
        updated_at: new Date().toISOString(),
      };
      return updatedTask;
    }
    return t;
  });

  if (!updatedTask) {
    throw new Error("Task not found");
  }

  saveLocalTasks(nextTasks);
  return updatedTask;
}

export async function employeeMoveTaskStatus(
  taskId: string,
  newStatus: TaskStatus
): Promise<void> {
  const client = getSupabaseClient();
  if (client) {
    const { error } = await client.rpc("employee_move_task_status", {
      p_task_id: taskId,
      p_new_status: newStatus,
    });
    if (error) {
      throw new Error(error.message || "ไม่สามารถอัปเดตสถานะงานได้");
    }
    return;
  }

  const allLocal = loadLocalTasks();
  let found = false;
  const nextTasks = allLocal.map((t) => {
    if (t.id === taskId) {
      found = true;
      return {
        ...t,
        status: newStatus,
        updated_at: new Date().toISOString(),
      };
    }
    return t;
  });
  if (!found) {
    throw new Error("Task not found");
  }
  saveLocalTasks(nextTasks);
  await recordTaskStatusTransition(taskId, newStatus);
}

export async function employeeUpdateFramingSteps(
  taskId: string,
  framingSteps: FramingSteps
): Promise<void> {
  const sanitized: FramingSteps = {
    attach_frame: Boolean(framingSteps.attach_frame),
    make_flowers: Boolean(framingSteps.make_flowers),
    make_backdrop: Boolean(framingSteps.make_backdrop),
  };
  const client = getSupabaseClient();
  if (client) {
    const { error } = await client.rpc("employee_update_framing_steps", {
      p_task_id: taskId,
      p_framing_steps: sanitized,
    });
    if (error) {
      throw new Error(error.message || "ไม่สามารถอัปเดตขั้นตอนย่อยได้");
    }
    return;
  }

  const allLocal = loadLocalTasks();
  let found = false;
  const nextTasks = allLocal.map((t) => {
    if (t.id === taskId) {
      found = true;
      return {
        ...t,
        framing_steps: sanitized,
        updated_at: new Date().toISOString(),
      };
    }
    return t;
  });
  if (!found) {
    throw new Error("Task not found");
  }
  saveLocalTasks(nextTasks);
}

export async function deleteTask(id: string): Promise<void> {
  const client = getSupabaseClient();

  if (client) {
    const { error } = await client.from("tasks").delete().eq("id", id);
    if (error) {
      throw new Error(error.message);
    }
    return;
  }

  const allLocal = loadLocalTasks();
  saveLocalTasks(allLocal.filter((t) => t.id !== id));
}

export function loadLocalShippingHops(): ShippingHop[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(LOCAL_HOPS_KEY);
    return raw ? (JSON.parse(raw) as ShippingHop[]) : [];
  } catch {
    return [];
  }
}

export function saveLocalShippingHops(hops: ShippingHop[]): void {
  if (typeof window === "undefined") return;
  localStorage.setItem(LOCAL_HOPS_KEY, JSON.stringify(hops));
}

export async function fetchAllShippingHops(
  role: UserRole = "owner"
): Promise<ShippingHop[]> {
  if (role !== "owner") return [];
  const client = getSupabaseClient();
  if (client) {
    const { data, error } = await client
      .from("shipping_hops")
      .select("*")
      .order("hop_order", { ascending: true })
      .order("created_at", { ascending: true });
    if (!error && data) {
      return data as ShippingHop[];
    }
  }
  return loadLocalShippingHops();
}

export async function replaceTaskShippingHops(
  taskId: string,
  drafts: ShippingHopDraft[]
): Promise<ShippingHop[]> {
  const forceSpecial =
    drafts.length > 1 ||
    drafts.some((d) => {
      const carrier = d.carrier || "Flash";
      return carrier !== "Flash" && carrier !== "KEX";
    });
  const normalized = drafts.map((d, idx) => ({
    task_id: taskId,
    hop_order: idx + 1,
    carrier: d.carrier || "Flash",
    shipping_type: forceSpecial ? "special" : d.shipping_type || "normal",
    route_note: (d.route_note || "").trim(),
    tracking_no: (d.tracking_no || "").trim(),
    shop_cost: Math.max(0, Number(d.shop_cost) || 0),
    customer_cost: Math.max(0, Number(d.customer_cost) || 0),
    shipped_at: d.shipped_at || new Date().toISOString().slice(0, 10),
  }));

  const client = getSupabaseClient();
  if (client) {
    const { error: delErr } = await client
      .from("shipping_hops")
      .delete()
      .eq("task_id", taskId);
    if (delErr) throw new Error(delErr.message);

    if (normalized.length === 0) return [];
    const { data, error: insErr } = await client
      .from("shipping_hops")
      .insert(normalized)
      .select();
    if (insErr) throw new Error(insErr.message);
    return (data as ShippingHop[]) || [];
  }

  const others = loadLocalShippingHops().filter((h) => h.task_id !== taskId);
  const created: ShippingHop[] = normalized.map((n, idx) => ({
    ...n,
    id: `hop-${Date.now()}-${idx}`,
    created_at: new Date().toISOString(),
  }));
  saveLocalShippingHops([...others, ...created]);
  return created;
}

export function loadLocalStatusHistory(): TaskStatusHistory[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(LOCAL_STATUS_HISTORY_KEY);
    return raw ? (JSON.parse(raw) as TaskStatusHistory[]) : [];
  } catch {
    return [];
  }
}

export function saveLocalStatusHistory(history: TaskStatusHistory[]): void {
  if (typeof window === "undefined") return;
  localStorage.setItem(LOCAL_STATUS_HISTORY_KEY, JSON.stringify(history));
}

export async function fetchAllStatusHistory(): Promise<TaskStatusHistory[]> {
  const client = getSupabaseClient();
  if (client) {
    try {
      const { data, error } = await client
        .from("task_status_history")
        .select("*")
        .order("entered_at", { ascending: true });
      if (!error && data) {
        return data as TaskStatusHistory[];
      }
    } catch {
      // Fallback to localStorage if table doesn't exist yet
    }
  }
  return loadLocalStatusHistory();
}

export async function recordTaskStatusTransition(
  taskId: string,
  newStatus: TaskStatus,
  closeImmediately = false
): Promise<void> {
  const nowIso = new Date().toISOString();
  const exitedAt = closeImmediately ? nowIso : null;

  // Always update local history cache
  const local = loadLocalStatusHistory().map((h) =>
    h.task_id === taskId && !h.exited_at ? { ...h, exited_at: nowIso } : h
  );
  local.push({
    id: `hist-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    task_id: taskId,
    status: newStatus,
    entered_at: nowIso,
    exited_at: exitedAt,
    created_at: nowIso,
  });
  saveLocalStatusHistory(local);

  const client = getSupabaseClient();
  if (client) {
    try {
      await client
        .from("task_status_history")
        .update({ exited_at: nowIso })
        .eq("task_id", taskId)
        .is("exited_at", null);

      await client.from("task_status_history").insert([
        {
          task_id: taskId,
          status: newStatus,
          entered_at: nowIso,
          exited_at: exitedAt,
        },
      ]);
    } catch {
      // Ignore if table not yet migrated
    }
  }
}

export async function stopDeliveredTimer(taskId: string): Promise<void> {
  const nowIso = new Date().toISOString();
  const local = loadLocalStatusHistory().map((h) =>
    h.task_id === taskId && h.status === "delivered" && !h.exited_at
      ? { ...h, exited_at: nowIso }
      : h
  );
  saveLocalStatusHistory(local);

  const client = getSupabaseClient();
  if (client) {
    try {
      await client
        .from("task_status_history")
        .update({ exited_at: nowIso })
        .eq("task_id", taskId)
        .eq("status", "delivered")
        .is("exited_at", null);
    } catch {
      // Ignore if table not yet migrated
    }
  }
}

export async function reopenDeliveredTimer(taskId: string): Promise<void> {
  const local = loadLocalStatusHistory();
  let lastIdx = -1;
  for (let i = local.length - 1; i >= 0; i--) {
    if (local[i].task_id === taskId && local[i].status === "delivered") {
      lastIdx = i;
      break;
    }
  }
  if (lastIdx >= 0 && local[lastIdx].exited_at) {
    local[lastIdx] = { ...local[lastIdx], exited_at: null };
    saveLocalStatusHistory(local);
  }

  const client = getSupabaseClient();
  if (client) {
    try {
      const { data } = await client
        .from("task_status_history")
        .select("id, exited_at")
        .eq("task_id", taskId)
        .eq("status", "delivered")
        .order("entered_at", { ascending: false })
        .limit(1);
      if (data && data.length > 0 && data[0].exited_at) {
        await client
          .from("task_status_history")
          .update({ exited_at: null })
          .eq("id", data[0].id);
      }
    } catch {
      // Ignore if table not yet migrated
    }
  }
}

function loadLocalExpenses(): Expense[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(LOCAL_EXPENSES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as Expense[]) : [];
  } catch {
    return [];
  }
}

function saveLocalExpenses(expenses: Expense[]): void {
  if (typeof window === "undefined") return;
  localStorage.setItem(LOCAL_EXPENSES_KEY, JSON.stringify(expenses));
}

export async function fetchAllTasks(role: UserRole = "owner"): Promise<Task[]> {
  if (role !== "owner") return [];
  const client = getSupabaseClient();
  if (client) {
    const { data, error } = await client
      .from("tasks")
      .select("*")
      .order("order_date", { ascending: false, nullsFirst: false })
      .order("month", { ascending: false })
      .order("position", { ascending: true });
    if (!error && data) {
      return Array.from(
        new Map((data as Task[]).map((t) => [t.id, t])).values()
      );
    }
  }
  return loadLocalTasks();
}

export async function fetchAllExpenses(
  role: UserRole = "owner"
): Promise<Expense[]> {
  if (role !== "owner") return [];
  const client = getSupabaseClient();
  if (client) {
    const { data, error } = await client
      .from("expenses")
      .select("*")
      .order("expense_date", { ascending: false })
      .order("created_at", { ascending: false });
    if (!error && data) {
      const rows = data as Expense[];
      saveLocalExpenses(rows);
      return rows;
    }
  }
  return loadLocalExpenses();
}

export async function createExpense(
  input: CreateExpenseInput
): Promise<Expense> {
  const client = getSupabaseClient();
  const payload = {
    expense_date: input.expense_date,
    month: input.month,
    title: input.title.trim(),
    amount: Math.max(0, Number(input.amount) || 0),
    category: input.category || "อื่น ๆ",
    note: (input.note || "").trim(),
  };

  if (client) {
    const { data, error } = await client
      .from("expenses")
      .insert([payload])
      .select()
      .single();
    if (!error && data) {
      return data as Expense;
    }
    throw new Error(error?.message || "ไม่สามารถบันทึกรายจ่ายได้");
  }

  const nowIso = new Date().toISOString();
  const created: Expense = {
    id:
      typeof crypto !== "undefined" && crypto.randomUUID
        ? crypto.randomUUID()
        : `exp-${Date.now()}`,
    ...payload,
    created_at: nowIso,
    updated_at: nowIso,
  };
  saveLocalExpenses([created, ...loadLocalExpenses()]);
  return created;
}

export async function deleteExpense(expenseId: string): Promise<void> {
  const client = getSupabaseClient();
  if (client) {
    const { error } = await client
      .from("expenses")
      .delete()
      .eq("id", expenseId);
    if (error) {
      throw new Error(error.message || "ไม่สามารถลบรายจ่ายได้");
    }
  }
  saveLocalExpenses(loadLocalExpenses().filter((e) => e.id !== expenseId));
}
