import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Calendar,
  CheckCircle2,
  MapPin,
  MessageSquare,
  PenLine,
  Phone,
  Search,
  ShieldCheck,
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
  const [checkError, setCheckError] = useState('');
  const loading = checking;

  const [skuFilter, setSkuFilter] = useState('ALL'); // 'ALL' | 'AVAILABLE'
  const [skuSearch, setSkuSearch] = useState('');

  useEffect(() => {
    setSkuCode(activeBrand.skus[0]?.code || '');
    setTimeSlot(activeBrand.slots?.[0] || '10:00');
    setAvailResult(null);
    setCheckError('');
    setSkuFilter('ALL');
    setSkuSearch('');
  }, [activeBrand.id, repId]);

  async function runCheck(overrideSku) {
    const targetSku = overrideSku || skuCode;
    if (!targetSku) return;
    setChecking(true);
    setCheckError('');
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
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      setAvailResult(data);
    } catch (err) {
      setCheckError(err?.message || 'Không kiểm tra được tồn kho lúc này.');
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

  const allSkus = skuInventoryToday || activeBrand.skus || [];
  const availableCount = allSkus.filter((s) => Number(s.remainingToday ?? s.stock ?? 0) > 0).length;
  const filteredSkus = allSkus.filter((sku) => {
    const rem = Number(sku.remainingToday ?? sku.stock ?? 0);
    if (skuFilter === 'AVAILABLE' && rem <= 0) return false;
    if (skuSearch.trim()) {
      const q = skuSearch.trim().toLowerCase();
      const hay = `${sku.code} ${sku.name} ${sku.desc || ''}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  let expectedDepositVnd = 0;
  if (availResult?.available && depositEnabled) {
    expectedDepositVnd =
      Number(brandSettings?.deposit_fixed_vnd || 0) > 0
        ? Number(brandSettings.deposit_fixed_vnd)
        : Math.round((availResult.totalAmountVnd * Number(brandSettings?.deposit_percent || 30)) / 100);
  }

  return (
    <div className="space-y-5">
      {/* Unified Property Editorial Masthead + Attached 1px Hairline SKU Ledger */}
      <Card className="overflow-hidden">
        {/* Masthead */}
        <div className="p-5 sm:p-6 border-b border-[#e5e3dc] flex flex-col md:flex-row md:items-start justify-between gap-4">
          <div className="flex flex-col sm:flex-row sm:items-center gap-4 min-w-0">
            {coverUrl ? (
              <img
                src={coverUrl}
                alt={activeBrand.name}
                className="w-20 h-20 sm:w-24 sm:h-24 rounded-xl object-cover border border-[#e5e3dc] shrink-0"
              />
            ) : (
              <div className="w-20 h-20 sm:w-24 sm:h-24 rounded-xl bg-[#14161a] text-[#faf9f6] flex items-center justify-center font-editorial font-semibold text-2xl shrink-0">
                {activeBrand.shortName.slice(0, 2).toUpperCase()}
              </div>
            )}

            <div className="min-w-0 space-y-1.5">
              <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono uppercase tracking-[0.1em] text-[#5c616b]">
                <span>{activeBrand.industryLabel || activeBrand.industry}</span>
                <span>·</span>
                <span>{activeBrand.location}</span>
                {activeBrand.weekendSurchargeRate > 0 && (
                  <>
                    <span>·</span>
                    <span className="rounded-full bg-[#fef3c7] text-[#92400e] px-2 py-0.5 text-[10px] font-sans normal-case tracking-normal font-medium">
                      Phụ thu T6/T7 +15%
                    </span>
                  </>
                )}
              </div>

              <h1 className="font-editorial text-[26px] sm:text-[32px] lg:text-[38px] font-medium tracking-[-0.02em] text-[#14161a] leading-[1.12]">
                {activeBrand.name}
              </h1>

              <p className="text-xs sm:text-[13px] text-[#5c616b] leading-relaxed max-w-3xl">
                {activeBrand.tagline}
                {activeBrand.target ? (
                  <span> · Khách mục tiêu: <strong className="font-medium text-[#14161a]">{activeBrand.target}</strong></span>
                ) : null}
              </p>
            </div>
          </div>

          {/* Mobile/Tablet Quick Operational Controls */}
          {brandSettings && onUpdateBrandSettings && (
            <div className="xl:hidden flex flex-wrap items-center gap-2 shrink-0">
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
                variant="outline"
                onClick={() => onUpdateBrandSettings({ requireDeposit: depositEnabled ? 0 : 1 })}
              >
                <span className={`w-1.5 h-1.5 rounded-full ${depositEnabled ? 'bg-[#087868]' : 'bg-[#858078]'}`} />
                <Wallet className="w-3.5 h-3.5 text-[#5c616b]" />
                {depositEnabled ? `Cọc VietQR: ${depositRuleLabel}` : 'Cọc VietQR: Tắt'}
              </Button>
            </div>
          )}
        </div>

        {/* Hairline Metadata Bar */}
        <div className="bg-[#faf9f6] px-5 py-2.5 border-b border-[#e5e3dc] flex flex-col lg:flex-row lg:items-center justify-between gap-2 text-xs text-[#5c616b]">
          <div className="flex flex-wrap items-center gap-x-5 gap-y-1">
            <span className="inline-flex items-center gap-1.5 font-medium text-[#14161a]">
              <MapPin className="w-3.5 h-3.5 text-[#5c616b] shrink-0" />
              {activeBrand.address || activeBrand.location}
            </span>
            <span className="inline-flex items-center gap-1.5 font-mono text-xs text-[#14161a]">
              <Phone className="w-3.5 h-3.5 text-[#087868] shrink-0" />
              {activeBrand.hotline || '1900 8868'}
            </span>
          </div>
          <div className="inline-flex items-center gap-1.5 text-[#5c616b]">
            <ShieldCheck className="w-3.5 h-3.5 text-[#858078] shrink-0" />
            <span>{activeBrand.policies}</span>
          </div>
        </div>

        {/* Views & Search Filter Bar */}
        <div className="px-5 py-2.5 border-b border-[#e5e3dc] bg-white flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1">
            {[
              { id: 'ALL', label: `Tất cả hạng mục (${allSkus.length})` },
              { id: 'AVAILABLE', label: `Còn chỗ hôm nay (${availableCount})` }
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setSkuFilter(tab.id)}
                className={`rounded-lg px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer ${
                  skuFilter === tab.id
                    ? 'bg-[#f2f1ec] text-[#14161a] border border-[#d4d1c7]'
                    : 'text-[#5c616b] border border-transparent hover:text-[#14161a]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="relative w-full sm:w-56">
            <Search className="w-3.5 h-3.5 text-[#858078] absolute left-2.5 top-2.5" />
            <Input
              value={skuSearch}
              onChange={(e) => setSkuSearch(e.target.value)}
              placeholder="Tìm mã SKU hoặc dịch vụ..."
              className="h-8 pl-8 text-xs"
            />
          </div>
        </div>

        {/* Empty Filter State */}
        {filteredSkus.length === 0 ? (
          <div className="p-10 text-center space-y-2 bg-white">
            <div className="text-sm font-medium text-[#14161a]">Không tìm thấy hạng mục phù hợp</div>
            <p className="text-xs text-[#5c616b]">Thử đổi từ khoá hoặc xem toàn bộ danh mục của {activeBrand.shortName}.</p>
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                setSkuFilter('ALL');
                setSkuSearch('');
              }}
            >
              Xem tất cả ({allSkus.length})
            </Button>
          </div>
        ) : (
          <>
            {/* Mobile SKU List (<640px) */}
            <div className="sm:hidden divide-y divide-[#e5e3dc] bg-white">
              {filteredSkus.map((sku) => {
                const total = Number(sku.totalDailyStock || sku.stock || 1);
                const rem = Number(sku.remainingToday ?? sku.stock ?? 0);
                return (
                  <div key={sku.code} className="p-4 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center rounded-lg border border-[#e5e3dc] bg-[#faf9f6] px-2 py-0.5 font-mono text-xs font-medium text-[#14161a]">
                        {sku.code}
                      </span>
                      <Badge variant={rem > 0 ? 'success' : 'danger'}>
                        {rem > 0 ? `Còn ${rem}/${total}` : 'Hết hôm nay'}
                      </Badge>
                    </div>
                    <div>
                      <div className="font-semibold text-sm text-[#14161a]">{sku.name}</div>
                      {sku.desc && <div className="text-xs text-[#5c616b] mt-0.5 leading-relaxed">{sku.desc}</div>}
                    </div>
                    <div className="flex items-baseline justify-between pt-2 border-t border-[#e5e3dc]">
                      <span className="font-mono font-semibold text-sm tabular-nums text-[#14161a]">
                        {formatPriceSmart(sku.price)}
                      </span>
                      <span className="text-xs text-[#5c616b]">/ {sku.unit}</span>
                    </div>
                    <div className="grid grid-cols-2 gap-2 pt-1">
                      <Button size="sm" variant="outline" onClick={() => onQuickPromo(sku.code)}>
                        <PenLine className="w-3.5 h-3.5 text-[#2563eb]" />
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

            {/* Flush Desktop 1px Hairline Catalog Table */}
            <div className="hidden sm:block">
              <Table flush>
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
                  {filteredSkus.map((sku) => {
                    const total = Number(sku.totalDailyStock || sku.stock || 1);
                    const rem = Number(sku.remainingToday ?? sku.stock ?? 0);
                    const pct = Math.max(0, Math.min(100, Math.round((rem / Math.max(1, total)) * 100)));
                    return (
                      <TableRow key={sku.code}>
                        <TableCell>
                          <span className="inline-flex items-center rounded-lg border border-[#e5e3dc] bg-[#faf9f6] px-2 py-0.5 font-mono text-xs font-medium text-[#14161a]">
                            {sku.code}
                          </span>
                        </TableCell>
                        <TableCell>
                          <div className="font-medium text-[#14161a]">{sku.name}</div>
                          {sku.desc && (
                            <div className="text-xs text-[#5c616b] mt-0.5 max-w-md leading-relaxed">{sku.desc}</div>
                          )}
                        </TableCell>
                        <TableCell className="font-mono tabular-nums">
                          <div className="font-semibold text-[#14161a]">{formatPriceSmart(sku.price)}</div>
                          {sku.price >= 1_000_000_000 && (
                            <div className="text-[11px] text-[#858078]">{formatVnd(sku.price)}</div>
                          )}
                        </TableCell>
                        <TableCell className="text-[#5c616b] text-xs">{sku.unit}</TableCell>
                        <TableCell>
                          <div className="flex items-center gap-2.5 min-w-[140px]">
                            <div className="w-14 h-1 rounded-full bg-[#f2f1ec] overflow-hidden">
                              <div
                                className={`h-full rounded-full ${
                                  rem === 0 ? 'bg-[#b91c1c]' : pct <= 35 ? 'bg-[#92400e]' : 'bg-[#087868]'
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
                          <div className="flex justify-end gap-1.5">
                            <Button size="sm" variant="outline" onClick={() => onQuickPromo(sku.code)}>
                              <PenLine className="w-3.5 h-3.5 text-[#2563eb]" />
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
          </>
        )}
      </Card>

      {/* Bottom Split: Availability Engine + Concierge Folio Receipt */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <Card className="lg:col-span-7">
          <CardHeader className="pb-3 border-b border-[#e5e3dc]">
            <CardTitle className="text-sm flex items-center gap-2">
              <Calendar className="w-4 h-4 text-[#2563eb]" />
              Kiểm tra tồn kho &amp; tính giá theo ngày thực tế
            </CardTitle>
            <CardDescription>
              Hệ thống tự trừ kho nội bộ theo ngày, cộng phụ thu cuối tuần (+15% T6/T7) và gợi ý hạng thay thế khi hết chỗ.
            </CardDescription>
          </CardHeader>
          <CardContent className="pt-4 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-[#5c616b] mb-1">Chọn dịch vụ / SKU</label>
                <Select value={skuCode} onChange={(e) => setSkuCode(e.target.value)}>
                  {activeBrand.skus.map((s) => (
                    <option key={s.code} value={s.code}>
                      {s.code} — {s.name} ({formatPriceSmart(s.price)} / {s.unit})
                    </option>
                  ))}
                </Select>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#5c616b] mb-1">
                  {activeBrand.archetype === 'ROOM_NIGHT' ? 'Ngày nhận phòng' : 'Ngày hẹn'}
                </label>
                <Input type="date" value={checkIn} onChange={(e) => setCheckIn(e.target.value)} />
              </div>

              {activeBrand.archetype === 'ROOM_NIGHT' ? (
                <div>
                  <label className="block text-xs font-medium text-[#5c616b] mb-1">Ngày trả phòng</label>
                  <Input type="date" value={checkOut} onChange={(e) => setCheckOut(e.target.value)} />
                </div>
              ) : (
                <div>
                  <label className="block text-xs font-medium text-[#5c616b] mb-1">Khung giờ phục vụ</label>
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
                <label className="block text-xs font-medium text-[#5c616b] mb-1">Số lượng khách</label>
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

        {/* Concierge Reservation Folio Card */}
        <Card className="lg:col-span-5 overflow-hidden">
          <CardHeader className="py-3.5 px-5 border-b border-[#e5e3dc] bg-[#faf9f6] flex-row items-center justify-between space-y-0">
            <CardTitle className="text-sm font-medium">Phiếu Báo Giá Hệ Thống</CardTitle>
            {availResult && (
              <Badge variant={availResult.available ? 'success' : 'warning'}>
                {availResult.available ? 'Đủ điều kiện nhận đơn' : 'Cần phương án khác'}
              </Badge>
            )}
          </CardHeader>
          <CardContent className="p-5 space-y-4">
            {checkError ? (
              <div className="rounded-xl border border-[#e5e3dc] bg-[#fee2e2] p-4 text-xs text-[#b91c1c] space-y-2">
                <div>{checkError}</div>
                <Button size="sm" variant="outline" onClick={() => runCheck()}>
                  Thử kiểm tra lại
                </Button>
              </div>
            ) : checking && !availResult ? (
              <div className="text-xs text-[#5c616b] py-6 text-center">
                Đang đồng bộ tồn kho thời gian thực...
              </div>
            ) : !availResult ? (
              <div className="text-xs text-[#5c616b] py-6 text-center">
                Chọn hạng mục bên trái để tính báo giá theo kho hiện tại.
              </div>
            ) : (
              <>
                <div
                  className={`rounded-xl border p-3.5 flex items-start gap-2.5 text-xs ${
                    availResult.available
                      ? 'border-[#e5e3dc] bg-[#faf9f6] text-[#14161a]'
                      : 'border-[#e5e3dc] bg-[#fef3c7] text-[#92400e]'
                  }`}
                >
                  {availResult.available ? (
                    <CheckCircle2 className="w-4 h-4 text-[#087868] shrink-0 mt-0.5" />
                  ) : (
                    <AlertTriangle className="w-4 h-4 text-[#92400e] shrink-0 mt-0.5" />
                  )}
                  <div className="leading-relaxed">
                    <div className="font-semibold">
                      {availResult.available
                        ? `Còn trống ${availResult.remaining}/${availResult.totalStock} suất cho ${availResult.skuCode}`
                        : availResult.reason === 'PAST_DATE'
                          ? 'Ngày chọn đã qua — hệ thống tự động chặn đặt lịch quá khứ'
                          : availResult.capacityExceeded
                            ? `Vượt sức chứa tối đa (${availResult.guestsCount} > ${availResult.maxGuests} khách)`
                            : `Đã hết chỗ vào ${formatDateVi(availResult.checkInDate)}`}
                    </div>
                    <div className="text-[#5c616b] mt-0.5">{availResult.skuName}</div>
                  </div>
                </div>

                <div className="divide-y divide-[#e5e3dc] text-xs">
                  <div className="flex justify-between py-2">
                    <span className="text-[#5c616b]">Đơn giá niêm yết</span>
                    <span className="font-mono font-medium tabular-nums text-[#14161a]">
                      {formatVnd(availResult.unitPriceVnd)}
                    </span>
                  </div>
                  {availResult.archetype === 'ROOM_NIGHT' && (
                    <div className="flex justify-between py-2">
                      <span className="text-[#5c616b]">Thời lượng lưu trú</span>
                      <span className="font-medium text-[#14161a]">{availResult.nightsOrUnits} đêm</span>
                    </div>
                  )}
                  {availResult.weekendSurchargeVnd > 0 && (
                    <div className="flex justify-between py-2 text-[#92400e]">
                      <span>Phụ thu cuối tuần ({availResult.weekendNights} đêm × 15%)</span>
                      <span className="font-mono font-medium tabular-nums">
                        +{formatVnd(availResult.weekendSurchargeVnd)}
                      </span>
                    </div>
                  )}
                  <div className="flex justify-between py-2">
                    <span className="text-[#5c616b] flex items-center gap-1">
                      <Users className="w-3.5 h-3.5" /> Sức chứa áp dụng
                    </span>
                    <span className="font-medium text-[#14161a]">
                      {availResult.guestsCount} khách (tối đa {availResult.maxGuests})
                    </span>
                  </div>
                  <div className="flex justify-between pt-3 items-baseline">
                    <span className="text-xs font-semibold uppercase tracking-[0.06em] text-[#5c616b]">
                      Tổng cộng dự kiến
                    </span>
                    <span className="font-editorial text-2xl font-medium tabular-nums text-[#14161a]">
                      {formatPriceSmart(availResult.totalAmountVnd)}
                    </span>
                  </div>
                </div>

                {expectedDepositVnd > 0 && (
                  <div className="flex justify-between items-center rounded-lg bg-[#faf9f6] border border-[#e5e3dc] px-3 py-2 text-xs text-[#14161a]">
                    <span className="text-[#5c616b]">Mức cọc giữ chỗ VietQR</span>
                    <strong className="font-mono tabular-nums text-[#2563eb]">{formatVnd(expectedDepositVnd)}</strong>
                  </div>
                )}

                {!availResult.available && availResult.alternatives?.length > 0 && (
                  <div className="pt-3 border-t border-[#e5e3dc] space-y-2">
                    <div className="text-xs font-medium text-[#5c616b]">Gợi ý thay thế còn trống:</div>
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
                    <MessageSquare className="w-3.5 h-3.5" />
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
