export type TaskStatus =
  | "todo"
  | "draft"
  | "waiting_draft"
  | "revise_draft"
  | "cutting"
  | "framing"
  | "backdrop"
  | "ready_to_ship"
  | "delivered";

export type WorkSize =
  | "A2"
  | "A3"
  | "A4"
  | "A5"
  | "10x15 cm"
  | "13x18 cm"
  | "20x25 cm"
  | "25x25 cm"
  | "35x35 cm"
  | "40x50 cm"
  | "อื่นๆ";

export type PaymentStatus = "unpaid_deposit" | "deposit_paid" | "fully_paid";

export const DEFAULT_WORK_SIZES: WorkSize[] = [
  "A2",
  "A3",
  "A4",
  "A5",
  "10x15 cm",
  "13x18 cm",
  "20x25 cm",
  "25x25 cm",
  "35x35 cm",
  "40x50 cm",
  "อื่นๆ",
];

export interface FramingSteps {
  attach_frame: boolean;
  make_flowers: boolean;
  make_backdrop: boolean;
}

export const DEFAULT_FRAMING_STEPS: FramingSteps = {
  attach_frame: false,
  make_flowers: false,
  make_backdrop: false,
};

export const FRAMING_STEP_ITEMS: {
  key: keyof FramingSteps;
  label: string;
}[] = [
  { key: "attach_frame", label: "ติดกรอบ" },
  { key: "make_flowers", label: "ทำดอกไม้" },
  { key: "make_backdrop", label: "ทำฉากหลัง" },
];

export type QuotaMap = Record<WorkSize, number>;

export interface Task {
  id: string;
  title: string;
  customer_name: string;
  customer_phone: string; // เบอร์โทรศัพท์ลูกค้า (ไม่บังคับใส่)
  customer_email: string; // อีเมลลูกค้า (legacy / optional)
  order_channel?: string; // ช่องทางสั่งงาน (Line, Tiktok, IG, อื่นๆ / ระบุเอง)
  shipping_address: string; // ที่อยู่จัดส่งของลูกค้า
  description: string;
  status: TaskStatus;
  work_size: WorkSize;
  agreed_price: number;
  payment_status: PaymentStatus;
  deposit_amount: number;
  shipping_paid: boolean;
  month: string; // Format: "YYYY-MM"
  original_month?: string; // เดือนแรกที่เปิดงาน (Format: "YYYY-MM")
  order_date?: string | null;
  frame_type?: string;
  image_type?: string;
  framing_steps?: FramingSteps;
  due_date: string | null;
  delivery_date: string | null;
  position: number;
  created_at: string;
  updated_at: string;
}

export interface CreateTaskInput {
  title: string;
  customer_name: string;
  customer_phone: string;
  customer_email: string;
  order_channel?: string;
  shipping_address: string;
  description: string;
  status: TaskStatus;
  work_size: WorkSize;
  agreed_price: number;
  payment_status: PaymentStatus;
  deposit_amount: number;
  shipping_paid?: boolean;
  month: string;
  original_month?: string;
  order_date?: string | null;
  frame_type?: string;
  image_type?: string;
  framing_steps?: FramingSteps;
  due_date: string | null;
  delivery_date: string | null;
}

export const FRAME_TYPE_OPTIONS = [
  "ดอกไม้ธรรมดา",
  "สวนดอกไม้",
  "พื้นหลัง custom",
  "เดซี่ ทานตะวัน",
  "เดซี่ ล้วน",
  "ทานตะวัน ล้วน",
  "ดอกพุ่มไฮเดรนเยีย",
  "เปลี่ยนดอกไม้",
  "ใบสน",
  "ตีม",
  "ซุ้มประตูโค้ง",
  "Backdrop",
  "ไม่มีเลเยอร์ มินิมอล",
  "อื่นๆ",
] as const;

export type FrameType = (typeof FRAME_TYPE_OPTIONS)[number] | "";

export const IMAGE_TYPE_OPTIONS = [
  "เดี่ยว",
  "คู่",
  "เพิ่มคน",
  "ไม่มีคน",
  "อื่นๆ",
] as const;

export const ORDER_CHANNEL_OPTIONS = [
  "Line",
  "Tiktok",
  "IG",
  "อื่นๆ",
] as const;

export type ImageType = (typeof IMAGE_TYPE_OPTIONS)[number] | "";

export const EXPENSE_CATEGORIES = [
  "ค่าแรง part time",
  "ค่าส่งของ",
  "กรอบรูป",
  "อุปกรณ์การทำงาน",
  "กระดาษ",
  "ตกแต่ง packaging",
  "กาว/ เทปโฟม",
  "กล่องพัสดุ",
  "แผ่น mat",
  "การ์ด/ สติ๊กเกอร์",
  "อื่น ๆ",
] as const;

export interface Expense {
  id: string;
  expense_date: string; // YYYY-MM-DD
  month: string; // YYYY-MM
  title: string;
  amount: number;
  category: string;
  note: string;
  created_at?: string;
  updated_at?: string;
}

export interface CreateExpenseInput {
  expense_date: string;
  month: string;
  title: string;
  amount: number;
  category: string;
  note?: string;
}

export interface SupabaseConfig {
  url: string;
  anonKey: string;
}

export type ShippingType = "normal" | "special";

export const SHIPPING_CARRIERS = [
  "Flash",
  "KEX",
  "J&T",
  "ไปรษณีย์ไทย (ธรรมดา)",
  "ไปรษณีย์ไทย (EMS)",
  "นครชัยแอร์",
  "Grab",
  "Lalamove",
  "DHL",
  "อื่นๆ",
] as const;

export interface ShippingHop {
  id: string;
  task_id: string;
  hop_order: number;
  carrier: string;
  shipping_type: ShippingType;
  route_note: string;
  tracking_no: string;
  shop_cost: number;
  customer_cost: number;
  shipped_at: string; // YYYY-MM-DD
  created_at?: string;
}

export interface ShippingHopDraft {
  id?: string;
  hop_order: number;
  carrier: string;
  shipping_type: ShippingType;
  route_note: string;
  tracking_no: string;
  total_cost?: number;
  shop_cost: number;
  customer_cost: number;
  shipped_at: string;
}

export type UserRole = "owner" | "employee" | "viewer";

export interface ManagedUserRole {
  user_id: string;
  email: string;
  role: "employee" | "viewer";
  created_at?: string;
}

export interface TaskStatusHistory {
  id: string;
  task_id: string;
  status: TaskStatus;
  entered_at: string;
  exited_at: string | null;
  created_at?: string;
}
