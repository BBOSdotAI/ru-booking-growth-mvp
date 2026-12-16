import React, { useState } from 'react';
import {
  ArrowRight,
  Download,
  ExternalLink,
  MessageSquare,
  Search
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
  formatPriceSmart,
  formatUtmSource,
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
  const [searchText, setSearchText] = useState('');

  const brandNameMap = Object.fromEntries(brands.map((b) => [b.id, b.shortName]));
  const visibleBookings = bookings.filter((b) => {
    if (statusFilter !== 'ALL' && b.status !== statusFilter) return false;
    if (searchText.trim()) {
      const q = searchText.trim().toLowerCase();
      const hay = `${b.ref_code} ${b.guest_name} ${b.guest_phone || ''} ${b.sku_code} ${b.sku_name} ${b.utm_source || ''}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const totalClicks = Number(kpis?.totalClicks || 0);
  const totalLeads = Number(kpis?.totalLeads || 0);
  const confirmedCount = Number(kpis?.confirmedBookingsCount || 0);
  const depositCount = Number(kpis?.depositPaidCount || 0);
  const checkedInCount = Number(kpis?.checkedInCount || 0);
  const maxFlowRevenue = Math.max(1, ...byFlow.map((r) => Number(r.confirmed_revenue_vnd || 0)));

  const funnelStages = [
    { label: 'Lượt bấm UTM', val: totalClicks, rate: null },
    {
      label: 'Mở hội thoại Bot',
      val: totalLeads,
      rate: totalClicks > 0 ? `${Math.round((totalLeads / totalClicks) * 100)}%` : null
    },
    {
      label: 'Chắc chắn đã chốt',
      val: confirmedCount,
      rate: totalLeads > 0 ? `${Math.round((confirmedCount / totalLeads) * 100)}%` : null
    },
    {
      label: 'Đã thu cọc VietQR',
      val: depositCount,
      rate: confirmedCount > 0 ? `${Math.round((depositCount / confirmedCount) * 100)}%` : null
    },
    {
      label: 'Đã Check-in QR',
      val: checkedInCount,
      rate: confirmedCount > 0 ? `${Math.round((checkedInCount / confirmedCount) * 100)}%` : null
    }
  ];

  return (
    <div className="space-y-6">
      {/* Header & Scope Controls */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl lg:text-[38px] font-bold tracking-tight text-[#0A2540] leading-[1.15] py-0.5">
            Đối soát Doanh thu &amp; UTM Attribution
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Chỉ tính các đơn <strong>Đã chốt / Đã dời lịch / Đã Check-in</strong> vào doanh thu thực tế; đơn huỷ tự hoàn kho và loại trừ khỏi báo cáo.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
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
          <a
            href={apiUrl(
              `/api/export-csv?rep=${encodeURIComponent(repId)}&brand=${scope === 'all' ? 'all' : activeBrand.id}`
            )}
          >
            <Button size="sm" variant="outline">
              <Download className="w-3.5 h-3.5" />
              Xuất CSV
            </Button>
          </a>
        </div>
      </div>

      {/* Conversion Funnel Strip */}
      <Card>
        <CardContent className="p-4 sm:p-5">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-3">
            Phễu chuyển đổi từ Link UTM đến Doanh thu Thực
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
            {funnelStages.map((st, idx) => (
              <div
                key={st.label}
                className="relative rounded-xl border border-slate-200/80 bg-slate-50/70 px-3.5 py-3 flex flex-col justify-between"
              >
                <div className="flex items-center justify-between gap-1 text-[11px] text-slate-500">
                  <span>{st.label}</span>
                  {st.rate && (
                    <Badge variant="info" className="px-1.5 py-0 text-[10px]">
                      {st.rate}
                    </Badge>
                  )}
                </div>
                <div className="font-display text-2xl font-bold tabular-nums text-[#0A2540] mt-1">
                  {st.val}
                </div>
                {idx < funnelStages.length - 1 && (
                  <ArrowRight className="hidden lg:block w-3.5 h-3.5 text-slate-300 absolute -right-2.5 top-1/2 -translate-y-1/2 z-10 bg-white rounded-full" />
                )}
              </div>
            ))}
          </div>
        </CardContent>
      </Card>

      {/* 4 Executive KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="bg-[#0A2540] text-white border-[#0A2540]">
          <CardContent className="p-5">
            <div className="text-xs text-slate-300 font-medium">Doanh thu chắc chắn đã chốt</div>
            <div className="font-display text-2xl font-bold tabular-nums text-white mt-1.5">
              {formatPriceSmart(kpis.confirmedRevenueVnd)}
            </div>
            <div className="text-[11px] text-slate-300 mt-1 tabular-nums">
              {formatVnd(kpis.confirmedRevenueVnd)} từ {confirmedCount} lịch hợp lệ
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-5">
            <div className="text-xs text-slate-500 font-medium">Đã thu cọc VietQR</div>
            <div className="font-display text-2xl font-bold tabular-nums text-emerald-700 mt-1.5">
              {formatVnd(kpis.totalDepositPaidVnd || 0)}
            </div>
            <div className="text-[11px] text-slate-500 mt-1">
              {depositCount} giao dịch đã khớp cọc
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-5">
            <div className="text-xs text-slate-500 font-medium">Đã Check-in QR tại điểm</div>
            <div className="font-display text-2xl font-bold tabular-nums text-[#0A2540] mt-1.5">
              {checkedInCount} / {confirmedCount}
            </div>
            <div className="text-[11px] text-slate-500 mt-1">
              Giá trị Check-in: {formatPriceSmart(kpis.checkedInRevenueVnd || 0)}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-5">
            <div className="text-xs text-slate-500 font-medium">Chờ duyệt / Đã huỷ hoàn kho</div>
            <div className="font-display text-2xl font-bold tabular-nums mt-1.5">
              <span className="text-amber-600">{kpis.pendingApprovalCount}</span>
              <span className="text-slate-300 mx-1.5">/</span>
              <span className="text-red-600">{kpis.cancelledCount}</span>
            </div>
            <div className="text-[11px] text-slate-500 mt-1">
              Đơn huỷ không cộng vào doanh thu chốt
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Breakdown by 3 Flows & UTM Sources */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-sm">Hiệu quả theo 3 Luồng tiếp cận</CardTitle>
            <CardDescription>
              So sánh đóng góp doanh thu từ Khách chủ động, Radar cộng đồng và Chăm lại khách phân vân.
            </CardDescription>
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
                {byFlow.map((r) => {
                  const pct = Math.max(
                    6,
                    Math.round((Number(r.confirmed_revenue_vnd || 0) / maxFlowRevenue) * 100)
                  );
                  return (
                    <TableRow key={r.flow_origin}>
                      <TableCell className="text-xs font-medium space-y-1.5">
                        <div>{FLOW_LABELS[r.flow_origin] || r.flow_origin}</div>
                        <div className="w-32 h-1.5 rounded-full bg-slate-100 overflow-hidden">
                          <div className="h-full bg-sky-600 rounded-full" style={{ width: `${pct}%` }} />
                        </div>
                      </TableCell>
                      <TableCell className="font-semibold text-emerald-700 tabular-nums">
                        {r.confirmed_count}
                      </TableCell>
                      <TableCell className="text-xs text-slate-500 tabular-nums">
                        {r.pending_count} / {r.cancelled_count}
                      </TableCell>
                      <TableCell className="text-right font-semibold tabular-nums">
                        {formatPriceSmart(r.confirmed_revenue_vnd)}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-sm">Hiệu quả theo Kênh &amp; Chiến dịch UTM</CardTitle>
            <CardDescription>
              Chứng minh từng chiến dịch mang về bao nhiêu lịch đã chốt và doanh thu thực tế.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Nguồn / Chiến dịch</TableHead>
                  <TableHead>Đã chốt</TableHead>
                  <TableHead>Check-in</TableHead>
                  <TableHead className="text-right">Giá trị chốt</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {byUtmSource.map((r, idx) => (
                  <TableRow key={idx}>
                    <TableCell className="text-xs">
                      <div className="font-semibold text-[#0A2540]">{formatUtmSource(r.utm_source)}</div>
                      <div className="font-mono text-[11px] text-slate-400">{r.utm_campaign}</div>
                    </TableCell>
                    <TableCell className="font-semibold text-emerald-700 tabular-nums">
                      {r.confirmed_count}
                    </TableCell>
                    <TableCell className="text-xs tabular-nums">{r.checked_in_count}</TableCell>
                    <TableCell className="text-right font-semibold tabular-nums">
                      {formatPriceSmart(r.confirmed_revenue_vnd)}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      </div>

      {/* Full Searchable Attribution Ledger */}
      <Card>
        <CardHeader className="pb-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <CardTitle className="text-sm">Sổ cái Đối soát Đơn đặt &amp; Lịch hẹn ({visibleBookings.length})</CardTitle>
              <CardDescription>
                Mỗi đơn đều liên kết về hội thoại gốc, SĐT khách, mã Click UTM và Thẻ QR đối soát.
              </CardDescription>
            </div>
            <div className="relative w-full sm:w-64">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
              <Input
                value={searchText}
                onChange={(e) => setSearchText(e.target.value)}
                placeholder="Tìm mã đơn, tên khách, SĐT..."
                className="pl-8 h-8 text-xs"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {['ALL', 'CONFIRMED', 'RESCHEDULED', 'CHECKED_IN', 'PENDING_STAFF', 'CANCELLED'].map((st) => (
              <Button
                key={st}
                size="sm"
                variant={statusFilter === st ? 'default' : 'outline'}
                className="h-7 text-[11px] rounded-full"
                onClick={() => setStatusFilter(st)}
              >
                {BOOKING_STATUS_META[st]?.label || st}
              </Button>
            ))}
          </div>
        </CardHeader>

        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Mã Booking</TableHead>
                <TableHead>Thương hiệu / Kênh</TableHead>
                <TableHead>Khách hàng</TableHead>
                <TableHead>SKU &amp; Lịch hẹn</TableHead>
                <TableHead>Nguồn UTM</TableHead>
                <TableHead>Trạng thái &amp; Cọc</TableHead>
                <TableHead className="text-right">Giá trị</TableHead>
                <TableHead className="text-right">Đối soát</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {visibleBookings.map((b) => {
                const st = BOOKING_STATUS_META[b.status] || { label: b.status, variant: 'outline' };
                const pm = PLATFORM_META[b.platform] || PLATFORM_META.telegram;
                return (
                  <TableRow key={b.ref_code} className={b.status === 'CANCELLED' ? 'opacity-60' : ''}>
                    <TableCell className="font-mono font-semibold text-xs text-[#0A2540]">
                      #{b.ref_code}
                    </TableCell>
                    <TableCell className="text-xs">
                      <div className="font-semibold text-[#0A2540]">
                        {brandNameMap[b.brand_id] || b.brand_id}
                      </div>
                      <Badge variant={pm.badgeVariant} className="text-[10px] mt-1">
                        {pm.name}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-xs">
                      <div className="font-semibold text-[#0A2540]">{b.guest_name}</div>
                      {b.guest_phone && (
                        <div className="font-mono text-[11px] text-emerald-700 mt-0.5">{b.guest_phone}</div>
                      )}
                      <div className="text-slate-500 mt-0.5">{b.guests_count} khách</div>
                    </TableCell>
                    <TableCell className="text-xs">
                      <div className="font-medium text-[#0A2540]">
                        {b.sku_code} — {b.sku_name}
                      </div>
                      <div className="text-slate-600 mt-0.5">{formatBookingSchedule(b)}</div>
                      {b.previous_schedule && (
                        <div className="text-[11px] text-slate-400">
                          Trước đó: <s>{b.previous_schedule}</s>
                        </div>
                      )}
                      {b.cancel_reason && (
                        <div className="text-[11px] text-red-600">Lý do huỷ: {b.cancel_reason}</div>
                      )}
                    </TableCell>
                    <TableCell className="text-xs">
                      <div className="font-medium text-[#0A2540]">{formatUtmSource(b.utm_source)}</div>
                      <div className="font-mono text-[11px] text-slate-400">{b.first_click_id || 'direct'}</div>
                    </TableCell>
                    <TableCell>
                      <Badge variant={st.variant}>{st.label}</Badge>
                      {b.deposit_status === 'DEPOSIT_PAID' && (
                        <div className="mt-1">
                          <Badge variant="success" className="text-[10px]">
                            Đã cọc {formatVnd(b.deposit_paid_vnd || b.deposit_required_vnd)}
                          </Badge>
                        </div>
                      )}
                      {b.deposit_status === 'AWAITING_DEPOSIT' && b.status !== 'CANCELLED' && (
                        <div className="mt-1">
                          <Badge variant="warning" className="text-[10px]">
                            Chờ cọc {formatVnd(b.deposit_required_vnd)}
                          </Badge>
                        </div>
                      )}
                    </TableCell>
                    <TableCell className="text-right font-semibold tabular-nums text-xs">
                      {b.status === 'CANCELLED' ? (
                        <s>{formatPriceSmart(b.total_amount_vnd)}</s>
                      ) : (
                        formatPriceSmart(b.total_amount_vnd)
                      )}
                    </TableCell>
                    <TableCell className="text-right">
                      <div className="flex justify-end gap-1.5">
                        <Button
                          size="sm"
                          variant="ghost"
                          className="h-7 px-2 text-xs"
                          onClick={() => onOpenLeadThread(b.lead_id, b.brand_id)}
                        >
                          <MessageSquare className="w-3 h-3" /> Chat
                        </Button>
                        <a href={apiUrl(`/voucher/${b.ref_code}`)} target="_blank" rel="noreferrer">
                          <Button size="sm" variant="outline" className="h-7 px-2 text-xs">
                            <ExternalLink className="w-3 h-3" /> QR
                          </Button>
                        </a>
                        <a
                          href={apiUrl(`/track/${b.ref_code}?pin=${encodeURIComponent(salesPin)}`)}
                          target="_blank"
                          rel="noreferrer"
                        >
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
