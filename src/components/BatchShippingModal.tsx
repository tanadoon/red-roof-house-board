"use client";

import React, { useEffect, useMemo, useState } from "react";
import { Plus, Search, Trash2, X } from "lucide-react";
import {
  SHIPPING_CARRIERS,
  ShippingHop,
  ShippingHopDraft,
  ShippingType,
  Task,
  TaskStatus,
} from "@/types/task";

export interface BatchShippingAssignment {
  taskId: string;
  newHops: ShippingHopDraft[];
}

interface BatchShippingModalProps {
  isOpen: boolean;
  onClose: () => void;
  allTasks: Task[];
  allShippingHops: ShippingHop[];
  onSave: (
    assignments: BatchShippingAssignment[],
    markAsDelivered: boolean,
    deliveryDate: string
  ) => Promise<void>;
}

interface BatchLeg {
  id: string;
  shipping_type: ShippingType;
  carrier: string;
  payer: "shop" | "customer" | "split";
  total_cost: string;
  shop_cost: string;
  customer_cost: string;
  shipped_at: string;
  tracking_no: string;
  route_note: string;
  taskIds: string[];
}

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

const STATUS_PRIORITY: Record<TaskStatus, number> = {
  ready_to_ship: 0,
  backdrop: 1,
  framing: 2,
  cutting: 3,
  waiting_draft: 4,
  revise_draft: 5,
  draft: 6,
  todo: 7,
  delivered: 8,
};

function isNormalShippingCarrier(carrier: string): boolean {
  return carrier === "Flash" || carrier === "KEX";
}

function getTodayStr(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(
    d.getDate()
  ).padStart(2, "0")}`;
}

function formatMoney(n: number): string {
  if (Math.abs(n - Math.round(n)) < 1e-6) {
    return Math.round(n).toLocaleString("th-TH");
  }
  return n.toLocaleString("th-TH", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

/**
 * Splits `total` across `count` items so that the sum of returned parts
 * equals `total` with zero rounding drift.
 * - Whole-baht inputs split into exact integer baht (e.g. 100 / 3 => [34, 33, 33]).
 * - Decimal inputs split into exact satang (2 decimals).
 */
export function splitAmountExact(total: number, count: number): number[] {
  if (count <= 0) return [];
  const safeTotal = Math.max(0, Number(total) || 0);
  const isWhole = Math.abs(safeTotal - Math.round(safeTotal)) < 1e-6;
  if (isWhole) {
    const intTotal = Math.round(safeTotal);
    const base = Math.floor(intTotal / count);
    const remainder = intTotal - base * count;
    return Array.from(
      { length: count },
      (_, idx) => base + (idx < remainder ? 1 : 0)
    );
  }
  const totalSatang = Math.round(safeTotal * 100);
  const base = Math.floor(totalSatang / count);
  const remainder = totalSatang - base * count;
  return Array.from(
    { length: count },
    (_, idx) => (base + (idx < remainder ? 1 : 0)) / 100
  );
}

function createInitialLeg(
  shippedAt: string,
  taskIds: string[],
  index = 0
): BatchLeg {
  const defaultCarrier =
    index === 0 ? "Flash" : index === 1 ? "Lalamove" : "Grab";
  return {
    id: `leg-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    shipping_type: index === 0 ? "normal" : "special",
    carrier: defaultCarrier,
    payer: "shop",
    total_cost: "",
    shop_cost: "",
    customer_cost: "",
    shipped_at: shippedAt,
    tracking_no: "",
    route_note: "",
    taskIds: [...taskIds],
  };
}

function getLegCosts(leg: BatchLeg): { shop: number; customer: number } {
  if (leg.payer === "shop") {
    return { shop: Math.max(0, Number(leg.total_cost) || 0), customer: 0 };
  }
  if (leg.payer === "customer") {
    return { shop: 0, customer: Math.max(0, Number(leg.total_cost) || 0) };
  }
  return {
    shop: Math.max(0, Number(leg.shop_cost) || 0),
    customer: Math.max(0, Number(leg.customer_cost) || 0),
  };
}

export default function BatchShippingModal({
  isOpen,
  onClose,
  allTasks,
  allShippingHops,
  onSave,
}: BatchShippingModalProps) {
  const [taskSearch, setTaskSearch] = useState("");
  const [yearFilter, setYearFilter] = useState<string>("all");
  const [monthFilter, setMonthFilter] = useState<string>("all");
  const [includeDelivered, setIncludeDelivered] = useState(false);
  const [selectedTaskIds, setSelectedTaskIds] = useState<string[]>([]);
  const [legs, setLegs] = useState<BatchLeg[]>(() => [
    createInitialLeg(getTodayStr(), [], 0),
  ]);
  const [markAsDelivered, setMarkAsDelivered] = useState(false);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");

  useEffect(() => {
    if (isOpen) {
      setTaskSearch("");
      setYearFilter("all");
      setMonthFilter("all");
      setIncludeDelivered(false);
      setSelectedTaskIds([]);
      setLegs([createInitialLeg(getTodayStr(), [], 0)]);
      setMarkAsDelivered(false);
      setSaving(false);
      setErrorMsg("");
    }
  }, [isOpen]);

  const existingHopCountByTask = useMemo(() => {
    const map = new Map<string, number>();
    allShippingHops.forEach((h) => {
      map.set(h.task_id, (map.get(h.task_id) || 0) + 1);
    });
    return map;
  }, [allShippingHops]);

  const taskById = useMemo(() => {
    const map = new Map<string, Task>();
    allTasks.forEach((t) => map.set(t.id, t));
    return map;
  }, [allTasks]);

  const availableYears = useMemo(() => {
    const years = new Set<string>();
    allTasks.forEach((t) => {
      const y = (t.month || t.order_date || "").slice(0, 4);
      if (/^\d{4}$/.test(y)) years.add(y);
    });
    return Array.from(years).sort((a, b) => b.localeCompare(a));
  }, [allTasks]);

  const candidateTasks = useMemo(() => {
    const q = taskSearch.trim().toLowerCase();
    return allTasks
      .filter((t) => includeDelivered || t.status !== "delivered")
      .filter((t) => {
        const ym = t.month || (t.order_date || "").slice(0, 7);
        if (yearFilter !== "all" && !ym.startsWith(yearFilter)) return false;
        if (monthFilter !== "all" && ym.slice(5, 7) !== monthFilter) return false;
        return true;
      })
      .filter((t) => {
        if (!q) return true;
        return (
          (t.customer_name || "").toLowerCase().includes(q) ||
          (t.title || "").toLowerCase().includes(q) ||
          (t.customer_phone || "").toLowerCase().includes(q) ||
          (t.work_size || "").toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        const pa = STATUS_PRIORITY[a.status] ?? 99;
        const pb = STATUS_PRIORITY[b.status] ?? 99;
        if (pa !== pb) return pa - pb;
        return (a.delivery_date || a.due_date || "9999-12-31").localeCompare(
          b.delivery_date || b.due_date || "9999-12-31"
        );
      });
  }, [allTasks, includeDelivered, yearFilter, monthFilter, taskSearch]);

  const readyToShipIds = useMemo(
    () =>
      allTasks
        .filter((t) => t.status === "ready_to_ship")
        .map((t) => t.id),
    [allTasks]
  );

  const selectedTasks = useMemo(
    () =>
      selectedTaskIds
        .map((id) => taskById.get(id))
        .filter((t): t is Task => Boolean(t)),
    [selectedTaskIds, taskById]
  );

  const toggleSelectTask = (taskId: string) => {
    setErrorMsg("");
    setSelectedTaskIds((prev) => {
      const exists = prev.includes(taskId);
      const next = exists
        ? prev.filter((id) => id !== taskId)
        : [...prev, taskId];

      setLegs((prevLegs) =>
        prevLegs.map((leg) => {
          if (exists) {
            return {
              ...leg,
              taskIds: leg.taskIds.filter((id) => id !== taskId),
            };
          }
          const hadAllPrev =
            prev.length === 0 ||
            prev.every((id) => leg.taskIds.includes(id));
          return hadAllPrev
            ? { ...leg, taskIds: [...leg.taskIds, taskId] }
            : leg;
        })
      );

      return next;
    });
  };

  const selectAllReadyToShip = () => {
    if (readyToShipIds.length === 0) return;
    setErrorMsg("");
    setSelectedTaskIds((prev) => {
      const merged = Array.from(new Set([...prev, ...readyToShipIds]));
      setLegs((prevLegs) =>
        prevLegs.map((leg) => {
          const hadAllPrev =
            prev.length === 0 || prev.every((id) => leg.taskIds.includes(id));
          return hadAllPrev ? { ...leg, taskIds: [...merged] } : leg;
        })
      );
      return merged;
    });
  };

  const clearSelectedTasks = () => {
    setSelectedTaskIds([]);
    setLegs((prev) => prev.map((leg) => ({ ...leg, taskIds: [] })));
  };

  const updateLeg = (legId: string, patch: Partial<BatchLeg>) => {
    setErrorMsg("");
    setLegs((prev) =>
      prev.map((leg) => (leg.id === legId ? { ...leg, ...patch } : leg))
    );
  };

  const toggleLegTask = (legId: string, taskId: string) => {
    setErrorMsg("");
    setLegs((prev) =>
      prev.map((leg) => {
        if (leg.id !== legId) return leg;
        const exists = leg.taskIds.includes(taskId);
        return {
          ...leg,
          taskIds: exists
            ? leg.taskIds.filter((id) => id !== taskId)
            : [...leg.taskIds, taskId],
        };
      })
    );
  };

  const addLeg = () => {
    const baseDate = legs[0]?.shipped_at || getTodayStr();
    setLegs((prev) => {
      const next = [
        ...prev,
        createInitialLeg(baseDate, selectedTaskIds, prev.length),
      ];
      return next.length > 1
        ? next.map((l) => ({ ...l, shipping_type: "special" as const }))
        : next;
    });
  };

  const removeLeg = (legId: string) => {
    setLegs((prev) => {
      if (prev.length <= 1) return prev;
      const next = prev.filter((l) => l.id !== legId);
      if (next.length === 1 && !isNormalShippingCarrier(next[0].carrier)) {
        return next.map((l) => ({ ...l, shipping_type: "special" as const }));
      }
      return next;
    });
  };

  const preview = useMemo(() => {
    const perTask = new Map<
      string,
      {
        task: Task;
        hops: {
          legIndex: number;
          carrier: string;
          shipping_type: ShippingType;
          shop_cost: number;
          customer_cost: number;
          draft: ShippingHopDraft;
        }[];
        totalShop: number;
        totalCustomer: number;
      }
    >();

    selectedTasks.forEach((t) => {
      perTask.set(t.id, {
        task: t,
        hops: [],
        totalShop: 0,
        totalCustomer: 0,
      });
    });

    let enteredShopTotal = 0;
    let enteredCustomerTotal = 0;

    const legSplits = legs.map((leg, legIdx) => {
      const validIds = leg.taskIds.filter((id) => perTask.has(id));
      const { shop, customer } = getLegCosts(leg);
      enteredShopTotal += shop;
      enteredCustomerTotal += customer;

      const shopShares = splitAmountExact(shop, validIds.length);
      const custShares = splitAmountExact(customer, validIds.length);

      const defaultNote =
        validIds.length > 1 ? `ส่งร่วม ${validIds.length} งาน` : "";
      const effectiveNote = leg.route_note.trim() || defaultNote;

      validIds.forEach((taskId, i) => {
        const entry = perTask.get(taskId);
        if (!entry) return;
        const shopShare = shopShares[i] || 0;
        const custShare = custShares[i] || 0;
        const draft: ShippingHopDraft = {
          hop_order: entry.hops.length + 1,
          carrier: leg.carrier || "Flash",
          shipping_type: leg.shipping_type,
          route_note: effectiveNote,
          tracking_no: leg.tracking_no.trim(),
          shop_cost: shopShare,
          customer_cost: custShare,
          shipped_at: leg.shipped_at || getTodayStr(),
        };
        entry.hops.push({
          legIndex: legIdx + 1,
          carrier: draft.carrier,
          shipping_type: draft.shipping_type,
          shop_cost: shopShare,
          customer_cost: custShare,
          draft,
        });
        entry.totalShop += shopShare;
        entry.totalCustomer += custShare;
      });

      return {
        legId: leg.id,
        count: validIds.length,
        shop,
        customer,
        shopShares,
        custShares,
      };
    });

    const rows = Array.from(perTask.values());
    const allocatedShopTotal = rows.reduce((s, r) => s + r.totalShop, 0);
    const allocatedCustomerTotal = rows.reduce((s, r) => s + r.totalCustomer, 0);

    return {
      rows,
      legSplits,
      enteredShopTotal,
      enteredCustomerTotal,
      allocatedShopTotal,
      allocatedCustomerTotal,
    };
  }, [selectedTasks, legs]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg("");

    if (selectedTaskIds.length === 0) {
      setErrorMsg("กรุณาเลือกงานอย่างน้อย 1 งาน");
      return;
    }

    for (let i = 0; i < legs.length; i++) {
      const leg = legs[i];
      const validCount = leg.taskIds.filter((id) =>
        selectedTaskIds.includes(id)
      ).length;
      if (validCount === 0) {
        setErrorMsg(`ต่อที่ ${i + 1}: กรุณาเลือกอย่างน้อย 1 งานในต่อนี้`);
        return;
      }
      const { shop, customer } = getLegCosts(leg);
      if (shop + customer <= 0) {
        setErrorMsg(`ต่อที่ ${i + 1}: กรุณาระบุค่าส่งมากกว่า 0 บาท`);
        return;
      }
    }

    const assignments: BatchShippingAssignment[] = preview.rows
      .filter((r) => r.hops.length > 0)
      .map((r) => {
        const forceSpecial =
          r.hops.length > 1 ||
          r.hops.some((h) => !isNormalShippingCarrier(h.carrier));
        return {
          taskId: r.task.id,
          newHops: r.hops.map((h) => ({
            ...h.draft,
            shipping_type: forceSpecial ? "special" : h.draft.shipping_type,
          })),
        };
      });

    if (assignments.length === 0) {
      setErrorMsg("ไม่พบรายการค่าส่งที่จะบันทึก");
      return;
    }

    const deliveryDate = legs[legs.length - 1]?.shipped_at || getTodayStr();
    setSaving(true);
    try {
      await onSave(assignments, markAsDelivered, deliveryDate);
      onClose();
    } catch (err: unknown) {
      setErrorMsg(
        err instanceof Error ? err.message : "บันทึกค่าส่งไม่สำเร็จ กรุณาลองใหม่"
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 h-[100dvh] flex items-center justify-center bg-black/50 backdrop-blur-sm pt-[max(3.5rem,env(safe-area-inset-top))] pb-[max(1rem,env(safe-area-inset-bottom))] px-3 sm:px-4 sm:pt-[max(2.5rem,env(safe-area-inset-top))] sm:pb-[max(1.5rem,env(safe-area-inset-bottom))] lg:p-4 overflow-hidden touch-none overscroll-none">
      <div className="bg-white border-2 border-[#f9e1d3] rounded-2xl w-full max-w-4xl max-h-full sm:max-h-[85dvh] lg:max-h-[90dvh] overflow-hidden shadow-2xl flex flex-col touch-auto">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-[#f9e1d3] bg-gradient-to-r from-[#789ea5] to-[#5d8289] text-white">
          <div>
            <h2 className="text-base sm:text-lg font-bold">
              📦 ส่งของพร้อมกัน &amp; หารเฉลี่ยค่าส่ง
            </h2>
            <p className="text-xs text-white/90">
              รองรับทั้งส่งปกติ (หารเฉลี่ยไม่ขาดไม่เกิน) และส่งพิเศษหลายต่อ (เลือกงานแยกในแต่ละต่อได้)
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg bg-white/15 hover:bg-white/25 transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <form
          onSubmit={handleSubmit}
          className="overflow-y-auto overflow-x-hidden flex-1 p-4 sm:p-5 space-y-5 bg-[#fdfaf7]"
        >
          {/* Step 1: Select Tasks */}
          <div className="bg-white border border-[#f9e1d3] rounded-2xl p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="w-6 h-6 rounded-full bg-[#789ea5] text-white text-xs font-bold flex items-center justify-center">
                  1
                </span>
                <h3 className="text-sm sm:text-base font-bold text-[#77585e]">
                  เลือกงานที่ส่งในรอบนี้
                </h3>
                <span className="text-xs font-bold px-2 py-0.5 rounded-full bg-[#789ea5]/15 text-[#4a6b72]">
                  เลือกแล้ว {selectedTaskIds.length} งาน
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {readyToShipIds.length > 0 && (
                  <button
                    type="button"
                    onClick={selectAllReadyToShip}
                    className="text-xs font-bold px-2.5 py-1 rounded-lg bg-[#ffd590]/45 hover:bg-[#ffd590]/70 text-[#77585e] transition"
                  >
                    เลือกช่องรอส่งทั้งหมด ({readyToShipIds.length})
                  </button>
                )}
                {selectedTaskIds.length > 0 && (
                  <button
                    type="button"
                    onClick={clearSelectedTasks}
                    className="text-xs font-semibold text-[#ca5151] hover:underline px-1.5"
                  >
                    ล้างที่เลือก
                  </button>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <div className="relative flex-1 min-w-[200px]">
                <Search className="w-4 h-4 text-[#77585e]/55 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={taskSearch}
                  onChange={(e) => setTaskSearch(e.target.value)}
                  placeholder="ค้นหาชื่อลูกค้า, ชื่องาน, ขนาด..."
                  className="w-full bg-[#fdf7f2] border border-[#f9e1d3] rounded-xl pl-9 pr-3 py-1.5 text-xs sm:text-sm text-[#4a3539] focus:outline-none focus:border-[#789ea5] focus:bg-white"
                />
              </div>
              <select
                value={yearFilter}
                onChange={(e) => setYearFilter(e.target.value)}
                className="bg-[#fdf7f2] border border-[#f9e1d3] rounded-xl px-2.5 py-1.5 text-xs sm:text-sm font-semibold text-[#77585e] focus:outline-none focus:border-[#789ea5]"
              >
                <option value="all">ปี: ทั้งหมด</option>
                {availableYears.map((y) => (
                  <option key={y} value={y}>
                    ปี {y} (พ.ศ. {Number(y) + 543})
                  </option>
                ))}
              </select>
              <select
                value={monthFilter}
                onChange={(e) => setMonthFilter(e.target.value)}
                className="bg-[#fdf7f2] border border-[#f9e1d3] rounded-xl px-2.5 py-1.5 text-xs sm:text-sm font-semibold text-[#77585e] focus:outline-none focus:border-[#789ea5]"
              >
                <option value="all">เดือน: ทั้งหมด</option>
                {THAI_MONTHS.map((m, idx) => (
                  <option key={m} value={String(idx + 1).padStart(2, "0")}>
                    {m}
                  </option>
                ))}
              </select>
              <label className="inline-flex items-center gap-1.5 text-xs text-[#77585e] font-medium cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={includeDelivered}
                  onChange={(e) => setIncludeDelivered(e.target.checked)}
                  className="rounded accent-[#789ea5]"
                />
                <span>แสดงงานที่ส่งแล้วด้วย</span>
              </label>
            </div>

            <div className="max-h-48 overflow-y-auto border border-[#f9e1d3] rounded-xl divide-y divide-[#f9e1d3]/60">
              {candidateTasks.length === 0 ? (
                <p className="text-xs text-[#77585e]/60 text-center py-6">
                  ไม่พบงานที่ตรงเงื่อนไข (ลองติ๊ก &quot;แสดงงานที่ส่งแล้วด้วย&quot;)
                </p>
              ) : (
                candidateTasks.map((t) => {
                  const checked = selectedTaskIds.includes(t.id);
                  const hopCount = existingHopCountByTask.get(t.id) || 0;
                  return (
                    <label
                      key={t.id}
                      className={`flex items-center justify-between gap-2 px-3 py-2 cursor-pointer transition text-xs sm:text-sm ${
                        checked ? "bg-[#789ea5]/12" : "hover:bg-[#fdf7f2]"
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleSelectTask(t.id)}
                          className="w-4 h-4 rounded accent-[#789ea5] shrink-0"
                        />
                        <div className="min-w-0">
                          <div className="font-bold text-[#77585e] truncate">
                            {t.customer_name || "-"}
                            <span className="font-normal text-[#77585e]/75 ml-1.5">
                              — {t.title}
                            </span>
                          </div>
                          <div className="text-[11px] text-[#77585e]/70 flex flex-wrap items-center gap-1.5">
                            <span>{t.work_size}</span>
                            <span>•</span>
                            <span>เดือน {t.month}</span>
                            {hopCount > 0 && (
                              <span className="text-[#4a6b72] font-semibold">
                                • มีค่าส่งเดิม {hopCount} ต่อ
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                      <span
                        className={`shrink-0 text-[11px] font-bold px-2 py-0.5 rounded-full ${
                          t.status === "ready_to_ship"
                            ? "bg-[#ffd590]/60 text-[#77585e]"
                            : t.status === "delivered"
                            ? "bg-[#6b9078]/15 text-[#4c6b57]"
                            : "bg-[#f9e1d3]/70 text-[#77585e]"
                        }`}
                      >
                        {STATUS_LABELS[t.status] || t.status}
                      </span>
                    </label>
                  );
                })
              )}
            </div>
          </div>

          {/* Step 2: Shipping Legs */}
          <div className="bg-white border border-[#f9e1d3] rounded-2xl p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="w-6 h-6 rounded-full bg-[#cc8867] text-white text-xs font-bold flex items-center justify-center">
                  2
                </span>
                <h3 className="text-sm sm:text-base font-bold text-[#77585e]">
                  กำหนดต่อขนส่ง &amp; ยอดค่าส่ง
                </h3>
              </div>
              <button
                type="button"
                onClick={addLeg}
                className="inline-flex items-center gap-1 text-xs font-bold px-3 py-1.5 rounded-xl bg-[#cc8867]/15 hover:bg-[#cc8867]/25 text-[#77585e] border border-[#cc8867]/40 transition"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>เพิ่มต่อขนส่ง (ส่งหลายต่อ)</span>
              </button>
            </div>

            <div className="space-y-3">
              {legs.map((leg, idx) => {
                const splitInfo = preview.legSplits[idx];
                const { shop, customer } = getLegCosts(leg);
                const isSpecialLocked =
                  legs.length > 1 || !isNormalShippingCarrier(leg.carrier);
                return (
                  <div
                    key={leg.id}
                    className="border border-[#cc8867]/35 rounded-xl p-3.5 bg-[#fdfaf7] space-y-3"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-bold px-2.5 py-0.5 rounded-full bg-[#77585e] text-white">
                          ต่อที่ {idx + 1}
                        </span>
                        <div className="inline-flex rounded-lg bg-[#f9e1d3]/60 p-0.5">
                          <button
                            type="button"
                            disabled={isSpecialLocked}
                            onClick={() => {
                              if (!isSpecialLocked) {
                                updateLeg(leg.id, { shipping_type: "normal" });
                              }
                            }}
                            className={`px-2.5 py-0.5 rounded-md text-xs font-bold transition ${
                              leg.shipping_type === "normal"
                                ? "bg-white text-[#77585e] shadow-sm"
                                : "text-[#77585e]/70"
                            } ${isSpecialLocked ? "opacity-45 cursor-not-allowed" : ""}`}
                          >
                            ส่งปกติ
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              updateLeg(leg.id, { shipping_type: "special" })
                            }
                            className={`px-2.5 py-0.5 rounded-md text-xs font-bold transition ${
                              leg.shipping_type === "special"
                                ? "bg-[#ca5151] text-white shadow-sm"
                                : "text-[#77585e]/70"
                            }`}
                          >
                            ส่งพิเศษ / ด่วน
                          </button>
                        </div>
                      </div>
                      {legs.length > 1 && (
                        <button
                          type="button"
                          onClick={() => removeLeg(leg.id)}
                          className="inline-flex items-center gap-1 text-xs font-semibold text-[#ca5151] hover:underline"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>ลบต่อนี้</span>
                        </button>
                      )}
                    </div>

                    {/* Carrier, Date, Payer, Cost */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                      <div>
                        <label className="block text-[11px] font-bold text-[#77585e] mb-1">
                          ขนส่ง
                        </label>
                        <select
                          value={leg.carrier}
                          onChange={(e) => {
                            const nextCarrier = e.target.value;
                            updateLeg(leg.id, {
                              carrier: nextCarrier,
                              shipping_type:
                                legs.length > 1 ||
                                !isNormalShippingCarrier(nextCarrier)
                                  ? "special"
                                  : "normal",
                            });
                          }}
                          className="w-full bg-white border border-[#f9e1d3] rounded-xl px-2.5 py-1.5 text-xs sm:text-sm font-semibold text-[#4a3539]"
                        >
                          {SHIPPING_CARRIERS.map((c) => (
                            <option key={c} value={c}>
                              {c}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="min-w-0">
                        <label className="block text-[11px] font-bold text-[#77585e] mb-1">
                          วันที่ส่งจริง
                        </label>
                        <input
                          type="date"
                          value={leg.shipped_at}
                          onChange={(e) =>
                            updateLeg(leg.id, { shipped_at: e.target.value })
                          }
                          className="block w-full min-w-0 max-w-full bg-white border border-[#f9e1d3] rounded-xl px-2.5 py-1.5 text-xs sm:text-sm text-[#4a3539]"
                        />
                      </div>

                      <div>
                        <label className="block text-[11px] font-bold text-[#77585e] mb-1">
                          ผู้รับผิดชอบค่าส่ง
                        </label>
                        <select
                          value={leg.payer}
                          onChange={(e) =>
                            updateLeg(leg.id, {
                              payer: e.target.value as
                                | "shop"
                                | "customer"
                                | "split",
                            })
                          }
                          className="w-full bg-white border border-[#f9e1d3] rounded-xl px-2.5 py-1.5 text-xs sm:text-sm font-semibold text-[#4a3539]"
                        >
                          <option value="shop">ร้านออกทั้งหมด</option>
                          <option value="customer">ลูกค้าออกทั้งหมด</option>
                          <option value="split">แบ่งร้าน / ลูกค้า</option>
                        </select>
                      </div>

                      {leg.payer !== "split" ? (
                        <div>
                          <label className="block text-[11px] font-bold text-[#77585e] mb-1">
                            ค่าส่งรวมต่อนี้ (บาท)
                          </label>
                          <input
                            type="number"
                            min="0"
                            step="any"
                            value={leg.total_cost}
                            onChange={(e) =>
                              updateLeg(leg.id, { total_cost: e.target.value })
                            }
                            placeholder="เช่น 75 หรือ 100"
                            className="w-full bg-white border border-[#cc8867]/60 rounded-xl px-2.5 py-1.5 text-xs sm:text-sm font-bold text-[#ca5151]"
                          />
                        </div>
                      ) : (
                        <div className="grid grid-cols-2 gap-1.5">
                          <div>
                            <label className="block text-[11px] font-bold text-[#77585e] mb-1">
                              ร้านออก (฿)
                            </label>
                            <input
                              type="number"
                              min="0"
                              step="any"
                              value={leg.shop_cost}
                              onChange={(e) =>
                                updateLeg(leg.id, { shop_cost: e.target.value })
                              }
                              placeholder="0"
                              className="w-full bg-white border border-[#cc8867]/60 rounded-xl px-2 py-1.5 text-xs font-bold text-[#ca5151]"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] font-bold text-[#77585e] mb-1">
                              ลูกค้าออก (฿)
                            </label>
                            <input
                              type="number"
                              min="0"
                              step="any"
                              value={leg.customer_cost}
                              onChange={(e) =>
                                updateLeg(leg.id, {
                                  customer_cost: e.target.value,
                                })
                              }
                              placeholder="0"
                              className="w-full bg-white border border-[#789ea5]/60 rounded-xl px-2 py-1.5 text-xs font-bold text-[#4a6b72]"
                            />
                          </div>
                        </div>
                      )}
                    </div>

                    {/* Optional tracking + route note */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <input
                        type="text"
                        value={leg.tracking_no}
                        onChange={(e) =>
                          updateLeg(leg.id, { tracking_no: e.target.value })
                        }
                        placeholder="เลขพัสดุ Tracking (ไม่บังคับ)"
                        className="w-full bg-white border border-[#f9e1d3] rounded-xl px-2.5 py-1.5 text-xs text-[#4a3539]"
                      />
                      <input
                        type="text"
                        value={leg.route_note}
                        onChange={(e) =>
                          updateLeg(leg.id, { route_note: e.target.value })
                        }
                        placeholder="หมายเหตุเส้นทาง (เว้นว่างจะขึ้น 'ส่งร่วม X งาน')"
                        className="w-full bg-white border border-[#f9e1d3] rounded-xl px-2.5 py-1.5 text-xs text-[#4a3539]"
                      />
                    </div>

                    {/* Per-leg task selection chips */}
                    <div className="space-y-1.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-[11px] font-bold text-[#77585e]">
                          งานที่อยู่ในต่อนี้ ({splitInfo?.count || 0} งาน):
                        </span>
                        {selectedTaskIds.length > 0 && (
                          <div className="flex items-center gap-2 text-[11px]">
                            <button
                              type="button"
                              onClick={() =>
                                updateLeg(leg.id, {
                                  taskIds: [...selectedTaskIds],
                                })
                              }
                              className="text-[#4a6b72] font-semibold hover:underline"
                            >
                              เลือกทุกงาน
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                updateLeg(leg.id, { taskIds: [] })
                              }
                              className="text-[#ca5151] font-semibold hover:underline"
                            >
                              ไม่เลือกเลย
                            </button>
                          </div>
                        )}
                      </div>

                      {selectedTasks.length === 0 ? (
                        <p className="text-xs text-[#77585e]/60 italic">
                          กรุณาเลือกงานในขั้นตอนที่ 1 ด้านบนก่อน
                        </p>
                      ) : (
                        <div className="flex flex-wrap gap-1.5">
                          {selectedTasks.map((t) => {
                            const active = leg.taskIds.includes(t.id);
                            return (
                              <button
                                key={t.id}
                                type="button"
                                onClick={() => toggleLegTask(leg.id, t.id)}
                                className={`px-2.5 py-1 rounded-full text-xs font-bold border transition ${
                                  active
                                    ? "bg-[#789ea5] text-white border-[#61838a] shadow-sm"
                                    : "bg-white text-[#77585e]/70 border-[#f9e1d3] hover:bg-[#fdf7f2]"
                                }`}
                              >
                                {active ? "✓ " : "+ "}
                                {t.customer_name || t.title}
                              </button>
                            );
                          })}
                        </div>
                      )}

                      {splitInfo &&
                        splitInfo.count > 0 &&
                        shop + customer > 0 && (
                          <p className="text-[11px] font-semibold text-[#5d8f7e]">
                            หาร {splitInfo.count} งาน:{" "}
                            {shop > 0 && (
                              <span>
                                ร้าน [
                                {splitInfo.shopShares
                                  .map((v) => `฿${formatMoney(v)}`)
                                  .join(", ")}
                                ] = ฿{formatMoney(shop)}
                              </span>
                            )}
                            {shop > 0 && customer > 0 && " • "}
                            {customer > 0 && (
                              <span>
                                ลูกค้า [
                                {splitInfo.custShares
                                  .map((v) => `฿${formatMoney(v)}`)
                                  .join(", ")}
                                ] = ฿{formatMoney(customer)}
                              </span>
                            )}
                          </p>
                        )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Step 3: Live Preview */}
          {selectedTasks.length > 0 && (
            <div className="bg-white border border-[#789ea5]/40 rounded-2xl p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="w-6 h-6 rounded-full bg-[#5d8f7e] text-white text-xs font-bold flex items-center justify-center">
                    3
                  </span>
                  <h3 className="text-sm sm:text-base font-bold text-[#77585e]">
                    พรีวิวการเฉลี่ยค่าส่งรายชิ้น (ตรวจสอบก่อนบันทึก)
                  </h3>
                </div>
                <span className="text-xs font-bold px-2.5 py-1 rounded-full bg-[#5d8f7e]/15 text-[#4c6b57]">
                  รวมทั้งหมด ฿
                  {formatMoney(
                    preview.allocatedShopTotal + preview.allocatedCustomerTotal
                  )}{" "}
                  (ตรงยอดเป๊ะ ✓)
                </span>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-xs sm:text-sm border-collapse">
                  <thead>
                    <tr className="bg-[#fdf7f2] text-[#77585e] border-b border-[#f9e1d3]">
                      <th className="text-left py-2 px-2.5 font-bold">
                        งาน / ลูกค้า
                      </th>
                      <th className="text-left py-2 px-2.5 font-bold">
                        รายการต่อขนส่งที่จะเพิ่ม
                      </th>
                      <th className="text-right py-2 px-2.5 font-bold">
                        ร้านออก
                      </th>
                      <th className="text-right py-2 px-2.5 font-bold">
                        ลูกค้าออก
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#f9e1d3]/60">
                    {preview.rows.map((row) => (
                      <tr key={row.task.id}>
                        <td className="py-2 px-2.5 align-top">
                          <div className="font-bold text-[#77585e]">
                            {row.task.customer_name || "-"}
                          </div>
                          <div className="text-[11px] text-[#77585e]/70 truncate max-w-[160px]">
                            {row.task.title}
                          </div>
                        </td>
                        <td className="py-2 px-2.5 align-top">
                          {row.hops.length === 0 ? (
                            <span className="text-xs text-[#77585e]/50 italic">
                              ยังไม่ได้เลือกในต่อใดๆ
                            </span>
                          ) : (
                            <div className="flex flex-wrap gap-1">
                              {row.hops.map((h, i) => (
                                <span
                                  key={i}
                                  className="inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-lg bg-[#f9e1d3]/55 text-[#77585e]"
                                >
                                  <span>
                                    ต่อ {h.legIndex}: {h.carrier}
                                  </span>
                                  <span className="text-[#ca5151] font-bold">
                                    ฿{formatMoney(h.shop_cost + h.customer_cost)}
                                  </span>
                                </span>
                              ))}
                            </div>
                          )}
                        </td>
                        <td className="py-2 px-2.5 align-top text-right font-bold text-[#ca5151]">
                          ฿{formatMoney(row.totalShop)}
                        </td>
                        <td className="py-2 px-2.5 align-top text-right font-bold text-[#4a6b72]">
                          ฿{formatMoney(row.totalCustomer)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr className="bg-[#fdf7f2] border-t-2 border-[#cc8867]/35 font-bold text-[#77585e]">
                      <td className="py-2 px-2.5" colSpan={2}>
                        รวมทั้งหมด ({preview.rows.length} งาน)
                      </td>
                      <td className="py-2 px-2.5 text-right text-[#ca5151]">
                        ฿{formatMoney(preview.allocatedShopTotal)}
                      </td>
                      <td className="py-2 px-2.5 text-right text-[#4a6b72]">
                        ฿{formatMoney(preview.allocatedCustomerTotal)}
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>

              <label className="flex items-center gap-2 pt-1 text-xs sm:text-sm font-semibold text-[#77585e] cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={markAsDelivered}
                  onChange={(e) => setMarkAsDelivered(e.target.checked)}
                  className="w-4 h-4 rounded accent-[#5d8f7e]"
                />
                <span>
                  เปลี่ยนสถานะงานที่เลือกทั้งหมดเป็น &quot;ส่งแล้ว&quot; (delivered) ด้วย
                </span>
              </label>
            </div>
          )}

          {errorMsg && (
            <div className="bg-[#ffc0b8]/35 border border-[#ca5151]/50 text-[#ca5151] text-xs sm:text-sm font-bold px-3.5 py-2.5 rounded-xl">
              ⚠️ {errorMsg}
            </div>
          )}

          {/* Footer Buttons */}
          <div className="flex items-center justify-end gap-2.5 pt-2">
            <button
              type="button"
              onClick={onClose}
              disabled={saving}
              className="px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold bg-[#f9e1d3] text-[#77585e] hover:bg-[#f2cfb9] disabled:opacity-50"
            >
              ยกเลิก
            </button>
            <button
              type="submit"
              disabled={saving || selectedTaskIds.length === 0}
              className="px-5 py-2 rounded-xl text-xs sm:text-sm font-bold bg-[#789ea5] hover:bg-[#61838a] text-white shadow-md transition disabled:opacity-50"
            >
              {saving
                ? "กำลังบันทึก..."
                : `บันทึกค่าส่งลง ${selectedTaskIds.length} งาน`}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
