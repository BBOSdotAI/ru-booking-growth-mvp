import React, { useState } from 'react';
import {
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
  revenueLifecycle = null,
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
    <div className="space-y-4">
      {/* Compact Single-Row Workspace Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-baseline gap-2.5">
          <h1 className="font-display text-lg font-semibold tracking-tight text-[#14161a]">
            Đối soát Doanh thu &amp; UTM Attribution
          </h1>
          <span className="text-xs text-[#5c616b]">
            · Chỉ tính đơn Đã chốt / Dời lịch / Check-in; đơn huỷ tự hoàn kho
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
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

      {/* Unified 4-Metric Financial Hairline Bar */}
      <div className="sc-surface rounded-xl bg-white overflow-hidden grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 sm:divide-x divide-[#e5e3dc]">
        <div className="p-4 sm:p-5 bg-[#faf9f6]">
          <div className="text-[11px] font-medium uppercase tracking-[0.06em] text-[#5c616b]">
            Doanh thu chắc chắn đã chốt
          </div>
          <div className="font-editorial text-2xl sm:text-[28px] font-medium tabular-nums text-[#14161a] mt-1">
            {formatPriceSmart(kpis?.confirmedRevenueVnd || 0)}
          </div>
          <div className="font-mono text-[11px] text-[#5c616b] mt-1 tabular-nums">
            {formatVnd(kpis?.confirmedRevenueVnd || 0)} · {confirmedCount} lịch hợp lệ
          </div>
        </div>

        <div className="p-4 sm:p-5">
          <div className="text-[11px] font-medium uppercase tracking-[0.06em] text-[#5c616b]">
            Đã thu cọc VietQR
          </div>
          <div className="font-mono text-2xl font-semibold tabular-nums text-[#087868] mt-1.5">
            {formatVnd(kpis?.totalDepositPaidVnd || 0)}
          </div>
          <div className="text-[11px] text-[#5c616b] mt-1">
            {depositCount} giao dịch đã khớp cọc
          </div>
        </div>

        <div className="p-4 sm:p-5">
          <div className="text-[11px] font-medium uppercase tracking-[0.06em] text-[#5c616b]">
            Đã Check-in QR tại điểm
          </div>
          <div className="font-mono text-2xl font-semibold tabular-nums text-[#14161a] mt-1.5">
            {checkedInCount} / {confirmedCount}
          </div>
          <div className="text-[11px] text-[#5c616b] mt-1 tabular-nums">
            Giá trị Check-in: {formatPriceSmart(kpis?.checkedInRevenueVnd || 0)}
          </div>
        </div>

        <div className="p-4 sm:p-5">
          <div className="text-[11px] font-medium uppercase tracking-[0.06em] text-[#5c616b]">
            Chờ duyệt / Đã huỷ hoàn kho
          </div>
          <div className="font-mono text-2xl font-semibold tabular-nums mt-1.5">
            <span className="text-[#92400e]">{kpis?.pendingApprovalCount || 0}</span>
            <span className="text-[#858078] mx-1.5">/</span>
            <span className="text-[#b91c1c]">{kpis?.cancelledCount || 0}</span>
          </div>
          <div className="text-[11px] text-[#5c616b] mt-1">
            Đơn huỷ không cộng vào doanh thu chốt
          </div>
        </div>
      </div>

      {/* 4-Stage Revenue Lifecycle Attribution Strip */}
      <div className="sc-surface rounded-xl bg-white overflow-hidden">
        <div className="px-4 py-2 border-b border-[#e5e3dc] bg-[#faf9f6] flex items-center justify-between text-[10px] font-mono uppercase tracking-[0.08em] text-[#5c616b]">
          <span>Chuỗi ghi nhận doanh thu 4 chặng (Báo giá → Giữ chỗ → Đã cọc → Check-in)</span>
          <span>Không ghi nhận ảo từ giá chưa chốt</span>
        </div>
        <div className="grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 sm:divide-x divide-[#e5e3dc]">
          {[
            { label: '1. Đã báo giá (Quoted)', val: revenueLifecycle?.quotedRevenueVnd || 0, hint: 'Giá trị báo giá từ Summary', tone: 'text-[#5c616b]' },
            { label: '2. Đã giữ chỗ (Reserved)', val: revenueLifecycle?.reservedRevenueVnd ?? kpis?.confirmedRevenueVnd ?? 0, hint: 'Đơn xác nhận / giữ suất', tone: 'text-[#14161a]' },
            { label: '3. Đã thu cọc (Deposit Paid)', val: revenueLifecycle?.paidDepositVnd ?? kpis?.totalDepositPaidVnd ?? 0, hint: 'Tiền thực nhận VietQR', tone: 'text-[#2563eb]' },
            { label: '4. Thực nhận Check-in', val: revenueLifecycle?.realizedRevenueVnd ?? kpis?.checkedInRevenueVnd ?? 0, hint: 'Khách đã quét QR đến điểm', tone: 'text-[#087868]' }
          ].map((stage) => (
            <div key={stage.label} className="p-3.5 sm:p-4">
              <div className="text-[11px] font-medium text-[#5c616b]">{stage.label}</div>
              <div className={`font-mono text-lg sm:text-xl font-semibold tabular-nums mt-1 ${stage.tone}`}>
                {formatPriceSmart(stage.val)}
              </div>
              <div className="text-[11px] text-[#858078] mt-0.5">{stage.hint}</div>
            </div>
          ))}
        </div>
      </div>

      {/* Connected 5-Stage Conversion Pipeline */}
      <div className="sc-surface rounded-xl bg-white overflow-hidden">
        <div className="px-4 py-2 border-b border-[#e5e3dc] bg-[#faf9f6] text-[10px] font-mono uppercase tracking-[0.08em] text-[#5c616b]">
          Phễu chuyển đổi từ Link UTM đến Doanh thu Thực
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-5 divide-y sm:divide-y-0 sm:divide-x divide-[#e5e3dc]">
          {funnelStages.map((st) => (
            <div key={st.label} className="px-4 py-3 flex flex-col justify-between">
              <div className="flex items-center justify-between gap-1 text-[11px] text-[#5c616b]">
                <span>{st.label}</span>
                {st.rate && (
                  <span className="rounded-full bg-[#f2f1ec] text-[#2563eb] px-1.5 py-0 font-mono text-[10px] font-medium">
                    {st.rate}
                  </span>
                )}
              </div>
              <div className="font-mono text-xl font-semibold tabular-nums text-[#14161a] mt-1">
                {st.val}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Primary Searchable Attribution Ledger (Prioritized Queue) */}
      <Card className="overflow-hidden">
        <CardHeader className="p-4 border-b border-[#e5e3dc] space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <CardTitle className="text-sm">Sổ cái Đối soát Đơn đặt &amp; Lịch hẹn ({visibleBookings.length})</CardTitle>
              <CardDescription>
                Mỗi đơn đều liên kết về hội thoại gốc, SĐT khách, mã Click UTM và Thẻ QR đối soát.
              </CardDescription>
            </div>
            <div className="relative w-full sm:w-64">
              <Search className="w-3.5 h-3.5 text-[#858078] absolute left-3 top-2.5" />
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

        <CardContent className="p-0">
          {visibleBookings.length === 0 ? (
            <div className="p-10 text-center space-y-2 text-xs text-[#5c616b]">
              <div>Không tìm thấy đơn đặt phù hợp với bộ lọc hiện tại.</div>
              {(statusFilter !== 'ALL' || searchText.trim()) && (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    setStatusFilter('ALL');
                    setSearchText('');
                  }}
                >
                  Xem toàn bộ đơn ({bookings.length})
                </Button>
              )}
            </div>
          ) : (
            <Table flush>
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
                      <TableCell className="font-mono font-semibold text-xs text-[#14161a]">
                        #{b.ref_code}
                      </TableCell>
                      <TableCell className="text-xs">
                        <div className="font-semibold text-[#14161a]">
                          {brandNameMap[b.brand_id] || b.brand_id}
                        </div>
                        <Badge variant={pm.badgeVariant} className="text-[10px] mt-1">
                          {pm.name}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-xs">
                        <div className="font-semibold text-[#14161a]">{b.guest_name}</div>
                        {b.guest_phone && (
                          <div className="font-mono text-[11px] text-[#087868] mt-0.5">{b.guest_phone}</div>
                        )}
                        <div className="text-[#5c616b] mt-0.5">{b.guests_count} khách</div>
                      </TableCell>
                      <TableCell className="text-xs">
                        <div className="font-medium text-[#14161a]">
                          {b.sku_code} — {b.sku_name}
                        </div>
                        <div className="text-[#5c616b] mt-0.5">{formatBookingSchedule(b)}</div>
                        {b.previous_schedule && (
                          <div className="text-[11px] text-[#858078]">
                            Trước đó: <s>{b.previous_schedule}</s>
                          </div>
                        )}
                        {b.cancel_reason && (
                          <div className="text-[11px] text-[#b91c1c]">Lý do huỷ: {b.cancel_reason}</div>
                        )}
                      </TableCell>
                      <TableCell className="text-xs">
                        <div className="font-medium text-[#14161a]">{formatUtmSource(b.utm_source)}</div>
                        <div className="font-mono text-[11px] text-[#858078]">{b.first_click_id || 'direct'}</div>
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
                      <TableCell className="text-right font-mono font-semibold tabular-nums text-xs">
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
          )}
        </CardContent>
      </Card>

      {/* Breakdown by 3 Flows & UTM Sources */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Card className="overflow-hidden">
          <CardHeader className="p-4 border-b border-[#e5e3dc]">
            <CardTitle className="text-sm">Hiệu quả theo 3 Luồng tiếp cận</CardTitle>
            <CardDescription>
              So sánh đóng góp doanh thu từ Khách chủ động, Radar cộng đồng và Chăm lại.
            </CardDescription>
          </CardHeader>
          <CardContent className="p-0">
            {byFlow.length === 0 ? (
              <div className="p-6 text-center text-xs text-[#5c616b]">Chưa có dữ liệu theo luồng.</div>
            ) : (
              <Table flush>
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
                          <div className="w-28 h-1 rounded-full bg-[#f2f1ec] overflow-hidden">
                            <div className="h-full bg-[#2563eb] rounded-full" style={{ width: `${pct}%` }} />
                          </div>
                        </TableCell>
                        <TableCell className="font-mono font-semibold text-[#087868] tabular-nums">
                          {r.confirmed_count}
                        </TableCell>
                        <TableCell className="font-mono text-xs text-[#5c616b] tabular-nums">
                          {r.pending_count} / {r.cancelled_count}
                        </TableCell>
                        <TableCell className="text-right font-mono font-semibold tabular-nums">
                          {formatPriceSmart(r.confirmed_revenue_vnd)}
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>

        <Card className="overflow-hidden">
          <CardHeader className="p-4 border-b border-[#e5e3dc]">
            <CardTitle className="text-sm">Hiệu quả theo Kênh &amp; Chiến dịch UTM</CardTitle>
            <CardDescription>
              Chứng minh từng chiến dịch mang về bao nhiêu lịch đã chốt và doanh thu thực tế.
            </CardDescription>
          </CardHeader>
          <CardContent className="p-0">
            {byUtmSource.length === 0 ? (
              <div className="p-6 text-center text-xs text-[#5c616b]">Chưa có dữ liệu chiến dịch UTM.</div>
            ) : (
              <Table flush>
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
                        <div className="font-semibold text-[#14161a]">{formatUtmSource(r.utm_source)}</div>
                        <div className="font-mono text-[11px] text-[#858078]">{r.utm_campaign}</div>
                      </TableCell>
                      <TableCell className="font-mono font-semibold text-[#087868] tabular-nums">
                        {r.confirmed_count}
                      </TableCell>
                      <TableCell className="font-mono text-xs tabular-nums">{r.checked_in_count}</TableCell>
                      <TableCell className="text-right font-mono font-semibold tabular-nums">
                        {formatPriceSmart(r.confirmed_revenue_vnd)}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
