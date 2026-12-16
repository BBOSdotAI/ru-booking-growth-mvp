import React, { useState } from 'react';
import { Download, ExternalLink, Filter } from 'lucide-react';
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow
} from './ui/shadcn.jsx';
import {
  apiUrl,
  BOOKING_STATUS_META,
  FLOW_LABELS,
  formatBookingSchedule,
  formatVnd,
  PLATFORM_META
} from '../lib/format.js';

export default function AttributionTab({
  repId = 'main',
  salesPin = '8888',
  brands,
  activeBrand,
  scope,
  onChangeScope,
  kpis,
  byFlow,
  byUtmSource,
  bookings,
  onOpenLeadThread
}) {
  const [statusFilter, setStatusFilter] = useState('ALL');

  const brandNameMap = Object.fromEntries(brands.map((b) => [b.id, b.shortName]));
  const visibleBookings = bookings.filter((b) => statusFilter === 'ALL' || b.status === statusFilter);

  return (
    <div className="space-y-6">
      {/* Scope Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-zinc-950">
            Đối soát UTM Tracking — "Chắc chắn đã chốt lịch"
          </h2>
          <p className="text-xs text-zinc-500">
            Chỉ tính các đơn <strong>CONFIRMED / RESCHEDULED / CHECKED_IN</strong> vào doanh thu đã chốt. Đơn <code>PENDING_STAFF</code> tách riêng; đơn <code>CANCELLED</code> tự hoàn kho và loại trừ.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button
            size="sm"
            variant={scope === 'brand' ? 'default' : 'outline'}
            onClick={() => onChangeScope('brand')}
          >
            Chỉ {activeBrand.shortName}
          </Button>
          <Button
            size="sm"
            variant={scope === 'all' ? 'default' : 'outline'}
            onClick={() => onChangeScope('all')}
          >
            Tổng hợp tất cả ngành
          </Button>
          <a href={apiUrl(`/api/export-csv?rep=${encodeURIComponent(repId)}&brand=${scope === 'all' ? 'all' : activeBrand.id}`)}>
            <Button size="sm" variant="outline">
              <Download className="w-3.5 h-3.5" />
              Xuất CSV
            </Button>
          </a>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-7 gap-3">
        <Card>
          <CardContent className="p-4">
            <div className="text-xs text-zinc-500">Tổng Click UTM</div>
            <div className="text-2xl font-bold mt-1 tabular-nums">{kpis.totalClicks}</div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <div className="text-xs text-zinc-500">Tổng Hội thoại</div>
            <div className="text-2xl font-bold mt-1 tabular-nums">{kpis.totalLeads}</div>
          </CardContent>
        </Card>
        <Card className="border-emerald-200 bg-emerald-50/40">
          <CardContent className="p-4">
            <div className="text-xs text-emerald-700 font-medium">Chắc chắn đã chốt lịch</div>
            <div className="text-2xl font-bold mt-1 tabular-nums text-emerald-800">{kpis.confirmedBookingsCount}</div>
          </CardContent>
        </Card>
        <Card className="border-indigo-200 bg-indigo-50/40">
          <CardContent className="p-4">
            <div className="text-xs text-indigo-700 font-medium">Đã thu cọc VietQR</div>
            <div className="text-2xl font-bold mt-1 tabular-nums text-indigo-800">{kpis.depositPaidCount || 0}</div>
            <div className="text-[11px] text-indigo-600 tabular-nums mt-0.5">{formatVnd(kpis.totalDepositPaidVnd || 0)}</div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <div className="text-xs text-zinc-500">Đã Check-in QR</div>
            <div className="text-2xl font-bold mt-1 tabular-nums">{kpis.checkedInCount}</div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <div className="text-xs text-zinc-500">Chờ duyệt / Đã huỷ</div>
            <div className="text-lg font-bold mt-1 tabular-nums">
              <span className="text-amber-700">{kpis.pendingApprovalCount}</span>
              {' / '}
              <span className="text-red-600">{kpis.cancelledCount}</span>
            </div>
          </CardContent>
        </Card>
        <Card className="border-zinc-900 bg-zinc-900 text-white">
          <CardContent className="p-4">
            <div className="text-xs text-zinc-300">Doanh thu chốt theo UTM</div>
            <div className="text-lg font-bold mt-1 tabular-nums">{formatVnd(kpis.confirmedRevenueVnd)}</div>
          </CardContent>
        </Card>
      </div>

      {/* Breakdown by 3 Flows & UTM Source */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-sm">Hiệu quả theo 3 Luồng tiếp cận</CardTitle>
            <CardDescription>Đo chính xác đơn chốt đến từ Khách chủ động, Radar tìm khách, hay Chăm lại khách phân vân.</CardDescription>
          </CardHeader>
          <CardContent>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Luồng</TableHead>
                  <TableHead>Đã chốt</TableHead>
                  <TableHead>Chờ / Huỷ</TableHead>
                  <TableHead className="text-right">Giá trị chốt</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {byFlow.map((r) => (
                  <TableRow key={r.flow_origin}>
                    <TableCell className="text-xs font-medium">{FLOW_LABELS[r.flow_origin] || r.flow_origin}</TableCell>
                    <TableCell className="font-semibold text-emerald-700">{r.confirmed_count}</TableCell>
                    <TableCell className="text-xs text-zinc-500">{r.pending_count} / {r.cancelled_count}</TableCell>
                    <TableCell className="text-right font-semibold tabular-nums">{formatVnd(r.confirmed_revenue_vnd)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-sm">Hiệu quả theo Nguồn & Chiến dịch UTM</CardTitle>
            <CardDescription>Chứng minh từng đồng ngân sách / bài đăng mang về bao nhiêu lịch đã chốt.</CardDescription>
          </CardHeader>
          <CardContent>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>utm_source / campaign</TableHead>
                  <TableHead>Đã chốt</TableHead>
                  <TableHead>Check-in</TableHead>
                  <TableHead className="text-right">Giá trị chốt</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {byUtmSource.map((r, idx) => (
                  <TableRow key={idx}>
                    <TableCell className="text-xs">
                      <div className="font-semibold text-zinc-900">{r.utm_source}</div>
                      <div className="font-mono text-[11px] text-zinc-500">{r.utm_campaign}</div>
                    </TableCell>
                    <TableCell className="font-semibold text-emerald-700">{r.confirmed_count}</TableCell>
                    <TableCell className="text-xs">{r.checked_in_count}</TableCell>
                    <TableCell className="text-right font-semibold tabular-nums">{formatVnd(r.confirmed_revenue_vnd)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      </div>

      {/* Full Booking & Attribution Ledger */}
      <Card>
        <CardHeader className="pb-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <CardTitle className="text-sm">Sổ cái Đối soát Booking & Lịch hẹn ({visibleBookings.length})</CardTitle>
              <CardDescription>Mỗi đơn đều liên kết về hội thoại gốc, mã Click UTM, lịch cũ (nếu dời) và thẻ QR đối soát.</CardDescription>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <Filter className="w-3.5 h-3.5 text-zinc-500" />
              {['ALL', 'CONFIRMED', 'RESCHEDULED', 'CHECKED_IN', 'PENDING_STAFF', 'CANCELLED'].map((st) => (
                <Button
                  key={st}
                  size="sm"
                  variant={statusFilter === st ? 'default' : 'outline'}
                  className="h-7 text-[11px]"
                  onClick={() => setStatusFilter(st)}
                >
                  {st === 'ALL' ? 'Tất cả' : st}
                </Button>
              ))}
            </div>
          </div>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Mã Booking</TableHead>
                <TableHead>Thương hiệu / Kênh</TableHead>
                <TableHead>Khách hàng</TableHead>
                <TableHead>SKU & Lịch hẹn</TableHead>
                <TableHead>Nguồn UTM & Click ID</TableHead>
                <TableHead>Trạng thái</TableHead>
                <TableHead className="text-right">Giá trị</TableHead>
                <TableHead className="text-right">Đối soát</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {visibleBookings.map((b) => {
                const st = BOOKING_STATUS_META[b.status] || { label: b.status, variant: 'outline' };
                const pm = PLATFORM_META[b.platform] || PLATFORM_META.telegram;
                return (
                  <TableRow key={b.ref_code} className={b.status === 'CANCELLED' ? 'opacity-65' : ''}>
                    <TableCell className="font-mono font-semibold text-xs">#{b.ref_code}</TableCell>
                    <TableCell className="text-xs">
                      <div className="font-medium text-zinc-900">{brandNameMap[b.brand_id] || b.brand_id}</div>
                      <Badge variant={pm.badgeVariant} className="text-[10px] mt-0.5">{pm.name}</Badge>
                    </TableCell>
                    <TableCell className="text-xs">
                      <div className="font-medium">{b.guest_name}</div>
                      {b.guest_phone && (
                        <div className="font-mono text-[11px] text-emerald-700">{b.guest_phone}</div>
                      )}
                      <div className="text-zinc-500">{b.guests_count} khách</div>
                    </TableCell>
                    <TableCell className="text-xs">
                      <div className="font-medium">{b.sku_code} — {b.sku_name}</div>
                      <div className="text-zinc-600">{formatBookingSchedule(b)}</div>
                      {b.previous_schedule && (
                        <div className="text-[11px] text-zinc-400">Trước đó: <s>{b.previous_schedule}</s></div>
                      )}
                      {b.cancel_reason && (
                        <div className="text-[11px] text-red-600">Lý do huỷ: {b.cancel_reason}</div>
                      )}
                    </TableCell>
                    <TableCell className="text-xs">
                      <div className="font-medium">{b.utm_source} ({b.flow_origin})</div>
                      <div className="font-mono text-[11px] text-zinc-500">{b.first_click_id || 'direct'}</div>
                    </TableCell>
                    <TableCell>
                      <Badge variant={st.variant}>{st.label}</Badge>
                      {b.deposit_status === 'DEPOSIT_PAID' && (
                        <div className="mt-1">
                          <Badge variant="success" className="text-[10px]">
                            💸 Đã cọc {formatVnd(b.deposit_paid_vnd || b.deposit_required_vnd)}
                          </Badge>
                        </div>
                      )}
                      {b.deposit_status === 'AWAITING_DEPOSIT' && b.status !== 'CANCELLED' && (
                        <div className="mt-1">
                          <Badge variant="warning" className="text-[10px]">
                            ⏳ Chờ cọc {formatVnd(b.deposit_required_vnd)}
                          </Badge>
                        </div>
                      )}
                    </TableCell>
                    <TableCell className="text-right font-semibold tabular-nums text-xs">
                      {b.status === 'CANCELLED' ? <s>{formatVnd(b.total_amount_vnd)}</s> : formatVnd(b.total_amount_vnd)}
                    </TableCell>
                    <TableCell className="text-right">
                      <div className="flex justify-end gap-1.5">
                        <Button
                          size="sm"
                          variant="ghost"
                          className="h-7 px-2 text-xs"
                          onClick={() => onOpenLeadThread(b.lead_id, b.brand_id)}
                        >
                          Chat
                        </Button>
                        <a href={apiUrl(`/voucher/${b.ref_code}`)} target="_blank" rel="noreferrer">
                          <Button size="sm" variant="outline" className="h-7 px-2 text-xs">
                            <ExternalLink className="w-3 h-3" /> QR
                          </Button>
                        </a>
                        <a href={apiUrl(`/track/${b.ref_code}?pin=${encodeURIComponent(salesPin)}`)} target="_blank" rel="noreferrer">
                          <Button size="sm" variant="secondary" className="h-7 px-2 text-xs">
                            Lễ tân
                          </Button>
                        </a>
                      </div>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  );
}
