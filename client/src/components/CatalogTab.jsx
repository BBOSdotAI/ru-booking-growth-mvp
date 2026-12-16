import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Calendar,
  CheckCircle2,
  MapPin,
  MessageSquare,
  Phone,
  ShieldCheck,
  Sparkles,
  Users,
  Wallet
} from 'lucide-react';
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Input,
  Select,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow
} from './ui/shadcn.jsx';
import {
  apiUrl,
  formatDateVi,
  formatDepositRule,
  formatPriceSmart,
  formatVnd,
  getBrandCoverUrl
} from '../lib/format.js';

function getTodayStr() {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Ho_Chi_Minh',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).formatToParts(new Date());
  const map = Object.fromEntries(parts.map((p) => [p.type, p.value]));
  return `${map.year}-${map.month}-${map.day}`;
}

function addDays(iso, days) {
  const [y, m, d] = iso.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return dt.toISOString().slice(0, 10);
}

export default function CatalogTab({
  repId = 'main',
  activeBrand,
  brandSettings,
  skuInventoryToday,
  onUpdateBrandSettings,
  onQuickPromo,
  onStartChatWithSku
}) {
  const today = getTodayStr();
  const [skuCode, setSkuCode] = useState(activeBrand.skus[0]?.code || '');
  const [checkIn, setCheckIn] = useState(today);
  const [checkOut, setCheckOut] = useState(addDays(today, 2));
  const [timeSlot, setTimeSlot] = useState(activeBrand.slots?.[0] || '10:00');
  const [guests, setGuests] = useState(2);
  const [availResult, setAvailResult] = useState(null);
  const [checking, setChecking] = useState(false);

  useEffect(() => {
    setSkuCode(activeBrand.skus[0]?.code || '');
    setTimeSlot(activeBrand.slots?.[0] || '10:00');
    setAvailResult(null);
  }, [activeBrand.id, repId]);

  async function runCheck(overrideSku) {
    const targetSku = overrideSku || skuCode;
    if (!targetSku) return;
    setChecking(true);
    try {
      const qs = new URLSearchParams({
        rep: repId,
        brand: activeBrand.id,
        sku: targetSku,
        check_in: checkIn,
        check_out: checkOut,
        slot: timeSlot,
        guests: String(guests)
      });
      const res = await fetch(apiUrl(`/api/availability?${qs.toString()}`));
      const data = await res.json();
      setAvailResult(data);
    } finally {
      setChecking(false);
    }
  }

  useEffect(() => {
    if (skuCode) runCheck(skuCode);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeBrand.id, skuCode]);

  const coverUrl = getBrandCoverUrl(activeBrand);
  const depositEnabled = Boolean(brandSettings?.require_deposit);
  const depositRuleLabel = formatDepositRule(brandSettings);

  let expectedDepositVnd = 0;
  if (availResult?.available && depositEnabled) {
    expectedDepositVnd =
      Number(brandSettings?.deposit_fixed_vnd || 0) > 0
        ? Number(brandSettings.deposit_fixed_vnd)
        : Math.round((availResult.totalAmountVnd * Number(brandSettings?.deposit_percent || 30)) / 100);
  }

  return (
    <div className="space-y-6">
      {/* Editorial Brand Showcase Card */}
      <Card>
        <CardContent className="p-5 sm:p-6 space-y-5">
          <div className="flex flex-col md:flex-row md:items-start justify-between gap-5">
            <div className="flex flex-col sm:flex-row sm:items-center gap-4 min-w-0">
              {coverUrl ? (
                <img
                  src={coverUrl}
                  alt={activeBrand.name}
                  className="w-24 h-24 sm:w-28 sm:h-24 rounded-2xl object-cover border border-slate-200 shadow-xs shrink-0"
                />
              ) : (
                <div className="w-24 h-24 rounded-2xl bg-[#0A2540] text-white flex items-center justify-center font-display font-bold text-2xl shrink-0">
                  {activeBrand.shortName.slice(0, 2).toUpperCase()}
                </div>
              )}

              <div className="min-w-0 space-y-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  <Badge variant="secondary">{activeBrand.industryLabel || activeBrand.industry}</Badge>
                  <Badge variant="outline">
                    <MapPin className="w-3 h-3 text-slate-400" />
                    {activeBrand.location}
                  </Badge>
                  {activeBrand.weekendSurchargeRate > 0 && (
                    <Badge variant="warning">Phụ thu cuối tuần (T6, T7) +15%</Badge>
                  )}
                </div>

                <h1 className="font-display text-2xl sm:text-3xl lg:text-[38px] font-bold tracking-tight text-[#0A2540] leading-[1.15] py-0.5">
                  {activeBrand.name}
                </h1>

                <p className="text-sm text-slate-600 leading-relaxed">
                  {activeBrand.tagline}
                  {activeBrand.target ? (
                    <span className="text-slate-500"> · Khách mục tiêu: <strong className="font-medium text-slate-700">{activeBrand.target}</strong></span>
                  ) : null}
                </p>
              </div>
            </div>

            {/* Mobile/Tablet Quick Operational Controls */}
            {brandSettings && onUpdateBrandSettings && (
              <div className="xl:hidden flex flex-wrap items-center gap-2 pt-1">
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    onUpdateBrandSettings({
                      confirmMode:
                        brandSettings.confirm_mode === 'AUTO_CONFIRM' ? 'STAFF_APPROVAL' : 'AUTO_CONFIRM'
                    })
                  }
                >
                  Chốt: {brandSettings.confirm_mode === 'AUTO_CONFIRM' ? 'Tự động' : 'Chờ duyệt 1-1'}
                </Button>
                <Button
                  size="sm"
                  variant={depositEnabled ? 'default' : 'outline'}
                  className={depositEnabled ? 'bg-emerald-600 hover:bg-emerald-700 text-white' : ''}
                  onClick={() => onUpdateBrandSettings({ requireDeposit: depositEnabled ? 0 : 1 })}
                >
                  <Wallet className="w-3.5 h-3.5" />
                  {depositEnabled ? `Cọc VietQR: ${depositRuleLabel}` : 'Cọc VietQR: Tắt'}
                </Button>
              </div>
            )}
          </div>

          <div className="rounded-xl border border-slate-200/80 bg-slate-50/80 px-4 py-3 flex flex-col lg:flex-row lg:items-center justify-between gap-2 text-xs text-slate-600">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
              <span className="inline-flex items-center gap-1.5 font-medium text-[#0A2540]">
                <MapPin className="w-3.5 h-3.5 text-sky-600 shrink-0" />
                {activeBrand.address || activeBrand.location}
              </span>
              <span className="inline-flex items-center gap-1.5 font-medium text-[#0A2540]">
                <Phone className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                {activeBrand.hotline || '1900 8868'}
              </span>
            </div>
            <div className="inline-flex items-center gap-1.5 text-slate-500">
              <ShieldCheck className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              <span>{activeBrand.policies}</span>
            </div>
          </div>

          {/* Mobile SKU Cards (<640px) */}
          <div className="sm:hidden space-y-3">
            {(skuInventoryToday || activeBrand.skus).map((sku) => {
              const total = Number(sku.totalDailyStock || sku.stock || 1);
              const rem = Number(sku.remainingToday ?? sku.stock ?? 0);
              return (
                <div key={sku.code} className="rounded-xl border border-slate-200/90 bg-white p-3.5 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center rounded-md bg-slate-100 px-2 py-0.5 font-mono text-xs font-semibold text-[#0A2540]">
                      {sku.code}
                    </span>
                    <Badge variant={rem > 0 ? 'success' : 'danger'}>
                      {rem > 0 ? `Còn ${rem}/${total}` : 'Hết hôm nay'}
                    </Badge>
                  </div>
                  <div>
                    <div className="font-semibold text-sm text-[#0A2540]">{sku.name}</div>
                    {sku.desc && <div className="text-xs text-slate-500 mt-0.5 leading-relaxed">{sku.desc}</div>}
                  </div>
                  <div className="flex items-baseline justify-between pt-1 border-t border-slate-100">
                    <span className="font-bold text-base tabular-nums text-[#0A2540]">
                      {formatPriceSmart(sku.price)}
                    </span>
                    <span className="text-xs text-slate-500">/ {sku.unit}</span>
                  </div>
                  <div className="grid grid-cols-2 gap-2 pt-1">
                    <Button size="sm" variant="outline" onClick={() => onQuickPromo(sku.code)}>
                      <Sparkles className="w-3.5 h-3.5 text-sky-600" />
                      Bài AI + UTM
                    </Button>
                    <Button size="sm" onClick={() => onStartChatWithSku(sku.code)}>
                      <MessageSquare className="w-3.5 h-3.5" />
                      Chat thử SKU
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Structured Desktop Catalog Table */}
          <div className="hidden sm:block">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Mã SKU</TableHead>
                  <TableHead>Hạng mục / Dịch vụ</TableHead>
                  <TableHead>Đơn giá niêm yết</TableHead>
                  <TableHead>Đơn vị</TableHead>
                  <TableHead>Tồn kho hôm nay</TableHead>
                  <TableHead className="text-right">Thao tác trình diễn</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {(skuInventoryToday || activeBrand.skus).map((sku) => {
                  const total = Number(sku.totalDailyStock || sku.stock || 1);
                  const rem = Number(sku.remainingToday ?? sku.stock ?? 0);
                  const pct = Math.max(0, Math.min(100, Math.round((rem / Math.max(1, total)) * 100)));
                  return (
                    <TableRow key={sku.code}>
                      <TableCell>
                        <span className="inline-flex items-center rounded-md bg-slate-100 px-2 py-0.5 font-mono text-xs font-semibold text-[#0A2540]">
                          {sku.code}
                        </span>
                      </TableCell>
                      <TableCell>
                        <div className="font-semibold text-[#0A2540]">{sku.name}</div>
                        {sku.desc && (
                          <div className="text-xs text-slate-500 mt-0.5 max-w-md leading-relaxed">{sku.desc}</div>
                        )}
                      </TableCell>
                      <TableCell className="tabular-nums">
                        <div className="font-semibold text-[#0A2540]">{formatPriceSmart(sku.price)}</div>
                        {sku.price >= 1_000_000_000 && (
                          <div className="text-[11px] text-slate-400">{formatVnd(sku.price)}</div>
                        )}
                      </TableCell>
                      <TableCell className="text-slate-600 text-xs">{sku.unit}</TableCell>
                      <TableCell>
                        <div className="flex items-center gap-2.5 min-w-[140px]">
                          <div className="w-16 h-1.5 rounded-full bg-slate-100 overflow-hidden">
                            <div
                              className={`h-full rounded-full ${
                                rem === 0 ? 'bg-red-500' : pct <= 35 ? 'bg-amber-500' : 'bg-emerald-500'
                              }`}
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                          <Badge variant={rem > 0 ? 'success' : 'danger'}>
                            {rem > 0 ? `Còn ${rem}/${total}` : 'Hết hôm nay'}
                          </Badge>
                        </div>
                      </TableCell>
                      <TableCell className="text-right">
                        <div className="flex justify-end gap-2">
                          <Button size="sm" variant="outline" onClick={() => onQuickPromo(sku.code)}>
                            <Sparkles className="w-3.5 h-3.5 text-sky-600" />
                            Tạo bài AI + UTM
                          </Button>
                          <Button size="sm" onClick={() => onStartChatWithSku(sku.code)}>
                            <MessageSquare className="w-3.5 h-3.5" />
                            Chat thử SKU này
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>

      {/* 2-Column Interactive Inventory & Live Quote Simulator */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <Card className="lg:col-span-7">
          <CardHeader className="pb-4">
            <CardTitle className="text-base flex items-center gap-2">
              <Calendar className="w-4 h-4 text-sky-600" />
              Kiểm tra tồn kho &amp; tính giá theo ngày thực tế
            </CardTitle>
            <CardDescription>
              Chứng minh với khách hàng cách hệ thống tự trừ kho nội bộ, cộng phụ thu cuối tuần (+15% T6/T7) và gợi ý hạng phòng thay thế khi hết chỗ.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-600 mb-1.5">Chọn dịch vụ / SKU</label>
                <Select value={skuCode} onChange={(e) => setSkuCode(e.target.value)}>
                  {activeBrand.skus.map((s) => (
                    <option key={s.code} value={s.code}>
                      {s.code} — {s.name} ({formatPriceSmart(s.price)} / {s.unit})
                    </option>
                  ))}
                </Select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1.5">
                  {activeBrand.archetype === 'ROOM_NIGHT' ? 'Ngày nhận phòng' : 'Ngày hẹn'}
                </label>
                <Input type="date" value={checkIn} onChange={(e) => setCheckIn(e.target.value)} />
              </div>

              {activeBrand.archetype === 'ROOM_NIGHT' ? (
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1.5">Ngày trả phòng</label>
                  <Input type="date" value={checkOut} onChange={(e) => setCheckOut(e.target.value)} />
                </div>
              ) : (
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1.5">Khung giờ phục vụ</label>
                  <Select value={timeSlot} onChange={(e) => setTimeSlot(e.target.value)}>
                    {(activeBrand.slots || ['10:00', '14:00', '16:00']).map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </Select>
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1.5">Số lượng khách</label>
                <Input
                  type="number"
                  min={1}
                  max={12}
                  value={guests}
                  onChange={(e) => setGuests(Number(e.target.value || 1))}
                />
              </div>

              <div className="flex items-end">
                <Button className="w-full" onClick={() => runCheck()} disabled={checking}>
                  {checking ? 'Đang kiểm tra kho...' : 'Kiểm tra kho & tính báo giá'}
                </Button>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Live Quote Receipt Card */}
        <Card className="lg:col-span-5">
          <CardHeader className="pb-3 border-b border-slate-100">
            <div className="flex items-center justify-between gap-2">
              <CardTitle className="text-sm">Phiếu Báo Giá Hệ Thống</CardTitle>
              {availResult && (
                <Badge variant={availResult.available ? 'success' : 'warning'}>
                  {availResult.available ? 'Đủ điều kiện nhận đơn' : 'Cần chọn phương án khác'}
                </Badge>
              )}
            </div>
          </CardHeader>
          <CardContent className="p-5 space-y-4">
            {!availResult ? (
              <div className="text-xs text-slate-500 py-4 text-center">
                Đang tính báo giá theo kho hiện tại...
              </div>
            ) : (
              <>
                <div
                  className={`rounded-xl border p-3.5 flex items-start gap-2.5 ${
                    availResult.available
                      ? 'border-emerald-200 bg-emerald-50/60 text-emerald-900'
                      : 'border-amber-200 bg-amber-50/70 text-amber-900'
                  }`}
                >
                  {availResult.available ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                  ) : (
                    <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                  )}
                  <div className="text-xs leading-relaxed">
                    <div className="font-semibold">
                      {availResult.available
                        ? `Còn trống ${availResult.remaining}/${availResult.totalStock} suất cho ${availResult.skuCode}`
                        : availResult.reason === 'PAST_DATE'
                          ? 'Ngày chọn đã qua — hệ thống tự động chặn đặt lịch quá khứ'
                          : availResult.capacityExceeded
                            ? `Vượt sức chứa tối đa (${availResult.guestsCount} > ${availResult.maxGuests} khách)`
                            : `Đã hết chỗ vào ${formatDateVi(availResult.checkInDate)}`}
                    </div>
                    <div className="opacity-85 mt-0.5">{availResult.skuName}</div>
                  </div>
                </div>

                <div className="space-y-2 text-xs">
                  <div className="flex justify-between py-1.5 border-b border-slate-100">
                    <span className="text-slate-500">Đơn giá niêm yết</span>
                    <span className="font-semibold tabular-nums">{formatVnd(availResult.unitPriceVnd)}</span>
                  </div>
                  {availResult.archetype === 'ROOM_NIGHT' && (
                    <div className="flex justify-between py-1.5 border-b border-slate-100">
                      <span className="text-slate-500">Thời lượng lưu trú</span>
                      <span className="font-semibold">{availResult.nightsOrUnits} đêm</span>
                    </div>
                  )}
                  {availResult.weekendSurchargeVnd > 0 && (
                    <div className="flex justify-between py-1.5 border-b border-slate-100 text-amber-800">
                      <span>Phụ thu cuối tuần ({availResult.weekendNights} đêm × 15%)</span>
                      <span className="font-semibold tabular-nums">+{formatVnd(availResult.weekendSurchargeVnd)}</span>
                    </div>
                  )}
                  <div className="flex justify-between py-1.5 border-b border-slate-100">
                    <span className="text-slate-500 flex items-center gap-1">
                      <Users className="w-3.5 h-3.5" /> Sức chứa áp dụng
                    </span>
                    <span className="font-medium">
                      {availResult.guestsCount} khách (tối đa {availResult.maxGuests})
                    </span>
                  </div>
                  <div className="flex justify-between pt-1.5 items-baseline">
                    <span className="text-sm font-semibold text-[#0A2540]">Tổng cộng dự kiến</span>
                    <span className="text-xl font-bold tabular-nums text-[#0A2540]">
                      {formatPriceSmart(availResult.totalAmountVnd)}
                    </span>
                  </div>
                  {expectedDepositVnd > 0 && (
                    <div className="flex justify-between items-center rounded-lg bg-sky-50/80 border border-sky-200/80 px-3 py-2 text-sky-900">
                      <span>Mức cọc giữ chỗ VietQR</span>
                      <strong className="tabular-nums">{formatVnd(expectedDepositVnd)}</strong>
                    </div>
                  )}
                </div>

                {!availResult.available && availResult.alternatives?.length > 0 && (
                  <div className="pt-2 border-t border-slate-100 space-y-2">
                    <div className="text-xs font-semibold text-slate-700">Gợi ý thay thế còn trống:</div>
                    <div className="flex flex-wrap gap-1.5">
                      {availResult.alternatives.map((alt) => (
                        <Button
                          key={alt.code}
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            setSkuCode(alt.code);
                            runCheck(alt.code);
                          }}
                        >
                          {alt.code} — {alt.name} ({formatPriceSmart(alt.totalAmountVnd)})
                        </Button>
                      ))}
                    </div>
                  </div>
                )}

                {availResult.available && (
                  <Button className="w-full" onClick={() => onStartChatWithSku(availResult.skuCode)}>
                    <MessageSquare className="w-4 h-4" />
                    Mở hội thoại thử chốt {availResult.skuCode}
                  </Button>
                )}
              </>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
