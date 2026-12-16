import React, { useEffect, useState } from 'react';
import { Calendar, CheckCircle2, MessageSquare, Sparkles, Users, AlertTriangle } from 'lucide-react';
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
import { apiUrl, formatDateVi, formatVnd } from '../lib/format.js';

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

export default function CatalogTab({ repId = 'main', activeBrand, skuInventoryToday, onQuickPromo, onStartChatWithSku }) {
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
  }, [activeBrand.id, skuCode]);

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader className="pb-4">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <div className="flex items-center gap-2 mb-1.5">
                <Badge variant="secondary">{activeBrand.industry}</Badge>
                <Badge variant="outline">{activeBrand.location}</Badge>
                {activeBrand.weekendSurchargeRate > 0 && (
                  <Badge variant="warning">Phụ thu cuối tuần (T6, T7) +15%</Badge>
                )}
              </div>
              <CardTitle className="text-xl">{activeBrand.name}</CardTitle>
              <CardDescription className="mt-1">
                {activeBrand.tagline} • <span className="text-zinc-700 font-medium">Target:</span> {activeBrand.target}
              </CardDescription>
            </div>
          </div>
          <div className="mt-3 rounded-lg border border-zinc-200 bg-zinc-50 px-3.5 py-2.5 text-xs text-zinc-700 space-y-1">
            <div><strong className="text-zinc-900">Địa chỉ & Hotline:</strong> {activeBrand.address || activeBrand.location} • ☎️ {activeBrand.hotline || '1900 8868'}</div>
            <div><strong className="text-zinc-900">Chính sách chuẩn:</strong> {activeBrand.policies}</div>
          </div>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>SKU</TableHead>
                <TableHead>Sản phẩm / Phòng / Dịch vụ</TableHead>
                <TableHead>Đơn giá niêm yết</TableHead>
                <TableHead>Đơn vị</TableHead>
                <TableHead>Tổng kho</TableHead>
                <TableHead>Còn trống hôm nay</TableHead>
                <TableHead className="text-right">Thao tác nhanh</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {(skuInventoryToday || activeBrand.skus).map((sku) => (
                <TableRow key={sku.code}>
                  <TableCell className="font-mono font-semibold text-xs">{sku.code}</TableCell>
                  <TableCell>
                    <div className="font-medium text-zinc-950">{sku.name}</div>
                    {sku.desc && <div className="text-xs text-zinc-500 mt-0.5 max-w-md">{sku.desc}</div>}
                  </TableCell>
                  <TableCell className="font-semibold tabular-nums">{formatVnd(sku.price)}</TableCell>
                  <TableCell className="text-zinc-600">{sku.unit}</TableCell>
                  <TableCell className="tabular-nums">{sku.stock}</TableCell>
                  <TableCell>
                    <Badge variant={sku.remainingToday > 0 ? 'success' : 'danger'}>
                      {sku.remainingToday > 0 ? `Còn ${sku.remainingToday}/${sku.totalDailyStock || sku.stock}` : 'Hết hôm nay'}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-right">
                    <div className="flex justify-end gap-2">
                      <Button size="sm" variant="outline" onClick={() => onQuickPromo(sku.code)}>
                        <Sparkles className="w-3.5 h-3.5" />
                        Tạo bài AI + UTM
                      </Button>
                      <Button size="sm" onClick={() => onStartChatWithSku(sku.code)}>
                        <MessageSquare className="w-3.5 h-3.5" />
                        Test chat SKU này
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      {/* Interactive Real Inventory & Surcharge Calculator */}
      <Card>
        <CardHeader className="pb-4">
          <CardTitle className="text-base flex items-center gap-2">
            <Calendar className="w-4 h-4 text-zinc-700" />
            Kiểm tra tồn kho & tính giá thực tế (Internal Booking Engine)
          </CardTitle>
          <CardDescription>
            Kiểm tra số phòng/khung giờ còn trống thực tế theo từng ngày, tự động cộng phụ thu cuối tuần (+15% T6/T7) và gợi ý hạng thay thế nếu hết chỗ.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 items-end">
            <div>
              <label className="block text-xs font-medium text-zinc-600 mb-1">Mã SKU</label>
              <Select value={skuCode} onChange={(e) => setSkuCode(e.target.value)}>
                {activeBrand.skus.map((s) => (
                  <option key={s.code} value={s.code}>
                    {s.code} — {s.name}
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <label className="block text-xs font-medium text-zinc-600 mb-1">
                {activeBrand.archetype === 'ROOM_NIGHT' ? 'Ngày nhận phòng' : 'Ngày hẹn'}
              </label>
              <Input type="date" value={checkIn} onChange={(e) => setCheckIn(e.target.value)} />
            </div>
            {activeBrand.archetype === 'ROOM_NIGHT' ? (
              <div>
                <label className="block text-xs font-medium text-zinc-600 mb-1">Ngày trả phòng</label>
                <Input type="date" value={checkOut} onChange={(e) => setCheckOut(e.target.value)} />
              </div>
            ) : (
              <div>
                <label className="block text-xs font-medium text-zinc-600 mb-1">Khung giờ</label>
                <Select value={timeSlot} onChange={(e) => setTimeSlot(e.target.value)}>
                  {(activeBrand.slots || ['10:00', '14:00', '16:00']).map((s) => (
                    <option key={s} value={s}>{s}</option>
                  ))}
                </Select>
              </div>
            )}
            <div>
              <label className="block text-xs font-medium text-zinc-600 mb-1">Số khách</label>
              <Input type="number" min={1} max={12} value={guests} onChange={(e) => setGuests(Number(e.target.value || 1))} />
            </div>
            <Button onClick={() => runCheck()} disabled={checking}>
              {checking ? 'Đang kiểm tra...' : 'Kiểm tra ngay'}
            </Button>
          </div>

          {availResult && (
            <div
              className={`rounded-lg border p-4 ${
                availResult.available ? 'border-emerald-200 bg-emerald-50/50' : 'border-amber-200 bg-amber-50/70'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  {availResult.available ? (
                    <CheckCircle2 className="w-5 h-5 text-emerald-600" />
                  ) : (
                    <AlertTriangle className="w-5 h-5 text-amber-600" />
                  )}
                  <span className="font-semibold text-sm text-zinc-950">
                    {availResult.available
                      ? `Còn trống ${availResult.remaining}/${availResult.totalStock} suất cho ${availResult.skuCode} — ${availResult.skuName}`
                      : availResult.capacityExceeded
                        ? `Vượt sức chứa (${availResult.guestsCount} khách > tối đa ${availResult.maxGuests} khách của ${availResult.skuCode})`
                        : `Đã hết chỗ ${availResult.skuCode} vào lịch ${formatDateVi(availResult.checkInDate)}`}
                  </span>
                </div>
                <div className="text-right">
                  <div className="text-xs text-zinc-500">Tổng dự kiến</div>
                  <div className="text-lg font-bold tabular-nums text-zinc-950">
                    {formatVnd(availResult.totalAmountVnd)}
                  </div>
                </div>
              </div>

              <div className="mt-2 flex flex-wrap gap-4 text-xs text-zinc-700">
                <span>Đơn giá: <strong>{formatVnd(availResult.unitPriceVnd)}</strong></span>
                {availResult.archetype === 'ROOM_NIGHT' && (
                  <span>Số đêm: <strong>{availResult.nightsOrUnits} đêm</strong></span>
                )}
                {availResult.weekendSurchargeVnd > 0 && (
                  <span className="text-amber-800 font-medium">
                    Phụ thu cuối tuần ({availResult.weekendNights} đêm T6/T7 × 15%): +{formatVnd(availResult.weekendSurchargeVnd)}
                  </span>
                )}
                <span className="flex items-center gap-1">
                  <Users className="w-3.5 h-3.5" /> {availResult.guestsCount} khách (tối đa {availResult.maxGuests})
                </span>
              </div>

              {!availResult.available && availResult.alternatives?.length > 0 && (
                <div className="mt-3 pt-3 border-t border-amber-200/70">
                  <div className="text-xs font-semibold text-zinc-800 mb-2">Gợi ý lựa chọn còn trống thay thế:</div>
                  <div className="flex flex-wrap gap-2">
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
                        {alt.code} — {alt.name} ({formatVnd(alt.totalAmountVnd)} • còn {alt.remaining})
                      </Button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
