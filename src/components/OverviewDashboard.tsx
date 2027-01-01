"use client";

import React, { useMemo, useState } from "react";
import {
  CreateExpenseInput,
  EXPENSE_CATEGORIES,
  Expense,
  ShippingHop,
  Task,
  TaskStatus,
  TaskStatusHistory,
} from "@/types/task";

const THAI_MONTHS = [
  "มกราคม",
  "กุมภาพันธ์",
  "มีนาคม",
  "เมษายน",
  "พฤษภาคม",
  "มิถุนายน",
  "กรกฎาคม",
  "สิงหาคม",
  "กันยายน",
  "ตุลาคม",
  "พฤศจิกายน",
  "ธันวาคม",
];

const THAI_SHORT_MONTHS = [
  "ม.ค.",
  "ก.พ.",
  "มี.ค.",
  "เม.ย.",
  "พ.ค.",
  "มิ.ย.",
  "ก.ค.",
  "ส.ค.",
  "ก.ย.",
  "ต.ค.",
  "พ.ย.",
  "ธ.ค.",
];

const STATUS_LABELS: Record<TaskStatus, string> = {
  todo: "ยังไม่เริ่ม",
  draft: "วาดดราฟ",
  revise_draft: "แก้ดราฟ",
  waiting_draft: "ส่งดราฟแล้ว",
  cutting: "คอนเฟิร์มดราฟแล้ว",
  framing: "ทำกรอบ",
  backdrop: "ทำคน",
  ready_to_ship: "รอส่ง",
  delivered: "ส่งแล้ว",
};

const DONUT_COLORS = [
  "#ca5151",
  "#cc8867",
  "#789ea5",
  "#d99b52",
  "#8b6f9e",
  "#5d8f7e",
  "#c97a8b",
  "#6e87b8",
  "#b59449",
  "#8c7a6b",
  "#a36757",
];

function formatTHB(amount: number): string {
  return new Intl.NumberFormat("th-TH", {
    maximumFractionDigits: 0,
  }).format(Math.round(amount || 0));
}

function formatThaiDate(dateStr?: string | null): string {
  if (!dateStr) return "-";
  const parts = dateStr.split("-").map(Number);
  if (parts.length !== 3) return dateStr;
  const [y, m, d] = parts;
  return `${d} ${THAI_SHORT_MONTHS[m - 1] || ""} ${y}`;
}

function getEffectiveOrderDate(task: Task): string {
  if (task.order_date && /^\d{4}-\d{2}-\d{2}$/.test(task.order_date)) {
    return task.order_date;
  }
  if (task.month && /^\d{4}-\d{2}$/.test(task.month)) {
    return `${task.month}-01`;
  }
  return (task.created_at || "").slice(0, 10) || "2026-01-01";
}

function getEffectiveBoardMonth(task: Task): string {
  if (task.original_month && /^\d{4}-\d{2}$/.test(task.original_month)) {
    return task.original_month;
  }
  if (task.month && /^\d{4}-\d{2}$/.test(task.month)) {
    return task.month;
  }
  return getEffectiveOrderDate(task).slice(0, 7);
}

function getTopValue(values: string[]): { value: string; count: number } {
  const counts = new Map<string, number>();
  values.forEach((raw) => {
    const v = (raw || "").trim();
    if (!v) return;
    counts.set(v, (counts.get(v) || 0) + 1);
  });
  let bestVal = "-";
  let bestCount = 0;
  counts.forEach((cnt, val) => {
    if (cnt > bestCount) {
      bestCount = cnt;
      bestVal = val;
    }
  });
  return { value: bestVal, count: bestCount };
}

function getRankedValues(
  values: string[]
): { value: string; count: number; percent: number }[] {
  const counts = new Map<string, number>();
  let total = 0;
  values.forEach((raw) => {
    const v = (raw || "").trim();
    if (!v) return;
    counts.set(v, (counts.get(v) || 0) + 1);
    total += 1;
  });
  return Array.from(counts.entries())
    .map(([value, count]) => ({
      value,
      count,
      percent: total > 0 ? Math.round((count / total) * 1000) / 10 : 0,
    }))
    .sort((a, b) => b.count - a.count);
}

function getRankedSizesWithRevenue(
  taskList: Task[]
): { value: string; count: number; percent: number; revenue: number }[] {
  const map = new Map<string, { count: number; revenue: number }>();
  let total = 0;
  taskList.forEach((t) => {
    const v = (t.work_size || "").trim();
    if (!v) return;
    const prev = map.get(v) || { count: 0, revenue: 0 };
    map.set(v, {
      count: prev.count + 1,
      revenue: prev.revenue + (Number(t.agreed_price) || 0),
    });
    total += 1;
  });
  return Array.from(map.entries())
    .map(([value, info]) => ({
      value,
      count: info.count,
      revenue: info.revenue,
      percent: total > 0 ? Math.round((info.count / total) * 1000) / 10 : 0,
    }))
    .sort((a, b) => b.count - a.count);
}

function buildDonutSegments(
  items: { value: string; count: number; percent: number }[],
  radius: number
) {
  const total = items.reduce((s, i) => s + i.count, 0);
  if (total <= 0) return [];
  const circumference = 2 * Math.PI * radius;
  let offset = 0;
  return items.map((item, idx) => {
    const ratio = item.count / total;
    const dash = ratio * circumference;
    const seg = {
      ...item,
      color: DONUT_COLORS[idx % DONUT_COLORS.length],
      strokeDasharray: `${dash} ${circumference - dash}`,
      strokeDashoffset: -offset,
    };
    offset += dash;
    return seg;
  });
}

function getTodayBangkokStr(): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Bangkok",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const y = parts.find((p) => p.type === "year")?.value || "2026";
  const m = parts.find((p) => p.type === "month")?.value || "01";
  const d = parts.find((p) => p.type === "day")?.value || "01";
  return `${y}-${m}-${d}`;
}

function diffDaysFromToday(dateStr?: string | null): number | null {
  if (!dateStr || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return null;
  const today = getTodayBangkokStr();
  const t1 = Date.parse(`${today}T00:00:00Z`);
  const t2 = Date.parse(`${dateStr}T00:00:00Z`);
  if (Number.isNaN(t1) || Number.isNaN(t2)) return null;
  return Math.max(0, Math.floor((t1 - t2) / 86400000));
}

export interface OverviewDashboardProps {
  selectedMonth: string;
  onSelectMonth: (ym: string) => void;
  allTasks: Task[];
  allExpenses: Expense[];
  allShippingHops: ShippingHop[];
  allStatusHistory: TaskStatusHistory[];
  isTaskOverdueFn: (task: Task, history: TaskStatusHistory[]) => boolean;
  onEditTask: (task: Task) => void;
  onAddExpense: (input: CreateExpenseInput) => Promise<void>;
  onDeleteExpense: (expenseId: string) => Promise<void>;
}

type CombinedExpense = Expense & { isAutoShipping?: boolean };

export default function OverviewDashboard({
  selectedMonth,
  onSelectMonth,
  allTasks,
  allExpenses,
  allShippingHops,
  allStatusHistory,
  isTaskOverdueFn,
  onEditTask,
  onAddExpense,
  onDeleteExpense,
}: OverviewDashboardProps) {
  const [periodMode, setPeriodMode] = useState<"monthly" | "yearly">("monthly");
  const [bestSellerChartScope, setBestSellerChartScope] = useState<
    "scoped" | "all"
  >("scoped");
  const [selectedYearStr, selectedMonthNumStr] = selectedMonth.split("-");
  const selectedYear = Number(selectedYearStr) || 2026;
  const selectedMonthNum = Number(selectedMonthNumStr) || 1;
  const selectedThaiMonth = THAI_MONTHS[selectedMonthNum - 1] || "";

  // Add Expense inline form state
  const [showAddExpense, setShowAddExpense] = useState(false);
  const [expDate, setExpDate] = useState(() => getTodayBangkokStr());
  const [expTitle, setExpTitle] = useState("");
  const [expAmount, setExpAmount] = useState("");
  const [expCategory, setExpCategory] = useState<string>(EXPENSE_CATEGORIES[0]);
  const [expNote, setExpNote] = useState("");
  const [expSaving, setExpSaving] = useState(false);

  const combinedExpenses = useMemo<CombinedExpense[]>(() => {
    const taskMap = new Map<string, Task>();
    allTasks.forEach((t) => taskMap.set(t.id, t));
    const hopExpenses: CombinedExpense[] = allShippingHops
      .filter((h) => (Number(h.shop_cost) || 0) > 0)
      .map((h) => {
        const linkedTask = taskMap.get(h.task_id);
        const dateStr =
          h.shipped_at && /^\d{4}-\d{2}-\d{2}$/.test(h.shipped_at)
            ? h.shipped_at
            : linkedTask
            ? getEffectiveOrderDate(linkedTask)
            : getTodayBangkokStr();
        const labelParts = [h.carrier || "ขนส่ง"];
        if (linkedTask?.customer_name) {
          labelParts.push(`คุณ${linkedTask.customer_name}`);
        } else if (linkedTask?.title) {
          labelParts.push(linkedTask.title);
        }
        return {
          id: `ship-hop-${h.id}`,
          expense_date: dateStr,
          month: dateStr.slice(0, 7),
          title: `ค่าส่ง (${labelParts.join(" • ")})`,
          amount: Number(h.shop_cost) || 0,
          category: "ค่าส่งของ",
          note: h.route_note || h.tracking_no || "",
          isAutoShipping: true,
        };
      });
    return [
      ...allExpenses.map((e) => ({ ...e, isAutoShipping: false })),
      ...hopExpenses,
    ];
  }, [allExpenses, allShippingHops, allTasks]);

  const availableYears = useMemo(() => {
    const set = new Set<number>([2025, 2026, 2027, selectedYear]);
    allTasks.forEach((t) => {
      const y = Number(getEffectiveBoardMonth(t).slice(0, 4));
      if (y >= 2020 && y <= 2100) set.add(y);
    });
    combinedExpenses.forEach((e) => {
      const y = Number((e.expense_date || e.month || "").slice(0, 4));
      if (y >= 2020 && y <= 2100) set.add(y);
    });
    return Array.from(set).sort((a, b) => b - a);
  }, [allTasks, combinedExpenses, selectedYear]);

  const metrics = useMemo(() => {
    const yearPrefix = `${selectedYear}-`;

    const allTimeCount = allTasks.length;
    const allTimeRevenue = allTasks.reduce(
      (sum, t) => sum + (Number(t.agreed_price) || 0),
      0
    );

    const yearlyTasks = allTasks
      .filter((t) => getEffectiveBoardMonth(t).startsWith(yearPrefix))
      .sort((a, b) =>
        getEffectiveOrderDate(b).localeCompare(getEffectiveOrderDate(a))
      );
    const monthlyTasks = allTasks
      .filter((t) => getEffectiveBoardMonth(t) === selectedMonth)
      .sort((a, b) =>
        getEffectiveOrderDate(b).localeCompare(getEffectiveOrderDate(a))
      );

    const scopedTasks = periodMode === "yearly" ? yearlyTasks : monthlyTasks;

    const yearlyCount = yearlyTasks.length;
    const yearlyRevenue = yearlyTasks.reduce(
      (sum, t) => sum + (Number(t.agreed_price) || 0),
      0
    );

    const scopedCount = scopedTasks.length;
    const scopedRevenue = scopedTasks.reduce(
      (sum, t) => sum + (Number(t.agreed_price) || 0),
      0
    );

    let scopedShopCost = 0;
    let scopedOwnerSalary = 0;
    let scopedShopCostPreMar = 0;
    let scopedShopCostPostMar = 0;
    let scopedOwnerSalaryPreMar = 0;
    let scopedOwnerSalaryPostMar = 0;
    let hasPreMarch = false;
    let hasPostMarch = false;
    scopedTasks.forEach((t) => {
      const price = Number(t.agreed_price) || 0;
      const d = getEffectiveOrderDate(t);
      if (d < "2026-03-01") {
        hasPreMarch = true;
        scopedShopCost += price * 0.4;
        scopedOwnerSalary += price * 0.6;
        scopedShopCostPreMar += price * 0.4;
        scopedOwnerSalaryPreMar += price * 0.6;
      } else {
        hasPostMarch = true;
        scopedShopCost += price * 0.6;
        scopedOwnerSalary += price * 0.4;
        scopedShopCostPostMar += price * 0.6;
        scopedOwnerSalaryPostMar += price * 0.4;
      }
    });

    let totalShopFundGross = 0;
    allTasks.forEach((t) => {
      const price = Number(t.agreed_price) || 0;
      const d = getEffectiveOrderDate(t);
      totalShopFundGross += d < "2026-03-01" ? price * 0.4 : price * 0.6;
    });

    let yearlyShopCost = 0;
    yearlyTasks.forEach((t) => {
      const price = Number(t.agreed_price) || 0;
      const d = getEffectiveOrderDate(t);
      yearlyShopCost += d < "2026-03-01" ? price * 0.4 : price * 0.6;
    });

    const totalAllExpenses = combinedExpenses.reduce(
      (sum, e) => sum + (Number(e.amount) || 0),
      0
    );
    const accumulatedShopFund = totalShopFundGross - totalAllExpenses;

    // Best Seller
    const bestFrameAll = getTopValue(allTasks.map((t) => t.frame_type || ""));
    const bestFrameYear = getTopValue(
      yearlyTasks.map((t) => t.frame_type || "")
    );
    const bestFrameMonth = getTopValue(
      monthlyTasks.map((t) => t.frame_type || "")
    );

    const bestImageAll = getTopValue(allTasks.map((t) => t.image_type || ""));
    const bestImageYear = getTopValue(
      yearlyTasks.map((t) => t.image_type || "")
    );
    const bestImageMonth = getTopValue(
      monthlyTasks.map((t) => t.image_type || "")
    );

    const bestSizeAll = getTopValue(allTasks.map((t) => t.work_size || ""));
    const bestSizeYear = getTopValue(yearlyTasks.map((t) => t.work_size || ""));
    const bestSizeMonth = getTopValue(
      monthlyTasks.map((t) => t.work_size || "")
    );
    const rankedFramesScoped = getRankedValues(
      scopedTasks.map((t) => t.frame_type || "")
    );
    const rankedFramesAllTime = getRankedValues(
      allTasks.map((t) => t.frame_type || "")
    );
    const rankedImagesScoped = getRankedValues(
      scopedTasks.map((t) => t.image_type || "")
    );
    const rankedImagesAllTime = getRankedValues(
      allTasks.map((t) => t.image_type || "")
    );
    const rankedSizesScoped = getRankedSizesWithRevenue(scopedTasks);
    const rankedSizesAllTime = getRankedSizesWithRevenue(allTasks);

    // 12-month sales vs expenses trend for selectedYear
    const monthlyTrend = THAI_SHORT_MONTHS.map((label, idx) => {
      const mStr = `${selectedYear}-${String(idx + 1).padStart(2, "0")}`;
      const mTasks = yearlyTasks.filter(
        (t) => getEffectiveBoardMonth(t) === mStr
      );
      const mExps = combinedExpenses.filter(
        (e) => (e.month || (e.expense_date || "").slice(0, 7)) === mStr
      );
      const revenue = mTasks.reduce(
        (s, t) => s + (Number(t.agreed_price) || 0),
        0
      );
      const expenses = mExps.reduce((s, e) => s + (Number(e.amount) || 0), 0);
      return {
        monthStr: mStr,
        label,
        count: mTasks.length,
        revenue,
        expenses,
      };
    });
    const maxTrendValue = Math.max(
      1,
      ...monthlyTrend.map((d) => Math.max(d.revenue, d.expenses))
    );

    // Overdue active tasks
    const overdueTasks = allTasks
      .filter(
        (t) => t.status !== "delivered" && isTaskOverdueFn(t, allStatusHistory)
      )
      .map((t) => ({
        task: t,
        daysLate: diffDaysFromToday(t.delivery_date || t.due_date),
      }));

    // Unpaid / partially paid tasks (work balance or unpaid customer shipping)
    const custShipByTask = new Map<string, number>();
    allShippingHops.forEach((h) => {
      const c = Number(h.customer_cost) || 0;
      if (c > 0) {
        custShipByTask.set(h.task_id, (custShipByTask.get(h.task_id) || 0) + c);
      }
    });

    const unpaidTasks = allTasks
      .map((t) => {
        const price = Number(t.agreed_price) || 0;
        const deposit = Number(t.deposit_amount) || 0;
        const remainingWork =
          t.payment_status === "fully_paid"
            ? 0
            : t.payment_status === "deposit_paid"
            ? Math.max(0, price - deposit)
            : Math.max(0, price);
        const custShip = custShipByTask.get(t.id) || 0;
        const remainingShipping =
          custShip > 0 && !t.shipping_paid ? custShip : 0;
        const totalRemaining = remainingWork + remainingShipping;
        let statusLabel = "ค้างชำระ";
        if (remainingWork > 0 && remainingShipping > 0) {
          statusLabel =
            t.payment_status === "deposit_paid"
              ? "ค้างส่วนที่เหลือ + ค่าส่ง"
              : "ยังไม่จ่าย + ค่าส่ง";
        } else if (remainingWork > 0) {
          statusLabel =
            t.payment_status === "deposit_paid"
              ? "มัดจำแล้ว (ค้างส่วนที่เหลือ)"
              : "ยังไม่ชำระเงิน";
        } else if (remainingShipping > 0) {
          statusLabel = "ค้างค่าส่ง";
        } else if (t.payment_status !== "fully_paid") {
          statusLabel =
            t.payment_status === "deposit_paid"
              ? "มัดจำแล้ว"
              : "ยังไม่ชำระเงิน";
        }
        return {
          task: t,
          remainingWork,
          remainingShipping,
          totalRemaining,
          statusLabel,
        };
      })
      .filter(
        (item) =>
          item.totalRemaining > 0 || item.task.payment_status !== "fully_paid"
      )
      .sort((a, b) => b.totalRemaining - a.totalRemaining);

    const totalUnpaidAmount = unpaidTasks.reduce(
      (sum, item) => sum + item.totalRemaining,
      0
    );

    // Expenses (manual + auto shop shipping costs)
    const monthlyExpenses = combinedExpenses
      .filter(
        (e) =>
          (e.month || (e.expense_date || "").slice(0, 7)) === selectedMonth
      )
      .sort((a, b) =>
        (b.expense_date || "").localeCompare(a.expense_date || "")
      );
    const yearlyExpenses = combinedExpenses
      .filter((e) => (e.expense_date || e.month || "").startsWith(yearPrefix))
      .sort((a, b) =>
        (b.expense_date || "").localeCompare(a.expense_date || "")
      );
    const scopedExpenses =
      periodMode === "yearly" ? yearlyExpenses : monthlyExpenses;
    const scopedExpensesTotal = scopedExpenses.reduce(
      (sum, e) => sum + (Number(e.amount) || 0),
      0
    );
    const yearlyExpensesTotal = yearlyExpenses.reduce(
      (sum, e) => sum + (Number(e.amount) || 0),
      0
    );
    const yearlyShopNet = yearlyShopCost - yearlyExpensesTotal;
    const scopedShopNet = scopedShopCost - scopedExpensesTotal;

    const groupByCat = (list: CombinedExpense[]) => {
      const map = new Map<string, number>();
      list.forEach((e) => {
        const cat = (e.category || "อื่น ๆ").trim() || "อื่น ๆ";
        map.set(cat, (map.get(cat) || 0) + (Number(e.amount) || 0));
      });
      return Array.from(map.entries())
        .map(([category, total]) => ({ category, total }))
        .sort((a, b) => b.total - a.total);
    };

    const scopedExpenseByCat = groupByCat(scopedExpenses);
    const yearlyExpenseByCat = groupByCat(yearlyExpenses);
    const allTimeExpenseByCat = groupByCat(combinedExpenses);

    return {
      allTimeCount,
      allTimeRevenue,
      yearlyCount,
      yearlyRevenue,
      scopedCount,
      scopedRevenue,
      scopedShopCost,
      scopedOwnerSalary,
      scopedShopCostPreMar,
      scopedShopCostPostMar,
      scopedOwnerSalaryPreMar,
      scopedOwnerSalaryPostMar,
      hasPreMarch,
      hasPostMarch,
      totalAllExpenses,
      accumulatedShopFund,
      yearlyExpensesTotal,
      yearlyShopNet,
      scopedShopNet,
      scopedTasks,
      overdueTasks,
      unpaidTasks,
      totalUnpaidAmount,
      bestFrameAll,
      bestFrameYear,
      bestFrameMonth,
      bestImageAll,
      bestImageYear,
      bestImageMonth,
      bestSizeAll,
      bestSizeYear,
      bestSizeMonth,
      rankedFramesScoped,
      rankedFramesAllTime,
      rankedImagesScoped,
      rankedImagesAllTime,
      rankedSizesScoped,
      rankedSizesAllTime,
      monthlyTrend,
      maxTrendValue,
      scopedExpenses,
      scopedExpensesTotal,
      scopedExpenseByCat,
      yearlyExpenseByCat,
      allTimeExpenseByCat,
    };
  }, [
    allTasks,
    allShippingHops,
    combinedExpenses,
    allStatusHistory,
    selectedMonth,
    selectedYear,
    periodMode,
    isTaskOverdueFn,
  ]);

  const handleSubmitExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!expTitle.trim()) return;
    const amt = Math.max(0, Number(expAmount) || 0);
    const safeDate = /^\d{4}-\d{2}-\d{2}$/.test(expDate)
      ? expDate
      : `${selectedMonth}-01`;
    setExpSaving(true);
    try {
      await onAddExpense({
        expense_date: safeDate,
        month: safeDate.slice(0, 7),
        title: expTitle.trim(),
        amount: amt,
        category: expCategory,
        note: expNote.trim(),
      });
      setExpTitle("");
      setExpAmount("");
      setExpNote("");
      setShowAddExpense(false);
    } finally {
      setExpSaving(false);
    }
  };

  // Large SVG donut chart (240x240 viewBox, r=86, strokeWidth=38)
  const donutSegments = useMemo(() => {
    const total = metrics.scopedExpensesTotal;
    if (total <= 0) return [];
    const radius = 86;
    const circumference = 2 * Math.PI * radius;
    let offset = 0;
    return metrics.scopedExpenseByCat.map((item, idx) => {
      const ratio = item.total / total;
      const dash = ratio * circumference;
      const seg = {
        ...item,
        percent: Math.round(ratio * 1000) / 10,
        color: DONUT_COLORS[idx % DONUT_COLORS.length],
        strokeDasharray: `${dash} ${circumference - dash}`,
        strokeDashoffset: -offset,
      };
      offset += dash;
      return seg;
    });
  }, [metrics.scopedExpenseByCat, metrics.scopedExpensesTotal]);

  const periodLabel =
    periodMode === "yearly"
      ? `ปี ${selectedYear} (พ.ศ. ${selectedYear + 543})`
      : `เดือน ${selectedThaiMonth} ${selectedYear}`;

  const shopRateBadge =
    periodMode === "yearly"
      ? metrics.hasPreMarch && metrics.hasPostMarch
        ? "40% / 60%"
        : metrics.hasPostMarch || selectedYear > 2026
        ? "60%"
        : "40%"
      : selectedMonth >= "2026-03"
      ? "60%"
      : "40%";

  const ownerRateBadge =
    periodMode === "yearly"
      ? metrics.hasPreMarch && metrics.hasPostMarch
        ? "60% / 40%"
        : metrics.hasPostMarch || selectedYear > 2026
        ? "40%"
        : "60%"
      : selectedMonth >= "2026-03"
      ? "40%"
      : "60%";

  return (
    <section className="max-w-[1850px] mx-auto w-full min-w-0 overflow-x-clip px-3 sm:px-6 py-4 space-y-4">
      {/* Top Banner + Monthly/Yearly Switcher + Year/Month Selectors */}
      <div className="bg-gradient-to-r from-[#77585e] via-[#8c676e] to-[#ca5151] text-white rounded-2xl p-4 sm:p-5 shadow-md flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-xs uppercase tracking-wider text-white/80 font-semibold">
            REDROOFHOUSE STUDIO • ACCOUNTING OVERVIEW
          </p>
          <h2 className="text-lg sm:text-2xl font-bold mt-0.5">
            {periodMode === "yearly"
              ? `OVERVIEW รายปี — ปี ${selectedYear} (พ.ศ. ${selectedYear + 543})`
              : `OVERVIEW รายเดือน — ${selectedThaiMonth} ${selectedYear} (พ.ศ. ${selectedYear + 543})`}
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Monthly / Yearly Toggle */}
          <div className="flex items-center bg-black/20 rounded-xl p-1 gap-1 border border-white/20">
            <button
              type="button"
              onClick={() => setPeriodMode("monthly")}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition ${
                periodMode === "monthly"
                  ? "bg-white text-[#77585e] shadow-sm"
                  : "text-white/85 hover:bg-white/15"
              }`}
            >
              รายเดือน
            </button>
            <button
              type="button"
              onClick={() => setPeriodMode("yearly")}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition ${
                periodMode === "yearly"
                  ? "bg-white text-[#ca5151] shadow-sm"
                  : "text-white/85 hover:bg-white/15"
              }`}
            >
              รายปี
            </button>
          </div>

          <select
            value={selectedYear}
            onChange={(e) => {
              const newY = Number(e.target.value);
              onSelectMonth(
                `${newY}-${String(selectedMonthNum).padStart(2, "0")}`
              );
            }}
            className="bg-white/95 text-[#77585e] text-xs sm:text-sm font-bold rounded-xl px-3 py-2 border border-white/40 focus:outline-none"
          >
            {availableYears.map((y) => (
              <option key={y} value={y}>
                ปี {y} (พ.ศ. {y + 543})
              </option>
            ))}
          </select>

          {periodMode === "monthly" && (
            <select
              value={selectedMonthNum}
              onChange={(e) => {
                const newM = Number(e.target.value);
                onSelectMonth(
                  `${selectedYear}-${String(newM).padStart(2, "0")}`
                );
              }}
              className="bg-white/95 text-[#77585e] text-xs sm:text-sm font-bold rounded-xl px-3 py-2 border border-white/40 focus:outline-none"
            >
              {THAI_MONTHS.map((label, idx) => (
                <option key={label} value={idx + 1}>
                  {label}
                </option>
              ))}
            </select>
          )}
        </div>
      </div>

      {/* KPI Row (4 balanced cards: 2x2 on tablet/sm, 4 cols on xl desktop) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5">
        {/* Card 1: Yearly (when monthly mode) or All Time (when yearly mode) + Accumulated Net */}
        <div className="bg-white/95 border border-[#cc8867]/30 rounded-2xl p-4 shadow-sm flex flex-col justify-between">
          <p className="text-sm sm:text-base font-bold text-[#789ea5]">
            {periodMode === "yearly"
              ? "สรุปรวมทั้งหมด (All Time)"
              : `สรุปรายปี (${selectedYear})`}
          </p>
          <div className="mt-2 space-y-1">
            <div className="flex items-baseline justify-between">
              <span className="text-xs sm:text-sm text-[#77585e]/80">
                {periodMode === "yearly"
                  ? "รวมจำนวนชิ้นทั้งหมด"
                  : "รวมจำนวนชิ้น/ปี"}
              </span>
              <span className="text-xl sm:text-2xl font-bold text-[#77585e]">
                {periodMode === "yearly"
                  ? metrics.allTimeCount
                  : metrics.yearlyCount}{" "}
                ชิ้น
              </span>
            </div>
            <div className="flex items-baseline justify-between">
              <span className="text-xs sm:text-sm text-[#77585e]/80">
                {periodMode === "yearly" ? "รวมรายได้ทั้งหมด" : "รวมรายได้/ปี"}
              </span>
              <span className="text-xl sm:text-2xl font-bold text-[#ca5151]">
                ฿
                {formatTHB(
                  periodMode === "yearly"
                    ? metrics.allTimeRevenue
                    : metrics.yearlyRevenue
                )}
              </span>
            </div>
            <div className="pt-2 mt-2 border-t border-[#cc8867]/20">
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-xs sm:text-sm font-semibold text-[#77585e]">
                  {periodMode === "yearly"
                    ? "รายได้สุทธิหักค่าใช้จ่าย"
                    : "กำไร/ปี (หักค่าใช้จ่าย)"}
                </span>
                <span
                  className={`text-lg sm:text-xl font-bold ${
                    (periodMode === "yearly"
                      ? metrics.accumulatedShopFund
                      : metrics.yearlyShopNet) >= 0
                      ? "text-[#5d8f7e]"
                      : "text-[#ca5151]"
                  }`}
                >
                  {(periodMode === "yearly"
                    ? metrics.accumulatedShopFund
                    : metrics.yearlyShopNet) < 0
                    ? "-"
                    : ""}
                  ฿
                  {formatTHB(
                    Math.abs(
                      periodMode === "yearly"
                        ? metrics.accumulatedShopFund
                        : metrics.yearlyShopNet
                    )
                  )}
                </span>
              </div>
              <p className="text-[11px] sm:text-xs text-[#77585e]/75 mt-0.5">
                {periodMode === "yearly"
                  ? `เงินร้านสะสม หักรายจ่าย ฿${formatTHB(metrics.totalAllExpenses)} แล้ว`
                  : `เงินร้านสะสมทั้งหมด: ${metrics.accumulatedShopFund < 0 ? "-" : ""}฿${formatTHB(Math.abs(metrics.accumulatedShopFund))}`}
              </p>
            </div>
          </div>
        </div>

        {/* Card 2: Selected Period Summary + Net Profit */}
        <div className="bg-white/95 border border-[#cc8867]/30 rounded-2xl p-4 shadow-sm flex flex-col justify-between">
          <p className="text-sm sm:text-base font-bold text-[#cc8867]">
            {periodMode === "yearly"
              ? `สรุปรายปี (${selectedYear})`
              : `สรุปรายเดือน (${selectedThaiMonth})`}
          </p>
          <div className="mt-2 space-y-1">
            <div className="flex items-baseline justify-between">
              <span className="text-xs sm:text-sm text-[#77585e]/80">
                {periodMode === "yearly"
                  ? "รวมจำนวนชิ้น/ปี"
                  : "รวมจำนวนชิ้น/เดือน"}
              </span>
              <span className="text-xl sm:text-2xl font-bold text-[#77585e]">
                {metrics.scopedCount} ชิ้น
              </span>
            </div>
            <div className="flex items-baseline justify-between">
              <span className="text-xs sm:text-sm text-[#77585e]/80">
                {periodMode === "yearly" ? "รวมยอดขาย/ปี" : "รวมยอดขาย/เดือน"}
              </span>
              <span className="text-xl sm:text-2xl font-bold text-[#ca5151]">
                ฿{formatTHB(metrics.scopedRevenue)}
              </span>
            </div>
            <div className="pt-2 mt-2 border-t border-[#cc8867]/20">
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-xs sm:text-sm font-semibold text-[#77585e]">
                  {periodMode === "yearly"
                    ? "กำไร/ปี (หักค่าใช้จ่าย)"
                    : "คงเหลือร้านเดือนนี้"}
                </span>
                <span
                  className={`text-lg sm:text-xl font-bold ${
                    metrics.scopedShopNet >= 0
                      ? "text-[#5d8f7e]"
                      : "text-[#ca5151]"
                  }`}
                >
                  {metrics.scopedShopNet < 0 ? "-" : ""}฿
                  {formatTHB(Math.abs(metrics.scopedShopNet))}
                </span>
              </div>
              <p className="text-[11px] sm:text-xs text-[#77585e]/75 mt-0.5">
                รายได้ร้านหักรายจ่าย ฿{formatTHB(metrics.scopedExpensesTotal)}{" "}
                แล้ว
              </p>
            </div>
          </div>
        </div>

        {/* Card 3: Shop Cost / Fund */}
        <div className="bg-[#fdf7f2] border border-[#cc8867]/40 rounded-2xl p-4 shadow-sm flex flex-col justify-between">
          <div className="flex items-center justify-between gap-1">
            <p className="text-base sm:text-lg font-bold text-[#77585e]">ต้นทุนงาน (เข้าร้าน)</p>
            <span className="text-xs font-bold px-2.5 py-0.5 rounded-full bg-[#cc8867]/20 text-[#77585e]">
              {shopRateBadge}
            </span>
          </div>
          <p className="text-2xl sm:text-3xl font-bold text-[#77585e] mt-2">
            ฿{formatTHB(metrics.scopedShopCost)}
          </p>
          {metrics.hasPreMarch && metrics.hasPostMarch ? (
            <p className="text-xs text-[#77585e]/80 mt-1 leading-relaxed">
              ก่อน 1 มี.ค. (40%): ฿{formatTHB(metrics.scopedShopCostPreMar)} • ตั้งแต่ 1 มี.ค. (60%): ฿{formatTHB(metrics.scopedShopCostPostMar)}
            </p>
          ) : (
            <p className="text-xs text-[#77585e]/75 mt-1">
              ก่อน 1 มี.ค. 2026 คิด 40% • ตั้งแต่ 1 มี.ค. คิด 60%
            </p>
          )}
        </div>

        {/* Card 4: Owner Salary */}
        <div className="bg-[#f3f9fa] border border-[#789ea5]/45 rounded-2xl p-4 shadow-sm flex flex-col justify-between">
          <div className="flex items-center justify-between gap-1">
            <p className="text-sm sm:text-base font-bold text-[#4a6b72]">เงินเดือนเจ้าของร้าน</p>
            <span className="text-xs font-bold px-2.5 py-0.5 rounded-full bg-[#789ea5]/20 text-[#4a6b72]">
              {ownerRateBadge}
            </span>
          </div>
          <p className="text-2xl sm:text-3xl font-bold text-[#4a6b72] mt-2">
            ฿{formatTHB(metrics.scopedOwnerSalary)}
          </p>
          {metrics.hasPreMarch && metrics.hasPostMarch ? (
            <p className="text-xs text-[#4a6b72]/85 mt-1 leading-relaxed">
              ก่อน 1 มี.ค. (60%): ฿{formatTHB(metrics.scopedOwnerSalaryPreMar)} • ตั้งแต่ 1 มี.ค. (40%): ฿{formatTHB(metrics.scopedOwnerSalaryPostMar)}
            </p>
          ) : (
            <p className="text-xs text-[#4a6b72]/80 mt-1">
              ส่วนแบ่งจากยอดขาย{periodLabel}
            </p>
          )}
        </div>
      </div>

      {/* Row 1.5: 12-Month Sales vs Expenses Bar Chart */}
      <div className="bg-white/95 border border-[#cc8867]/30 rounded-2xl p-4 sm:p-5 shadow-sm min-w-0 max-w-full">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
          <div className="flex items-center gap-2">
            <span className="w-2 h-5 rounded-full bg-[#ca5151]" />
            <h3 className="text-base sm:text-lg font-bold text-[#77585e]">
              📈 แนวโน้มยอดขาย vs รายจ่ายรายเดือน — ปี {selectedYear} (พ.ศ.{" "}
              {selectedYear + 543})
            </h3>
          </div>
          <div className="flex items-center gap-4 text-xs font-semibold text-[#77585e]">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-3 h-3 rounded-sm bg-[#5d8f7e]" />
              ยอดขาย
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-3 h-3 rounded-sm bg-[#ca5151]" />
              รายจ่าย
            </span>
            <span className="text-[11px] text-[#77585e]/65 hidden sm:inline">
              (คลิกแท่งเดือนเพื่อสลับดูเดือนนั้น)
            </span>
          </div>
        </div>

        <div className="overflow-x-auto pb-1">
          <div className="grid grid-cols-12 gap-1.5 sm:gap-2 min-w-[640px] items-end h-52 pt-6 px-1">
            {metrics.monthlyTrend.map((d) => {
              const revH = Math.round((d.revenue / metrics.maxTrendValue) * 100);
              const expH = Math.round(
                (d.expenses / metrics.maxTrendValue) * 100
              );
              const isSelected =
                periodMode === "monthly" && d.monthStr === selectedMonth;
              return (
                <button
                  key={d.monthStr}
                  type="button"
                  onClick={() => {
                    setPeriodMode("monthly");
                    onSelectMonth(d.monthStr);
                  }}
                  title={`${d.label} ${selectedYear}: ยอดขาย ฿${formatTHB(d.revenue)} (${d.count} ชิ้น) • รายจ่าย ฿${formatTHB(d.expenses)}`}
                  className={`group flex flex-col items-center h-full justify-end rounded-xl px-1 py-1.5 transition ${
                    isSelected
                      ? "bg-[#ffd590]/35 ring-2 ring-[#5d8f7e]/60"
                      : "hover:bg-[#fdf7f2]"
                  }`}
                >
                  <span className="text-[10px] font-bold text-[#77585e]/80 mb-1 whitespace-nowrap">
                    {d.count > 0 ? `${d.count} ชิ้น` : ""}
                  </span>
                  <div className="w-full flex-1 flex items-end justify-center gap-1 px-0.5">
                    <div
                      className="w-1/2 max-w-[18px] rounded-t-md bg-[#5d8f7e] group-hover:bg-[#497868] transition-all"
                      style={{
                        height: d.revenue > 0 ? `${Math.max(4, revH)}%` : "2px",
                        opacity: d.revenue > 0 ? 1 : 0.15,
                      }}
                    />
                    <div
                      className="w-1/2 max-w-[18px] rounded-t-md bg-[#ca5151] group-hover:bg-[#b54242] transition-all"
                      style={{
                        height:
                          d.expenses > 0 ? `${Math.max(4, expH)}%` : "2px",
                        opacity: d.expenses > 0 ? 1 : 0.15,
                      }}
                    />
                  </div>
                  <span
                    className={`text-[11px] mt-1.5 font-bold ${
                      isSelected ? "text-[#ca5151]" : "text-[#77585e]"
                    }`}
                  >
                    {d.label}
                  </span>
                  <span className="text-[9px] text-[#77585e]/70 truncate max-w-full">
                    {d.revenue > 0
                      ? `฿${d.revenue >= 1000 ? `${(d.revenue / 1000).toFixed(1)}k` : formatTHB(d.revenue)}`
                      : "-"}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Row 2: Best Seller + Overdue Jobs */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
        <div className="xl:col-span-8 bg-white/95 border border-[#cc8867]/30 rounded-2xl p-4 sm:p-5 shadow-sm min-w-0 max-w-full">
          <div className="flex items-center gap-2 mb-3">
            <span className="w-2 h-5 rounded-full bg-[#cc8867]" />
            <h3 className="text-base sm:text-lg font-bold text-[#77585e]">
              🏆 BEST SELLER
            </h3>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs sm:text-sm border-collapse">
              <thead>
                <tr className="bg-[#fdf7f2] text-[#77585e] border-b border-[#f9e1d3]">
                  <th className="text-left py-2 px-3 font-bold">หมวดหมู่</th>
                  <th className="text-center py-2 px-3 font-bold">ALL TIME</th>
                  <th className="text-center py-2 px-3 font-bold">
                    YEARLY ({selectedYear})
                  </th>
                  {periodMode === "monthly" && (
                    <th className="text-center py-2 px-3 font-bold">
                      MONTHLY ({selectedThaiMonth})
                    </th>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#f9e1d3]/70">
                <tr>
                  <td className="py-2.5 px-3 font-bold text-[#77585e]">
                    ประเภทกรอบ
                  </td>
                  <td className="py-2.5 px-3 text-center">
                    <span className="font-bold text-[#ca5151]">
                      {metrics.bestFrameAll.value}
                    </span>
                    {metrics.bestFrameAll.count > 0 && (
                      <span className="block text-xs text-[#77585e]/75">
                        ({metrics.bestFrameAll.count} ชิ้น)
                      </span>
                    )}
                  </td>
                  <td className="py-2.5 px-3 text-center">
                    <span className="font-bold text-[#77585e]">
                      {metrics.bestFrameYear.value}
                    </span>
                    {metrics.bestFrameYear.count > 0 && (
                      <span className="block text-xs text-[#77585e]/75">
                        ({metrics.bestFrameYear.count} ชิ้น)
                      </span>
                    )}
                  </td>
                  {periodMode === "monthly" && (
                    <td className="py-2.5 px-3 text-center">
                      <span className="font-bold text-[#789ea5]">
                        {metrics.bestFrameMonth.value}
                      </span>
                      {metrics.bestFrameMonth.count > 0 && (
                        <span className="block text-xs text-[#77585e]/75">
                          ({metrics.bestFrameMonth.count} ชิ้น)
                        </span>
                      )}
                    </td>
                  )}
                </tr>
                <tr>
                  <td className="py-2.5 px-3 font-bold text-[#77585e]">
                    ประเภทภาพ
                  </td>
                  <td className="py-2.5 px-3 text-center">
                    <span className="font-bold text-[#ca5151]">
                      {metrics.bestImageAll.value}
                    </span>
                    {metrics.bestImageAll.count > 0 && (
                      <span className="block text-xs text-[#77585e]/75">
                        ({metrics.bestImageAll.count} ชิ้น)
                      </span>
                    )}
                  </td>
                  <td className="py-2.5 px-3 text-center">
                    <span className="font-bold text-[#77585e]">
                      {metrics.bestImageYear.value}
                    </span>
                    {metrics.bestImageYear.count > 0 && (
                      <span className="block text-xs text-[#77585e]/75">
                        ({metrics.bestImageYear.count} ชิ้น)
                      </span>
                    )}
                  </td>
                  {periodMode === "monthly" && (
                    <td className="py-2.5 px-3 text-center">
                      <span className="font-bold text-[#789ea5]">
                        {metrics.bestImageMonth.value}
                      </span>
                      {metrics.bestImageMonth.count > 0 && (
                        <span className="block text-xs text-[#77585e]/75">
                          ({metrics.bestImageMonth.count} ชิ้น)
                        </span>
                      )}
                    </td>
                  )}
                </tr>
                <tr>
                  <td className="py-2.5 px-3 font-bold text-[#77585e]">
                    ขนาดงาน
                  </td>
                  <td className="py-2.5 px-3 text-center">
                    <span className="font-bold text-[#ca5151]">
                      {metrics.bestSizeAll.value}
                    </span>
                    {metrics.bestSizeAll.count > 0 && (
                      <span className="block text-xs text-[#77585e]/75">
                        ({metrics.bestSizeAll.count} ชิ้น)
                      </span>
                    )}
                  </td>
                  <td className="py-2.5 px-3 text-center">
                    <span className="font-bold text-[#77585e]">
                      {metrics.bestSizeYear.value}
                    </span>
                    {metrics.bestSizeYear.count > 0 && (
                      <span className="block text-xs text-[#77585e]/75">
                        ({metrics.bestSizeYear.count} ชิ้น)
                      </span>
                    )}
                  </td>
                  {periodMode === "monthly" && (
                    <td className="py-2.5 px-3 text-center">
                      <span className="font-bold text-[#789ea5]">
                        {metrics.bestSizeMonth.value}
                      </span>
                      {metrics.bestSizeMonth.count > 0 && (
                        <span className="block text-xs text-[#77585e]/75">
                          ({metrics.bestSizeMonth.count} ชิ้น)
                        </span>
                      )}
                    </td>
                  )}
                </tr>
              </tbody>
            </table>
          </div>

          {/* Best Seller Visual Charts moved to full-width Row 2.5 below */}
        </div>

        {/* Right Column: Overdue Jobs + Unpaid / Partially Paid Jobs */}
        <div className="xl:col-span-4 flex flex-col gap-4 min-w-0 max-w-full">
          {/* Overdue Jobs */}
          <div className="bg-white/95 border border-[#ca5151]/35 rounded-2xl p-4 sm:p-5 shadow-sm">
            <div className="flex items-center justify-between gap-2 mb-3">
              <div className="flex items-center gap-2">
                <span className="w-2 h-5 rounded-full bg-[#ca5151]" />
                <h3 className="text-base sm:text-lg font-bold text-[#77585e]">
                  🚨 งานเกินกำหนด (ยังไม่ส่ง)
                </h3>
              </div>
              <span className="text-xs font-bold px-2.5 py-0.5 rounded-full bg-[#ca5151]/15 text-[#ca5151] shrink-0">
                {metrics.overdueTasks.length} งาน
              </span>
            </div>
            {metrics.overdueTasks.length === 0 ? (
              <p className="text-xs sm:text-sm text-[#77585e]/65 py-4 text-center">
                ไม่มีงานเกินกำหนดส่งในขณะนี้ 🎉
              </p>
            ) : (
              <div className="overflow-y-auto max-h-48">
                <table className="w-full text-xs sm:text-sm border-collapse">
                  <thead>
                    <tr className="bg-[#fff5f5] text-[#ca5151] border-b border-[#ca5151]/20">
                      <th className="text-left py-1.5 px-2 font-bold">ชื่อลูกค้า</th>
                      <th className="text-left py-1.5 px-2 font-bold">
                        ประเภทกรอบ/งาน
                      </th>
                      <th className="text-right py-1.5 px-2 font-bold">
                        เกินมาแล้ว
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#f9e1d3]/60">
                    {metrics.overdueTasks.map(({ task, daysLate }) => (
                      <tr
                        key={task.id}
                        onClick={() => onEditTask(task)}
                        className="hover:bg-[#fdf7f2] cursor-pointer transition"
                      >
                        <td className="py-2 px-2 font-bold text-[#77585e]">
                          {task.customer_name || "-"}
                        </td>
                        <td className="py-2 px-2 text-[#77585e]/85 truncate max-w-[160px]">
                          {task.frame_type || task.title}
                        </td>
                        <td className="py-2 px-2 text-right font-bold text-[#ca5151]">
                          {daysLate !== null ? `${daysLate} วัน` : "เลยกำหนด"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Unpaid / Partially Paid Jobs */}
          <div className="bg-white/95 border border-[#cc8867]/45 rounded-2xl p-4 sm:p-5 shadow-sm">
            <div className="flex items-center justify-between gap-2 mb-3">
              <div className="flex items-center gap-2">
                <span className="w-2 h-5 rounded-full bg-[#cc8867]" />
                <h3 className="text-base sm:text-lg font-bold text-[#77585e]">
                  💳 งานค้างชำระ / เก็บเงินไม่ครบ
                </h3>
              </div>
              <span className="text-xs font-bold px-2.5 py-0.5 rounded-full bg-[#ffd590]/45 text-[#77585e] shrink-0">
                {metrics.unpaidTasks.length} งาน
                {metrics.totalUnpaidAmount > 0
                  ? ` • ฿${formatTHB(metrics.totalUnpaidAmount)}`
                  : ""}
              </span>
            </div>
            {metrics.unpaidTasks.length === 0 ? (
              <p className="text-xs sm:text-sm text-[#77585e]/65 py-4 text-center">
                เก็บเงินครบทุกงานแล้ว 🎉
              </p>
            ) : (
              <div className="overflow-y-auto max-h-56">
                <table className="w-full text-xs sm:text-sm border-collapse">
                  <thead>
                    <tr className="bg-[#fdf7f2] text-[#77585e] border-b border-[#cc8867]/25">
                      <th className="text-left py-1.5 px-2 font-bold">ชื่อลูกค้า</th>
                      <th className="text-left py-1.5 px-2 font-bold">งาน</th>
                      <th className="text-right py-1.5 px-2 font-bold">ยอดค้าง</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#f9e1d3]/60">
                    {metrics.unpaidTasks.map(
                      ({
                        task,
                        remainingWork,
                        remainingShipping,
                        totalRemaining,
                        statusLabel,
                      }) => (
                        <tr
                          key={task.id}
                          onClick={() => onEditTask(task)}
                          className="hover:bg-[#fdf7f2] cursor-pointer transition"
                        >
                          <td className="py-2 px-2 align-top">
                            <div className="font-bold text-[#77585e]">
                              {task.customer_name || "-"}
                            </div>
                            <span className="inline-block mt-0.5 text-[11px] font-semibold px-1.5 py-0.5 rounded bg-[#ffd590]/40 text-[#77585e]">
                              {statusLabel}
                            </span>
                          </td>
                          <td className="py-2 px-2 align-top text-[#77585e]/85">
                            <div className="truncate max-w-[140px]">
                              {task.frame_type || task.title}
                            </div>
                            {task.status === "delivered" && (
                              <span className="inline-block mt-0.5 text-[11px] font-semibold px-1.5 py-0.5 rounded bg-[#ca5151]/15 text-[#ca5151]">
                                ส่งแล้ว
                              </span>
                            )}
                          </td>
                          <td className="py-2 px-2 align-top text-right">
                            <div className="font-bold text-[#ca5151]">
                              ฿{formatTHB(totalRemaining)}
                            </div>
                            {remainingWork > 0 && remainingShipping > 0 && (
                              <div className="text-[11px] text-[#77585e]/75">
                                งาน ฿{formatTHB(remainingWork)} + ส่ง ฿
                                {formatTHB(remainingShipping)}
                              </div>
                            )}
                          </td>
                        </tr>
                      )
                    )}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Row 2.5: Full-Width Best Seller Visual Donut Charts (Large & Balanced) */}
      <div className="bg-white/95 border border-[#cc8867]/30 rounded-2xl p-4 sm:p-5 shadow-sm space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="w-2 h-5 rounded-full bg-[#cc8867]" />
            <h3 className="text-base sm:text-lg font-bold text-[#77585e]">
              📊 กราฟสัดส่วนสินค้าขายดี
            </h3>
          </div>
          <div className="flex items-center bg-[#fdf7f2] border border-[#f9e1d3] rounded-xl p-1 gap-1">
            <button
              type="button"
              onClick={() => setBestSellerChartScope("scoped")}
              className={`px-3 py-1.5 rounded-lg text-xs sm:text-sm font-bold transition ${
                bestSellerChartScope === "scoped"
                  ? "bg-[#ca5151] text-white shadow-sm"
                  : "text-[#77585e] hover:bg-white"
              }`}
            >
              {periodLabel}
            </button>
            <button
              type="button"
              onClick={() => setBestSellerChartScope("all")}
              className={`px-3 py-1.5 rounded-lg text-xs sm:text-sm font-bold transition ${
                bestSellerChartScope === "all"
                  ? "bg-[#789ea5] text-white shadow-sm"
                  : "text-[#77585e] hover:bg-white"
              }`}
            >
              ALL TIME
            </button>
          </div>
        </div>

        {(() => {
          const framesData =
            bestSellerChartScope === "all"
              ? metrics.rankedFramesAllTime
              : metrics.rankedFramesScoped;
          const imagesData =
            bestSellerChartScope === "all"
              ? metrics.rankedImagesAllTime
              : metrics.rankedImagesScoped;
          const sizesData =
            bestSellerChartScope === "all"
              ? metrics.rankedSizesAllTime
              : metrics.rankedSizesScoped;
          const frameDonut = buildDonutSegments(framesData, 70);
          const frameTotal = framesData.reduce((s, i) => s + i.count, 0);
          const imageDonut = buildDonutSegments(imagesData, 70);
          const imageTotal = imagesData.reduce((s, i) => s + i.count, 0);
          const sizeDonut = buildDonutSegments(sizesData, 70);
          const sizeTotal = sizesData.reduce((s, i) => s + i.count, 0);

          return (
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
              {/* 1. Frame Type Large Donut Chart */}
              <div className="bg-[#fdf7f2] rounded-2xl p-4 sm:p-5 border border-[#f9e1d3] flex flex-col">
                <p className="text-sm sm:text-base font-bold text-[#ca5151] mb-3">
                  🖼️ ประเภทกรอบขายดี
                </p>
                {frameDonut.length === 0 ? (
                  <p className="text-sm text-[#77585e]/60 py-10 text-center">
                    ไม่มีข้อมูล
                  </p>
                ) : (
                  <div className="flex flex-col items-center gap-4 flex-1">
                    <div className="relative w-56 h-56 sm:w-60 sm:h-60 shrink-0">
                      <svg
                        viewBox="0 0 200 200"
                        className="w-full h-full -rotate-90"
                      >
                        {frameDonut.map((seg) => (
                          <circle
                            key={seg.value}
                            cx="100"
                            cy="100"
                            r="70"
                            fill="transparent"
                            stroke={seg.color}
                            strokeWidth="30"
                            strokeDasharray={seg.strokeDasharray}
                            strokeDashoffset={seg.strokeDashoffset}
                          />
                        ))}
                      </svg>
                      <div className="absolute inset-0 flex flex-col items-center justify-center text-center pointer-events-none">
                        <span className="text-2xl sm:text-3xl font-bold text-[#77585e]">
                          {frameTotal}
                        </span>
                        <span className="text-xs text-[#77585e]/75 font-semibold">
                          ชิ้น
                        </span>
                      </div>
                    </div>
                    <div className="w-full space-y-2 max-h-56 overflow-y-auto pr-1">
                      {frameDonut.map((seg, idx) => (
                        <div
                          key={seg.value}
                          className="flex items-center justify-between text-xs sm:text-sm gap-2"
                        >
                          <span className="inline-flex items-center gap-2 text-[#77585e] font-semibold truncate">
                            <span
                              className="w-3 h-3 rounded-full shrink-0"
                              style={{ backgroundColor: seg.color }}
                            />
                            {idx + 1}. {seg.value}
                          </span>
                          <span className="font-bold text-[#77585e] whitespace-nowrap">
                            {seg.count} ({seg.percent}%)
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {/* 2. Image Type Large Donut Chart */}
              <div className="bg-[#fff9f5] rounded-2xl p-4 sm:p-5 border border-[#f9e1d3] flex flex-col">
                <p className="text-sm sm:text-base font-bold text-[#cc8867] mb-3">
                  👥 สัดส่วนประเภทภาพ
                </p>
                {imageDonut.length === 0 ? (
                  <p className="text-sm text-[#77585e]/60 py-10 text-center">
                    ไม่มีข้อมูล
                  </p>
                ) : (
                  <div className="flex flex-col items-center gap-4 flex-1">
                    <div className="relative w-56 h-56 sm:w-60 sm:h-60 shrink-0">
                      <svg
                        viewBox="0 0 200 200"
                        className="w-full h-full -rotate-90"
                      >
                        {imageDonut.map((seg) => (
                          <circle
                            key={seg.value}
                            cx="100"
                            cy="100"
                            r="70"
                            fill="transparent"
                            stroke={seg.color}
                            strokeWidth="30"
                            strokeDasharray={seg.strokeDasharray}
                            strokeDashoffset={seg.strokeDashoffset}
                          />
                        ))}
                      </svg>
                      <div className="absolute inset-0 flex flex-col items-center justify-center text-center pointer-events-none">
                        <span className="text-2xl sm:text-3xl font-bold text-[#77585e]">
                          {imageTotal}
                        </span>
                        <span className="text-xs text-[#77585e]/75 font-semibold">
                          ชิ้น
                        </span>
                      </div>
                    </div>
                    <div className="w-full space-y-2 max-h-56 overflow-y-auto pr-1">
                      {imageDonut.map((seg, idx) => (
                        <div
                          key={seg.value}
                          className="flex items-center justify-between text-xs sm:text-sm gap-2"
                        >
                          <span className="inline-flex items-center gap-2 text-[#77585e] font-semibold truncate">
                            <span
                              className="w-3 h-3 rounded-full shrink-0"
                              style={{ backgroundColor: seg.color }}
                            />
                            {idx + 1}. {seg.value}
                          </span>
                          <span className="font-bold text-[#77585e] whitespace-nowrap">
                            {seg.count} ({seg.percent}%)
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {/* 3. Work Size Large Donut Chart + Revenue */}
              <div className="bg-[#f3f9fa] rounded-2xl p-4 sm:p-5 border border-[#789ea5]/30 flex flex-col">
                <p className="text-sm sm:text-base font-bold text-[#4a6b72] mb-3">
                  📏 อันดับขนาดงานขายดี
                </p>
                {sizeDonut.length === 0 ? (
                  <p className="text-sm text-[#77585e]/60 py-10 text-center">
                    ไม่มีข้อมูล
                  </p>
                ) : (
                  <div className="flex flex-col items-center gap-4 flex-1">
                    <div className="relative w-56 h-56 sm:w-60 sm:h-60 shrink-0">
                      <svg
                        viewBox="0 0 200 200"
                        className="w-full h-full -rotate-90"
                      >
                        {sizeDonut.map((seg) => (
                          <circle
                            key={seg.value}
                            cx="100"
                            cy="100"
                            r="70"
                            fill="transparent"
                            stroke={seg.color}
                            strokeWidth="30"
                            strokeDasharray={seg.strokeDasharray}
                            strokeDashoffset={seg.strokeDashoffset}
                          />
                        ))}
                      </svg>
                      <div className="absolute inset-0 flex flex-col items-center justify-center text-center pointer-events-none">
                        <span className="text-2xl sm:text-3xl font-bold text-[#4a6b72]">
                          {sizeTotal}
                        </span>
                        <span className="text-xs text-[#4a6b72]/75 font-semibold">
                          ชิ้น
                        </span>
                      </div>
                    </div>
                    <div className="w-full space-y-2 max-h-56 overflow-y-auto pr-1">
                      {sizesData.map((item, idx) => (
                        <div key={item.value} className="space-y-0.5">
                          <div className="flex items-center justify-between text-xs sm:text-sm gap-2">
                            <span className="inline-flex items-center gap-2 font-semibold text-[#77585e] truncate">
                              <span
                                className="w-3 h-3 rounded-full shrink-0"
                                style={{
                                  backgroundColor:
                                    DONUT_COLORS[idx % DONUT_COLORS.length],
                                }}
                              />
                              {idx + 1}. {item.value}
                            </span>
                            <span className="font-bold text-[#4a6b72] whitespace-nowrap">
                              {item.count} ({item.percent}%)
                            </span>
                          </div>
                          <p className="text-xs text-[#77585e]/70 text-right">
                            ยอดขาย ฿{formatTHB(item.revenue)}
                          </p>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>
          );
        })()}
      </div>

      {/* Row 3: Large Donut Chart + Ranked Expense Categories */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
        {/* Large Pie/Donut Chart Card */}
        <div className="xl:col-span-7 bg-white/95 border border-[#cc8867]/30 rounded-2xl p-5 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
            <div className="flex items-center gap-2">
              <span className="w-2 h-5 rounded-full bg-[#ca5151]" />
              <h3 className="text-base sm:text-lg font-bold text-[#77585e]">
                🍩 สัดส่วนรายจ่าย ({periodLabel})
              </h3>
            </div>
            <span className="text-sm font-bold text-[#ca5151]">
              รวม ฿{formatTHB(metrics.scopedExpensesTotal)}
            </span>
          </div>

          {donutSegments.length === 0 ? (
            <p className="text-xs text-[#77585e]/65 py-12 text-center">
              ไม่มีข้อมูลรายจ่ายสำหรับแสดงกราฟในช่วงเวลานี้
            </p>
          ) : (
            <div className="flex flex-col md:flex-row items-center gap-6">
              <div className="relative w-64 h-64 sm:w-72 sm:h-72 shrink-0">
                <svg viewBox="0 0 240 240" className="w-full h-full -rotate-90">
                  {donutSegments.map((seg) => (
                    <circle
                      key={seg.category}
                      cx="120"
                      cy="120"
                      r="86"
                      fill="transparent"
                      stroke={seg.color}
                      strokeWidth="38"
                      strokeDasharray={seg.strokeDasharray}
                      strokeDashoffset={seg.strokeDashoffset}
                    />
                  ))}
                </svg>
                <div className="absolute inset-0 flex flex-col items-center justify-center text-center pointer-events-none px-6">
                  <span className="text-xs text-[#77585e]/70 font-semibold">
                    รวมรายจ่าย
                  </span>
                  <span className="text-xl sm:text-2xl font-bold text-[#ca5151] mt-0.5">
                    ฿{formatTHB(metrics.scopedExpensesTotal)}
                  </span>
                  <span className="text-[11px] text-[#77585e]/65 mt-0.5">
                    {metrics.scopedExpenses.length} รายการ
                  </span>
                </div>
              </div>

              <div className="flex-1 w-full space-y-2.5 max-h-72 overflow-y-auto pr-1">
                {donutSegments.map((seg) => (
                  <div key={seg.category} className="space-y-1">
                    <div className="flex items-center justify-between text-xs sm:text-sm gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className="w-3 h-3 rounded-full shrink-0"
                          style={{ backgroundColor: seg.color }}
                        />
                        <span className="text-[#77585e] font-semibold truncate">
                          {seg.category}
                        </span>
                      </div>
                      <span className="font-bold text-[#77585e] whitespace-nowrap">
                        ฿{formatTHB(seg.total)}{" "}
                        <span className="text-xs text-[#77585e]/70 font-semibold">
                          ({seg.percent}%)
                        </span>
                      </span>
                    </div>
                    <div className="w-full h-1.5 rounded-full bg-[#f9e1d3]/60 overflow-hidden">
                      <div
                        className="h-full rounded-full"
                        style={{
                          width: `${Math.min(100, seg.percent)}%`,
                          backgroundColor: seg.color,
                        }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Ranked Expense Categories: ALL TIME & YEARLY */}
        <div className="xl:col-span-5 bg-white/95 border border-[#cc8867]/30 rounded-2xl p-5 shadow-sm flex flex-col justify-between">
          <div className="flex items-center gap-2 mb-3">
            <span className="w-2 h-5 rounded-full bg-[#789ea5]" />
            <h3 className="text-base sm:text-lg font-bold text-[#77585e]">
              📊 รายการจ่ายมากที่สุดไปน้อยที่สุด
            </h3>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 flex-1">
            <div className="bg-[#fdf7f2] rounded-xl p-3.5 border border-[#f9e1d3]">
              <p className="text-xs font-bold text-[#ca5151] mb-2">ALL TIME</p>
              <div className="space-y-1.5">
                {metrics.allTimeExpenseByCat.length === 0 ? (
                  <p className="text-xs text-[#77585e]/60">ไม่มีข้อมูล</p>
                ) : (
                  metrics.allTimeExpenseByCat.map((item, idx) => (
                    <div
                      key={item.category}
                      className="flex items-center justify-between text-sm gap-2"
                    >
                      <span className="text-[#77585e] truncate">
                        {idx + 1}. {item.category}
                      </span>
                      <span className="font-bold text-[#77585e] whitespace-nowrap">
                        ฿{formatTHB(item.total)}
                      </span>
                    </div>
                  ))
                )}
              </div>
            </div>

            <div className="bg-[#f3f9fa] rounded-xl p-3.5 border border-[#789ea5]/30">
              <p className="text-sm sm:text-base font-bold text-[#4a6b72] mb-2">
                YEARLY ({selectedYear})
              </p>
              <div className="space-y-1.5">
                {metrics.yearlyExpenseByCat.length === 0 ? (
                  <p className="text-xs text-[#77585e]/60">ไม่มีข้อมูล</p>
                ) : (
                  metrics.yearlyExpenseByCat.map((item, idx) => (
                    <div
                      key={item.category}
                      className="flex items-center justify-between text-sm gap-2"
                    >
                      <span className="text-[#77585e] truncate">
                        {idx + 1}. {item.category}
                      </span>
                      <span className="font-bold text-[#4a6b72] whitespace-nowrap">
                        ฿{formatTHB(item.total)}
                      </span>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Row 4: Scoped Orders Table */}
      <div className="bg-white/95 border border-[#cc8867]/30 rounded-2xl p-4 shadow-sm min-w-0 max-w-full">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <div className="flex items-center gap-2">
            <span className="w-2 h-5 rounded-full bg-[#789ea5]" />
            <h3 className="text-base sm:text-lg font-bold text-[#77585e]">
              📦 รายการออเดอร์ ({periodLabel}) — {metrics.scopedTasks.length}{" "}
              รายการ
            </h3>
          </div>
          <span className="text-xs font-bold text-[#ca5151]">
            ยอดรวม ฿{formatTHB(metrics.scopedRevenue)}
          </span>
        </div>
        {metrics.scopedTasks.length === 0 ? (
          <p className="text-xs text-[#77585e]/65 py-6 text-center">
            ยังไม่มีออเดอร์ในช่วงเวลานี้
          </p>
        ) : (
          <div className="overflow-x-auto max-h-80 overflow-y-auto">
            <table className="w-full text-xs sm:text-sm border-collapse">
              <thead className="sticky top-0 bg-[#fdf7f2] text-[#77585e] border-b border-[#f9e1d3]">
                <tr>
                  <th className="text-left py-2 px-3 font-bold">
                    วันที่รับออเดอร์
                  </th>
                  <th className="text-left py-2 px-3 font-bold">ชื่อลูกค้า</th>
                  <th className="text-left py-2 px-3 font-bold">ประเภทกรอบ</th>
                  <th className="text-left py-2 px-3 font-bold">ประเภทภาพ</th>
                  <th className="text-right py-2 px-3 font-bold">
                    ราคางาน (บาท)
                  </th>
                  <th className="text-center py-2 px-3 font-bold">สถานะงาน</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#f9e1d3]/60">
                {metrics.scopedTasks.map((task) => (
                  <tr
                    key={task.id}
                    onClick={() => onEditTask(task)}
                    className="hover:bg-[#fdf7f2] cursor-pointer transition"
                  >
                    <td className="py-2 px-3 whitespace-nowrap text-[#77585e]/80">
                      {formatThaiDate(getEffectiveOrderDate(task))}
                    </td>
                    <td className="py-2 px-3 font-bold text-[#77585e]">
                      {task.customer_name || task.title}
                    </td>
                    <td className="py-2 px-3 text-[#77585e]/85">
                      {task.frame_type || "-"}
                    </td>
                    <td className="py-2 px-3 text-[#77585e]/85">
                      {task.image_type || "-"}
                    </td>
                    <td className="py-2 px-3 text-right font-bold text-[#77585e]">
                      ฿{formatTHB(Number(task.agreed_price) || 0)}
                    </td>
                    <td className="py-2 px-3 text-center">
                      <span
                        className={`inline-block text-xs font-bold px-2.5 py-0.5 rounded-full ${
                          task.status === "delivered"
                            ? "bg-[#789ea5]/20 text-[#4a6b72]"
                            : "bg-[#ffd590]/50 text-[#8a5526]"
                        }`}
                      >
                        {STATUS_LABELS[task.status] || task.status}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Row 5: Scoped Expenses Table & Add Expense Form */}
      <div className="bg-white/95 border border-[#cc8867]/30 rounded-2xl p-4 shadow-sm space-y-3 min-w-0 max-w-full">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="w-2 h-5 rounded-full bg-[#ca5151]" />
            <h3 className="text-base sm:text-lg font-bold text-[#77585e]">
              💸 รายจ่าย ({periodLabel}) — รวม ฿
              {formatTHB(metrics.scopedExpensesTotal)}
            </h3>
          </div>
          <button
            type="button"
            onClick={() => {
              setExpDate(
                periodMode === "yearly"
                  ? `${selectedYear}-01-01`
                  : `${selectedMonth}-01`
              );
              setShowAddExpense((v) => !v);
            }}
            className="px-3 py-1.5 rounded-xl text-xs font-bold bg-[#ca5151] hover:bg-[#b54242] text-white shadow-sm transition"
          >
            {showAddExpense ? "ยกเลิก" : "+ เพิ่มรายจ่าย"}
          </button>
        </div>

        {showAddExpense && (
          <form
            onSubmit={handleSubmitExpense}
            className="bg-[#fdf7f2] border border-[#cc8867]/40 rounded-xl p-3 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2"
          >
            <input
              type="date"
              required
              value={expDate}
              onChange={(e) => setExpDate(e.target.value)}
              className="bg-white text-xs text-[#77585e] rounded-lg px-2.5 py-2 border border-[#cc8867]/40 focus:outline-none focus:border-[#ca5151]"
            />
            <input
              type="text"
              required
              placeholder="รายการ (เช่น กรอบรูป IKEA)"
              value={expTitle}
              onChange={(e) => setExpTitle(e.target.value)}
              className="bg-white text-xs text-[#77585e] rounded-lg px-2.5 py-2 border border-[#cc8867]/40 focus:outline-none focus:border-[#ca5151] lg:col-span-2"
            />
            <input
              type="number"
              required
              min="0"
              step="any"
              placeholder="จำนวนเงิน (บาท)"
              value={expAmount}
              onChange={(e) => setExpAmount(e.target.value)}
              className="bg-white text-xs text-[#77585e] rounded-lg px-2.5 py-2 border border-[#cc8867]/40 focus:outline-none focus:border-[#ca5151]"
            />
            <select
              value={expCategory}
              onChange={(e) => setExpCategory(e.target.value)}
              className="bg-white text-xs text-[#77585e] rounded-lg px-2.5 py-2 border border-[#cc8867]/40 focus:outline-none focus:border-[#ca5151]"
            >
              {EXPENSE_CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
            <input
              type="text"
              placeholder="หมายเหตุ (ไม่บังคับ)"
              value={expNote}
              onChange={(e) => setExpNote(e.target.value)}
              className="bg-white text-xs text-[#77585e] rounded-lg px-2.5 py-2 border border-[#cc8867]/40 focus:outline-none focus:border-[#ca5151] sm:col-span-2 lg:col-span-4"
            />
            <button
              type="submit"
              disabled={expSaving}
              className="px-3 py-2 rounded-lg text-xs font-bold bg-[#789ea5] hover:bg-[#61878e] text-white transition disabled:opacity-50"
            >
              {expSaving ? "กำลังบันทึก..." : "บันทึกรายจ่าย"}
            </button>
          </form>
        )}

        {metrics.scopedExpenses.length === 0 ? (
          <p className="text-xs text-[#77585e]/65 py-6 text-center">
            ยังไม่มีรายการรายจ่ายในช่วงเวลานี้
          </p>
        ) : (
          <div className="overflow-x-auto max-h-80 overflow-y-auto">
            <table className="w-full text-xs sm:text-sm border-collapse">
              <thead className="sticky top-0 bg-[#fdf7f2] text-[#77585e] border-b border-[#f9e1d3]">
                <tr>
                  <th className="text-left py-2 px-3 font-bold">วันที่</th>
                  <th className="text-left py-2 px-3 font-bold">รายการ</th>
                  <th className="text-left py-2 px-3 font-bold">หมวดหมู่</th>
                  <th className="text-right py-2 px-3 font-bold">จำนวนเงิน</th>
                  <th className="text-center py-2 px-2 font-bold">ลบ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#f9e1d3]/60">
                {metrics.scopedExpenses.map((exp) => (
                  <tr key={exp.id} className="hover:bg-[#fdf7f2]/70">
                    <td className="py-2 px-3 whitespace-nowrap text-[#77585e]/80">
                      {formatThaiDate(exp.expense_date)}
                    </td>
                    <td className="py-2 px-3 font-semibold text-[#77585e]">
                      {exp.title}
                      {exp.note ? (
                        <span className="block text-[10px] text-[#77585e]/65 font-normal">
                          {exp.note}
                        </span>
                      ) : null}
                    </td>
                    <td className="py-2 px-3">
                      <span className="text-xs font-bold px-2.5 py-0.5 rounded-full bg-[#f9e1d3]/70 text-[#77585e]">
                        {exp.category}
                      </span>
                    </td>
                    <td className="py-2 px-3 text-right font-bold text-[#ca5151]">
                      ฿{formatTHB(Number(exp.amount) || 0)}
                    </td>
                    <td className="py-2 px-2 text-center">
                      {exp.isAutoShipping ? (
                        <span
                          className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#789ea5]/15 text-[#4a6b72] whitespace-nowrap"
                          title="ดึงอัตโนมัติจากค่าส่งฝั่งร้านในการ์ดงาน"
                        >
                          จากขนส่ง
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            if (window.confirm(`ลบรายจ่าย "${exp.title}"?`)) {
                              onDeleteExpense(exp.id);
                            }
                          }}
                          className="text-[11px] text-[#77585e]/50 hover:text-[#ca5151] font-bold px-1.5"
                          title="ลบรายจ่าย"
                        >
                          ✕
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </section>
  );
}
