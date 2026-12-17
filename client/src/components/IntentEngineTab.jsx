import React, { useEffect, useState } from 'react';
import {
  Activity,
  Bot,
  Cpu,
  Globe2,
  Play,
  Plus,
  RotateCcw,
  ShieldBan,
  Sparkles,
  Trash2,
  Zap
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
import { apiUrl, formatPriceSmart, renderRichText } from '../lib/format.js';

const TIER_BADGE_META = {
  BE_KEYWORD: { label: 'BE Keyword · 0 token', variant: 'success' },
  BE_LEARNED: { label: 'BE Tự học · 0 token', variant: 'success' },
  BE_NOISE_FILTER: { label: 'BE Chặn tin rác · 0 token', variant: 'warning' },
  AI_DISTILLED: { label: 'AI Backup → Đã dạy BE', variant: 'violet' },
  AI_BACKUP: { label: 'AI Backup', variant: 'info' }
};

const INTENT_LABELS = {
  RECOMMEND_SKU: 'Tư vấn gói / SKU',
  FAQ_TOPIC: 'Trả lời FAQ cố định',
  MENU_OVERVIEW: 'Xem bảng giá',
  HANDOFF_STAFF: 'Chuyển chuyên viên 1-1',
  RADAR_BUYER_SIGNAL: 'Tín hiệu mua (Radar)',
  RADAR_NOISE_BLOCK: 'Chặn spam / tuyển dụng'
};

const TARGET_TAG_OPTIONS = [
  { value: 'SUITE_LUXURY', label: 'Hạng sang / Suite / Villa (SUITE_LUXURY)' },
  { value: 'COUPLE_PACKAGE', label: 'Gói cặp đôi / Kỷ niệm (COUPLE_PACKAGE)' },
  { value: 'FAMILY_GROUP', label: 'Gia đình / Nhóm đông (FAMILY_GROUP)' },
  { value: 'BUDGET_STANDARD', label: 'Phổ thông / Tiết kiệm (BUDGET_STANDARD)' },
  { value: 'FACIAL_CARE', label: 'Chăm sóc da mặt (FACIAL_CARE)' },
  { value: 'BODY_MASSAGE', label: 'Massage toàn thân (BODY_MASSAGE)' },
  { value: 'QUICK_NECK_SHOULDER', label: 'Thư giãn nhanh cổ vai (QUICK_NECK_SHOULDER)' },
  { value: 'PRIVATE_OFFICE', label: 'Văn phòng riêng (PRIVATE_OFFICE)' },
  { value: 'RETAIL_SHOP', label: 'Mặt bằng kinh doanh (RETAIL_SHOP)' },
  { value: 'ADDRESS_HOTLINE', label: 'FAQ: Địa chỉ & Hotline' },
  { value: 'PARKING', label: 'FAQ: Chỗ đậu xe' },
  { value: 'CHECKIN_HOURS', label: 'FAQ: Giờ mở cửa / Nhận phòng' },
  { value: 'CHILDREN_POLICY', label: 'FAQ: Chính sách trẻ em' },
  { value: 'DEPOSIT_POLICY', label: 'FAQ: Chính sách đặt cọc VietQR' },
  { value: 'VENDOR_SPAM_NOISE', label: 'Chặn spam quảng cáo / tuyển dụng' }
];

export default function IntentEngineTab({
  repId = 'main',
  salesPin = '8888',
  realtimeTick = 0,
  activeBrand,
  onReloadOverview
}) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [ruleFilter, setRuleFilter] = useState('ALL');
  const [testMode, setTestMode] = useState('sandbox'); // 'sandbox' | 'radar'
  const [testText, setTestText] = useState(
    'Cuối tuần dẫn nóc nhà đi trốn phố tìm phòng có bồn tắm nằm chill chill tầm 2 củ rưỡi'
  );
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState(null);

  const [showAddRule, setShowAddRule] = useState(false);
  const [ruleForm, setRuleForm] = useState({
    scopeType: 'industry',
    scopeValue: activeBrand?.archetype || 'ROOM_NIGHT',
    intentType: 'RECOMMEND_SKU',
    keywords: '',
    targetValue: 'SUITE_LUXURY',
    guestsHint: 2
  });
  const [savingRule, setSavingRule] = useState(false);
  const [noticeMsg, setNoticeMsg] = useState('');

  async function fetchEngineData() {
    try {
      const res = await fetch(apiUrl('/api/intent-engine?brand=all'));
      const json = await res.json();
      if (json.ok) setData(json);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    fetchEngineData();
  }, [realtimeTick]);

  useEffect(() => {
    if (activeBrand?.archetype) {
      setRuleForm((f) => ({ ...f, scopeValue: activeBrand.archetype }));
    }
  }, [activeBrand?.archetype]);

  async function runSandboxTest(overrideText, overrideMode) {
    const query = (overrideText ?? testText).trim();
    const ctxMode = overrideMode || testMode;
    if (!query) return;
    setTesting(true);
    setNoticeMsg('');
    try {
      const res = await fetch(apiUrl('/api/intent-engine/test'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          repId,
          brandId: activeBrand?.id || 'still_saigon',
          text: query,
          channelContext: ctxMode
        })
      });
      const json = await res.json();
      if (json.ok) {
        setTestResult(json);
        setData({ summary: json.summary, rules: json.rules, recentLogs: json.recentLogs });
        if (onReloadOverview) onReloadOverview();
      } else {
        setNoticeMsg(json.error || 'Không kiểm thử được câu này');
      }
    } finally {
      setTesting(false);
    }
  }

  async function handleCreateRule(e) {
    e.preventDefault();
    if (!ruleForm.keywords.trim()) return;
    setSavingRule(true);
    setNoticeMsg('');
    try {
      const res = await fetch(apiUrl('/api/intent-engine/rules'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(ruleForm)
      });
      const json = await res.json();
      if (json.ok) {
        setShowAddRule(false);
        setRuleForm((f) => ({ ...f, keywords: '' }));
        setData({ summary: json.summary, rules: json.rules, recentLogs: json.recentLogs });
        setNoticeMsg('Đã nạp quy tắc keyword mới vào Backend (0 token).');
        if (onReloadOverview) onReloadOverview();
      } else {
        setNoticeMsg(json.error || 'Không thêm được quy tắc');
      }
    } finally {
      setSavingRule(false);
    }
  }

  async function handleRuleAction(ruleId, action, archetype = '') {
    const res = await fetch(apiUrl(`/api/intent-engine/rules/${ruleId}/toggle`), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action, archetype })
    });
    const json = await res.json();
    if (json.ok) {
      setData({ summary: json.summary, rules: json.rules, recentLogs: json.recentLogs });
      if (action === 'promote_industry') {
        setNoticeMsg(`Đã mở rộng quy tắc #${ruleId} ra toàn ngành (${archetype}) — hiệu ứng mạng lưới.`);
      }
      if (onReloadOverview) onReloadOverview();
    }
  }

  async function handleDeleteRule(ruleId) {
    if (!window.confirm(`Xoá quy tắc BE #${ruleId}?`)) return;
    let pinToUse = salesPin;
    const sendDel = (pin) =>
      fetch(apiUrl(`/api/intent-engine/rules/${ruleId}`), {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json', 'X-Sales-Pin': pin },
        body: JSON.stringify({ pin })
      });
    let res = await sendDel(pinToUse);
    if (res.status === 403) {
      const entered = window.prompt('Nhập mã PIN Sales (mặc định 8888):', salesPin);
      if (!entered) return;
      pinToUse = entered.trim();
      res = await sendDel(pinToUse);
    }
    const json = await res.json();
    if (json.ok) {
      setData({ summary: json.summary, rules: json.rules, recentLogs: json.recentLogs });
      if (onReloadOverview) onReloadOverview();
    } else {
      setNoticeMsg(json.error || 'Không xoá được quy tắc');
    }
  }

  if (loading && !data) {
    return (
      <div className="py-12 text-center text-sm text-slate-500">
        Đang tải Bộ lọc Keyword BE &amp; Tự học AI...
      </div>
    );
  }

  const summary = data?.summary || {
    totalTurns: 0,
    beZeroTokenCount: 0,
    beHitRatePct: 100,
    learnedRulesCount: 0,
    seedRulesCount: 0,
    noiseBlockedCount: 0,
    totalTokensSaved: 0
  };
  const rules = data?.rules || [];
  const recentLogs = data?.recentLogs || [];

  const filteredRules = rules.filter((r) => {
    if (ruleFilter === 'AI_DISTILLED') return r.source === 'AI_DISTILLED';
    if (ruleFilter === 'SEED') return r.source === 'SEED' || r.source === 'MANUAL';
    if (ruleFilter === 'NOISE') return r.intent_type === 'RADAR_NOISE_BLOCK';
    return true;
  });

  const traceMeta = testResult?.trace
    ? TIER_BADGE_META[testResult.trace.tier] || { label: testResult.trace.tier, variant: 'secondary' }
    : null;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl lg:text-[38px] font-bold tracking-tight text-[#0A2540] leading-[1.15] py-0.5">
            Bộ lọc Keyword BE &amp; Tự học AI
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Kiến trúc 2 tầng tối ưu chi phí: <strong>BE Keyword &amp; Intent</strong> xử lý trước (0 token) → <strong>AI Backup</strong> chỉ chạy ca lạ và tự dạy ngược lại cho BE dùng chung toàn ngành.
          </p>
        </div>
        <Button size="sm" variant="outline" onClick={fetchEngineData}>
          <RotateCcw className="w-3.5 h-3.5" /> Làm mới số liệu
        </Button>
      </div>

      {noticeMsg && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-medium text-emerald-800 flex items-center justify-between gap-2">
          <span>{noticeMsg}</span>
          <button type="button" className="underline cursor-pointer" onClick={() => setNoticeMsg('')}>
            Đóng
          </button>
        </div>
      )}

      {/* 4 Telemetry KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="bg-[#0A2540] text-white border-[#0A2540]">
          <CardContent className="p-5">
            <div className="text-xs text-slate-300 font-medium">Tỉ lệ BE tự xử lý (0 Token AI)</div>
            <div className="font-display text-3xl font-bold tabular-nums text-white mt-1.5">
              {summary.beHitRatePct}%
            </div>
            <div className="text-[11px] text-slate-300 mt-1 tabular-nums">
              {summary.beZeroTokenCount} / {summary.totalTurns} lượt chat &amp; radar xử lý tại Backend
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-5">
            <div className="text-xs text-slate-500 font-medium">Quy tắc BE đã học từ AI</div>
            <div className="font-display text-3xl font-bold tabular-nums text-violet-700 mt-1.5">
              {summary.learnedRulesCount}
            </div>
            <div className="text-[11px] text-slate-500 mt-1">
              +{summary.seedRulesCount} quy tắc gốc chia sẻ theo ngành
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-5">
            <div className="text-xs text-slate-500 font-medium">Token AI đã tiết kiệm</div>
            <div className="font-display text-3xl font-bold tabular-nums text-emerald-700 mt-1.5">
              {Number(summary.totalTokensSaved || 0).toLocaleString('vi-VN')}
            </div>
            <div className="text-[11px] text-slate-500 mt-1">
              Phản hồi tầng BE trung bình &lt; 3ms
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-5">
            <div className="text-xs text-slate-500 font-medium">Tin rác Group bị BE chặn sớm</div>
            <div className="font-display text-3xl font-bold tabular-nums text-amber-600 mt-1.5">
              {summary.noiseBlockedCount}
            </div>
            <div className="text-[11px] text-slate-500 mt-1">
              Chặn tuyển dụng &amp; spam quảng cáo trước khi gọi AI
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Live 2-Step Flywheel Sandbox */}
      <Card>
        <CardHeader className="pb-4 border-b border-slate-100">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <CardTitle className="text-base flex items-center gap-2">
                <Cpu className="w-4 h-4 text-sky-600" />
                Phòng Thử Tiến Hoá BE ← AI (Kiểm chứng 0 Token trực tiếp)
              </CardTitle>
              <CardDescription>
                Gửi câu tiếng Việt nhiều tiếng lóng cho <strong>{activeBrand?.name}</strong>: lần 1 AI dự phòng giải mã &amp; dạy quy tắc mới cho BE → bấm thử lại lần 2 để thấy BE tự bắt dính 0 token.
              </CardDescription>
            </div>
            <div className="inline-flex rounded-xl border border-slate-200 bg-slate-50 p-1 gap-1">
              <button
                type="button"
                onClick={() => setTestMode('sandbox')}
                className={`rounded-lg px-3 py-1.5 text-xs font-medium cursor-pointer ${
                  testMode === 'sandbox' ? 'bg-[#0A2540] text-white' : 'text-slate-600'
                }`}
              >
                Khách hỏi Bot
              </button>
              <button
                type="button"
                onClick={() => setTestMode('radar')}
                className={`rounded-lg px-3 py-1.5 text-xs font-medium cursor-pointer ${
                  testMode === 'radar' ? 'bg-[#0A2540] text-white' : 'text-slate-600'
                }`}
              >
                Lọc tin Group (Radar)
              </button>
            </div>
          </div>
        </CardHeader>

        <CardContent className="p-5 grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Left: Presets + Input */}
          <div className="lg:col-span-6 space-y-3.5">
            <div className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              3 Kịch bản mẫu chứng minh vòng lặp tiết kiệm token
            </div>
            <div className="flex flex-wrap gap-2">
              <Button
                size="sm"
                variant="outline"
                onClick={() => {
                  const txt = 'Cuối tuần dẫn nóc nhà đi trốn phố tìm phòng có bồn tắm nằm chill chill tầm 2 củ rưỡi';
                  setTestMode('sandbox');
                  setTestText(txt);
                  runSandboxTest(txt, 'sandbox');
                }}
              >
                <Sparkles className="w-3.5 h-3.5 text-violet-600" />
                1. Câu lạ / Tiếng lóng (AI dạy BE)
              </Button>
              <Button
                size="sm"
                variant="outline"
                onClick={() => {
                  const txt = 'Cho hỏi khách sạn ở đâu và có hầm đậu xe ô tô không?';
                  setTestMode('sandbox');
                  setTestText(txt);
                  runSandboxTest(txt, 'sandbox');
                }}
              >
                <Zap className="w-3.5 h-3.5 text-emerald-600" />
                2. BE bắt keyword FAQ (0 token)
              </Button>
              <Button
                size="sm"
                variant="outline"
                onClick={() => {
                  const txt = 'Bên mình chuyên cung cấp sỉ khăn bông khách sạn và tuyển gấp 5 nhân viên tạp vụ Q1';
                  setTestMode('radar');
                  setTestText(txt);
                  runSandboxTest(txt, 'radar');
                }}
              >
                <ShieldBan className="w-3.5 h-3.5 text-amber-600" />
                3. BE chặn tin rác Radar (0 token)
              </Button>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                runSandboxTest();
              }}
              className="space-y-3"
            >
              <textarea
                rows={3}
                value={testText}
                onChange={(e) => setTestText(e.target.value)}
                placeholder="Nhập câu hỏi khách hàng hoặc nội dung bài đăng trong group..."
                className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-[#0A2540] focus:outline-none focus:ring-2 focus:ring-sky-500/35 focus:border-sky-400"
              />
              <Button type="submit" className="w-full" disabled={testing || !testText.trim()}>
                <Play className="w-4 h-4" />
                {testing
                  ? 'Đang phân luồng qua Tầng 1 BE & Tầng 2 AI...'
                  : 'Chạy phân luồng 2 tầng ngay'}
              </Button>
            </form>
          </div>

          {/* Right: Live Routing Trace */}
          <div className="lg:col-span-6">
            {!testResult ? (
              <div className="rounded-2xl border border-dashed border-slate-300 bg-slate-50/70 p-8 text-center text-xs text-slate-500 space-y-2">
                <Bot className="w-6 h-6 text-slate-400 mx-auto" />
                <div>
                  Bấm 1 trong 3 kịch bản mẫu bên trái hoặc tự nhập câu mới để quan sát BE Keyword vs AI Backup hoạt động theo thời gian thực.
                </div>
              </div>
            ) : (
              <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 space-y-3 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {traceMeta && <Badge variant={traceMeta.variant}>{traceMeta.label}</Badge>}
                    <Badge variant="outline">
                      {INTENT_LABELS[testResult.trace?.detectedIntent] || testResult.trace?.detectedIntent}
                    </Badge>
                  </div>
                  <div className="font-mono text-[11px] text-slate-500">
                    {testResult.trace?.latencyMs}ms ·{' '}
                    {testResult.trace?.tokensEstimated > 0
                      ? `Tốn ~${testResult.trace.tokensEstimated} token AI`
                      : `Tiết kiệm +${testResult.trace?.tokensSaved} token`}
                  </div>
                </div>

                {/* Entities & Distilled Rule */}
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  <div className="rounded-xl bg-white border border-slate-200/80 px-3 py-2">
                    <div className="text-[10px] text-slate-400 uppercase">Ngân sách bắt được</div>
                    <div className="font-semibold text-[#0A2540] mt-0.5 tabular-nums">
                      {testResult.budgetVnd > 0 ? formatPriceSmart(testResult.budgetVnd) : 'Không nêu'}
                    </div>
                  </div>
                  <div className="rounded-xl bg-white border border-slate-200/80 px-3 py-2">
                    <div className="text-[10px] text-slate-400 uppercase">Số khách hiểu được</div>
                    <div className="font-semibold text-[#0A2540] mt-0.5">
                      {testResult.guestsCount > 0 ? `${testResult.guestsCount} khách` : 'Mặc định'}
                    </div>
                  </div>
                  <div className="rounded-xl bg-white border border-slate-200/80 px-3 py-2 col-span-2 sm:col-span-1">
                    <div className="text-[10px] text-slate-400 uppercase">SKU khớp Catalog</div>
                    <div className="font-mono font-semibold text-sky-700 mt-0.5">
                      {testResult.matchedSku?.code || 'FAQ / Lọc rác'}
                    </div>
                  </div>
                </div>

                {testResult.trace?.learnedPhrases?.length > 0 && (
                  <div className="rounded-xl border border-violet-200 bg-violet-50/70 px-3 py-2.5 space-y-1.5">
                    <div className="font-semibold text-violet-900">
                      AI vừa trích xuất &amp; nạp vào BE Rule #{testResult.trace.distilledRuleId}:
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {testResult.trace.learnedPhrases.map((kw) => (
                        <code key={kw} className="rounded bg-white border border-violet-200 px-2 py-0.5 text-[11px] text-violet-800">
                          {kw}
                        </code>
                      ))}
                    </div>
                  </div>
                )}

                {testResult.trace?.matchedPhrase && testResult.trace?.tokensEstimated === 0 && (
                  <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 px-3 py-2 text-emerald-900">
                    Từ khoá khớp tại BE: <code className="font-semibold">{testResult.trace.matchedPhrase}</code>
                  </div>
                )}

                <div className="rounded-xl bg-white border border-slate-200 p-3 text-slate-800 leading-relaxed">
                  {testResult.blockedNoise ? (
                    <span className="font-medium text-amber-800">{testResult.reason}</span>
                  ) : (
                    renderRichText(testResult.reply)
                  )}
                </div>

                {testResult.trace?.tier === 'AI_DISTILLED' && (
                  <Button
                    size="sm"
                    className="w-full bg-emerald-600 hover:bg-emerald-700 text-white"
                    onClick={() => runSandboxTest(testText, testMode)}
                    disabled={testing}
                  >
                    <Zap className="w-3.5 h-3.5" />
                    Thử gửi lại câu này lần 2 (Kiểm chứng BE bắt dính 0 token)
                  </Button>
                )}
              </div>
            )}
          </div>
        </CardContent>
      </Card>

      {/* Rule Registry + Manual Creation */}
      <Card>
        <CardHeader className="pb-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <CardTitle className="text-sm">Từ điển Keyword &amp; Intent của Backend ({filteredRules.length})</CardTitle>
              <CardDescription>
                Mỗi quy tắc gắn theo nhóm ngành (<code>ROOM_NIGHT</code>, <code>TIME_SLOT</code>, <code>VIEWING_APPOINTMENT</code>) giúp toàn mạng lưới cùng thông minh hơn khi có 1 shop gặp câu hỏi mới.
              </CardDescription>
            </div>
            <Button size="sm" onClick={() => setShowAddRule((v) => !v)}>
              <Plus className="w-3.5 h-3.5" /> Thêm quy tắc Keyword
            </Button>
          </div>

          {showAddRule && (
            <form onSubmit={handleCreateRule} className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-3 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block font-medium text-slate-600 mb-1">Phạm vi áp dụng</label>
                  <Select
                    value={ruleForm.scopeType}
                    onChange={(e) => setRuleForm((f) => ({ ...f, scopeType: e.target.value }))}
                  >
                    <option value="industry">Toàn ngành (Network)</option>
                    <option value="global">Tất cả ngành (Global)</option>
                    <option value="brand">Riêng {activeBrand?.shortName}</option>
                  </Select>
                </div>
                <div>
                  <label className="block font-medium text-slate-600 mb-1">Giá trị phạm vi</label>
                  <Input
                    value={
                      ruleForm.scopeType === 'global'
                        ? 'ALL'
                        : ruleForm.scopeType === 'brand'
                          ? activeBrand?.id || ''
                          : ruleForm.scopeValue
                    }
                    onChange={(e) => setRuleForm((f) => ({ ...f, scopeValue: e.target.value }))}
                    disabled={ruleForm.scopeType !== 'industry'}
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-600 mb-1">Loại Intent</label>
                  <Select
                    value={ruleForm.intentType}
                    onChange={(e) => setRuleForm((f) => ({ ...f, intentType: e.target.value }))}
                  >
                    <option value="RECOMMEND_SKU">Tư vấn SKU</option>
                    <option value="FAQ_TOPIC">Trả lời FAQ</option>
                    <option value="RADAR_NOISE_BLOCK">Chặn spam Radar</option>
                  </Select>
                </div>
                <div>
                  <label className="block font-medium text-slate-600 mb-1">Nhãn đích / SKU</label>
                  <Select
                    value={ruleForm.targetValue}
                    onChange={(e) => setRuleForm((f) => ({ ...f, targetValue: e.target.value }))}
                  >
                    {TARGET_TAG_OPTIONS.map((o) => (
                      <option key={o.value} value={o.value}>
                        {o.label}
                      </option>
                    ))}
                  </Select>
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                <Input
                  value={ruleForm.keywords}
                  onChange={(e) => setRuleForm((f) => ({ ...f, keywords: e.target.value }))}
                  placeholder="Nhập các cụm từ khoá cách nhau bằng dấu phẩy (VD: bon tam nam, ban cong rong, chong on)"
                  className="flex-1 min-w-[260px]"
                />
                <Button type="submit" disabled={savingRule}>
                  {savingRule ? 'Đang lưu...' : 'Lưu quy tắc BE'}
                </Button>
              </div>
            </form>
          )}

          <div className="flex flex-wrap gap-1.5">
            {[
              { id: 'ALL', label: `Tất cả (${rules.length})` },
              { id: 'AI_DISTILLED', label: `AI tự học (${rules.filter((r) => r.source === 'AI_DISTILLED').length})` },
              { id: 'SEED', label: 'Từ điển gốc & thủ công' },
              { id: 'NOISE', label: 'Chặn rác Radar' }
            ].map((f) => (
              <Button
                key={f.id}
                size="sm"
                variant={ruleFilter === f.id ? 'default' : 'outline'}
                className="h-7 text-[11px] rounded-full"
                onClick={() => setRuleFilter(f.id)}
              >
                {f.label}
              </Button>
            ))}
          </div>
        </CardHeader>

        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Cụm từ khoá (Không dấu)</TableHead>
                <TableHead>Intent &amp; Nhãn đích</TableHead>
                <TableHead>Phạm vi mạng lưới</TableHead>
                <TableHead>Nguồn</TableHead>
                <TableHead className="text-right">Số lần khớp</TableHead>
                <TableHead className="text-right">Thao tác</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filteredRules.map((r) => (
                <TableRow key={r.id} className={r.status === 'DISABLED' ? 'opacity-50' : ''}>
                  <TableCell>
                    <div className="flex flex-wrap gap-1 max-w-md">
                      {r.keywords.map((kw) => (
                        <code
                          key={kw}
                          className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] text-[#0A2540]"
                        >
                          {kw}
                        </code>
                      ))}
                    </div>
                    {r.sample_utterance && (
                      <div className="text-[11px] text-slate-400 mt-1 truncate max-w-md">
                        Mẫu: “{r.sample_utterance}”
                      </div>
                    )}
                  </TableCell>
                  <TableCell className="text-xs">
                    <div className="font-semibold text-[#0A2540]">
                      {INTENT_LABELS[r.intent_type] || r.intent_type}
                    </div>
                    <div className="font-mono text-[11px] text-slate-500 mt-0.5">
                      {r.target_value || '-'}
                    </div>
                  </TableCell>
                  <TableCell className="text-xs">
                    <Badge variant={r.scope_type === 'industry' ? 'info' : 'outline'}>
                      <Globe2 className="w-3 h-3" />
                      {r.scope_type === 'global'
                        ? 'Toàn hệ thống'
                        : r.scope_type === 'industry'
                          ? `Toàn ngành ${r.scope_value}`
                          : `Riêng ${r.scope_value}`}
                    </Badge>
                  </TableCell>
                  <TableCell>
                    <Badge variant={r.source === 'AI_DISTILLED' ? 'violet' : 'secondary'}>
                      {r.source === 'AI_DISTILLED' ? 'AI dạy BE' : r.source === 'MANUAL' ? 'Thủ công' : 'Từ điển gốc'}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-right font-mono font-semibold text-xs tabular-nums">
                    {r.hit_count}
                  </TableCell>
                  <TableCell className="text-right">
                    <div className="flex justify-end gap-1.5">
                      {r.scope_type === 'brand' && (
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-7 px-2 text-[11px]"
                          onClick={() => handleRuleAction(r.id, 'promote_industry', activeBrand?.archetype)}
                        >
                          Chia sẻ ngành
                        </Button>
                      )}
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-7 px-2 text-[11px]"
                        onClick={() => handleRuleAction(r.id, 'toggle')}
                      >
                        {r.status === 'ACTIVE' ? 'Tạm tắt' : 'Bật lại'}
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        className="h-7 px-2 text-red-600 hover:bg-red-50"
                        onClick={() => handleDeleteRule(r.id)}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      {/* Telemetry Logs */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-sm flex items-center gap-2">
            <Activity className="w-4 h-4 text-emerald-600" />
            Nhật ký Phân luồng Gần đây ({recentLogs.length})
          </CardTitle>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Tầng xử lý</TableHead>
                <TableHead>Câu gốc của khách / Group</TableHead>
                <TableHead>Ngữ cảnh / Brand</TableHead>
                <TableHead className="text-right">Độ trễ</TableHead>
                <TableHead className="text-right">Chi phí Token</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {recentLogs.map((log) => {
                const tm = TIER_BADGE_META[log.resolved_tier] || { label: log.resolved_tier, variant: 'outline' };
                return (
                  <TableRow key={log.id}>
                    <TableCell>
                      <Badge variant={tm.variant}>{tm.label}</Badge>
                    </TableCell>
                    <TableCell className="text-xs max-w-md">
                      <div className="font-medium text-[#0A2540] truncate">{log.raw_text}</div>
                      <div className="font-mono text-[10px] text-slate-400 truncate mt-0.5">
                        Chuẩn hoá: {log.normalized_text}
                      </div>
                    </TableCell>
                    <TableCell className="text-xs text-slate-600">
                      <span className="font-mono">{log.brand_id}</span> · {log.channel_context}
                    </TableCell>
                    <TableCell className="text-right font-mono text-xs tabular-nums">
                      {log.latency_ms}ms
                    </TableCell>
                    <TableCell className="text-right font-mono text-xs tabular-nums">
                      {log.tokens_estimated > 0 ? (
                        <span className="text-violet-700">~{log.tokens_estimated} token</span>
                      ) : (
                        <span className="text-emerald-700 font-semibold">0 (Tiết kiệm {log.tokens_saved})</span>
                      )}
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
