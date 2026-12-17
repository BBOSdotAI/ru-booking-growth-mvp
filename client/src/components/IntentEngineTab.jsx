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
  Terminal,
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
import {
  ConversationLabPanel,
  EvalSuitePanel,
  LearningQueuePanel,
  OwnerSettingsPanel
} from './HarnessV2Panels.jsx';

const TIER_BADGE_META = {
  BE_KEYWORD: { label: 'BE Keyword · 0 token', variant: 'success' },
  BE_LEARNED: { label: 'BE Tự học · 0 token', variant: 'success' },
  BE_NOISE_FILTER: { label: 'BE Chặn tin rác · 0 token', variant: 'warning' },
  AI_DISTILLED: { label: 'AI Backup → Đã dạy BE', variant: 'info' },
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
  latestEvalRun = null,
  pendingProposalsCount = 0,
  onReloadOverview
}) {
  const [subTab, setSubTab] = useState('engine'); // 'engine' | 'lab' | 'eval' | 'learning' | 'owner'
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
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
    setLoadError('');
    try {
      const res = await fetch(apiUrl('/api/intent-engine?brand=all'));
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = await res.json();
      if (json.ok) {
        setData(json);
      } else {
        setLoadError(json.error || 'Không tải được dữ liệu Engine');
      }
    } catch (err) {
      setLoadError(err?.message || 'Lỗi kết nối máy chủ Intent Engine');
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
    setLoadError('');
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
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = await res.json();
      if (json.ok) {
        setTestResult(json);
        setData({ summary: json.summary, rules: json.rules, recentLogs: json.recentLogs });
        if (onReloadOverview) onReloadOverview();
      } else {
        setLoadError(json.error || 'Không kiểm thử được câu này');
      }
    } catch (err) {
      setLoadError(err?.message || 'Lỗi kết nối khi chạy kiểm thử 2 tầng');
    } finally {
      setTesting(false);
    }
  }

  async function handleCreateRule(e) {
    e.preventDefault();
    if (!ruleForm.keywords.trim()) return;
    setSavingRule(true);
    setNoticeMsg('');
    setLoadError('');
    try {
      const res = await fetch(apiUrl('/api/intent-engine/rules'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(ruleForm)
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = await res.json();
      if (json.ok) {
        setShowAddRule(false);
        setRuleForm((f) => ({ ...f, keywords: '' }));
        setData({ summary: json.summary, rules: json.rules, recentLogs: json.recentLogs });
        setNoticeMsg('Đã nạp quy tắc keyword mới vào Backend (0 token).');
        if (onReloadOverview) onReloadOverview();
      } else {
        setLoadError(json.error || 'Không thêm được quy tắc');
      }
    } catch (err) {
      setLoadError(err?.message || 'Lỗi khi lưu quy tắc BE');
    } finally {
      setSavingRule(false);
    }
  }

  async function handleRuleAction(ruleId, action, archetype = '') {
    setLoadError('');
    try {
      const res = await fetch(apiUrl(`/api/intent-engine/rules/${ruleId}/toggle`), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, archetype })
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = await res.json();
      if (json.ok) {
        setData({ summary: json.summary, rules: json.rules, recentLogs: json.recentLogs });
        if (action === 'promote_industry') {
          setNoticeMsg(`Đã mở rộng quy tắc #${ruleId} ra toàn ngành (${archetype}) — hiệu ứng mạng lưới.`);
        }
        if (onReloadOverview) onReloadOverview();
      }
    } catch (err) {
      setLoadError(err?.message || 'Không cập nhật được quy tắc');
    }
  }

  async function handleDeleteRule(ruleId) {
    if (!window.confirm(`Xoá quy tắc BE #${ruleId}?`)) return;
    setLoadError('');
    try {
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
        setLoadError(json.error || 'Không xoá được quy tắc');
      }
    } catch (err) {
      setLoadError(err?.message || 'Lỗi khi xoá quy tắc BE');
    }
  }

  if (loading && !data) {
    return (
      <div className="py-12 text-center text-xs text-[#5c616b]">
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
    <div className="space-y-4">
      {/* Compact Single-Row Workspace Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-baseline gap-2.5">
          <h1 className="font-display text-lg font-semibold tracking-tight text-[#14161a]">
            Bộ lọc Keyword BE &amp; Tự học AI
          </h1>
          <span className="text-xs text-[#5c616b]">
            · Tầng 1 BE chạy <strong className="text-[#14161a]">0 token</strong> → Tầng 2 AI backup &amp; dạy ngược quy tắc toàn ngành
          </span>
        </div>
        <Button size="sm" variant="outline" onClick={fetchEngineData}>
          <RotateCcw className="w-3.5 h-3.5" /> Làm mới số liệu
        </Button>
      </div>

      {/* Harness V2 5-Pane Hairline Sub-Tab Switcher (default 'engine' preserves legacy Sandbox 2) */}
      <div className="flex flex-wrap items-center gap-1 rounded-xl border border-[#e5e3dc] bg-white p-1">
        {[
          { id: 'engine', label: '1. Bộ lọc BE & Tự học AI' },
          { id: 'lab', label: '2. Phòng Lab V2 vs V1' },
          { id: 'eval', label: `3. 500 Cases & 8 Regression${latestEvalRun ? ` (${latestEvalRun.pass_rate}%)` : ''}` },
          { id: 'learning', label: `4. Hàng đợi Học & Rollback${pendingProposalsCount > 0 ? ` (${pendingProposalsCount})` : ''}` },
          { id: 'owner', label: '5. Cấu hình Chủ (Owner)' }
        ].map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setSubTab(item.id)}
            className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
              subTab === item.id
                ? 'bg-[#14161a] text-white'
                : 'text-[#5c616b] hover:bg-[#f2f1ec] hover:text-[#14161a]'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {subTab === 'lab' && <ConversationLabPanel repId={repId} activeBrand={activeBrand} />}
      {subTab === 'eval' && <EvalSuitePanel latestEvalRun={latestEvalRun} />}
      {subTab === 'learning' && (
        <LearningQueuePanel repId={repId} activeBrand={activeBrand} onReloadOverview={onReloadOverview} />
      )}
      {subTab === 'owner' && (
        <OwnerSettingsPanel repId={repId} activeBrand={activeBrand} onReloadOverview={onReloadOverview} />
      )}

      {subTab === 'engine' && (
        <div className="space-y-4">

      {loadError && (
        <div className="rounded-xl border border-[#e5e3dc] bg-[#fee2e2] px-4 py-2 text-xs font-medium text-[#b91c1c] flex items-center justify-between gap-2">
          <span>{loadError}</span>
          <button type="button" className="underline cursor-pointer" onClick={fetchEngineData}>
            Thử lại
          </button>
        </div>
      )}

      {noticeMsg && (
        <div className="rounded-xl border border-[#e5e3dc] bg-white px-4 py-2 text-xs font-medium text-[#087868] flex items-center justify-between gap-2">
          <span>{noticeMsg}</span>
          <button type="button" className="underline text-[#5c616b] cursor-pointer" onClick={() => setNoticeMsg('')}>
            Đóng
          </button>
        </div>
      )}

      {/* Unified 4-Metric Hairline Telemetry Bar */}
      <div className="sc-surface rounded-xl bg-white overflow-hidden grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 sm:divide-x divide-[#e5e3dc]">
        <div className="p-4 sm:p-5 bg-[#faf9f6]">
          <div className="text-[11px] font-medium uppercase tracking-[0.06em] text-[#5c616b]">
            Tỉ lệ BE tự xử lý (0 Token)
          </div>
          <div className="font-mono text-2xl sm:text-[28px] font-semibold tabular-nums text-[#14161a] mt-1">
            {summary.beHitRatePct}%
          </div>
          <div className="font-mono text-[11px] text-[#5c616b] mt-1 tabular-nums">
            {summary.beZeroTokenCount} / {summary.totalTurns} lượt xử lý tại Backend
          </div>
        </div>

        <div className="p-4 sm:p-5">
          <div className="text-[11px] font-medium uppercase tracking-[0.06em] text-[#5c616b]">
            Quy tắc BE đã học từ AI
          </div>
          <div className="font-mono text-2xl sm:text-[28px] font-semibold tabular-nums text-[#2563eb] mt-1">
            {summary.learnedRulesCount}
          </div>
          <div className="text-[11px] text-[#5c616b] mt-1">
            +{summary.seedRulesCount} quy tắc gốc chia sẻ theo ngành
          </div>
        </div>

        <div className="p-4 sm:p-5">
          <div className="text-[11px] font-medium uppercase tracking-[0.06em] text-[#5c616b]">
            Token AI đã tiết kiệm
          </div>
          <div className="font-mono text-2xl sm:text-[28px] font-semibold tabular-nums text-[#087868] mt-1">
            {Number(summary.totalTokensSaved || 0).toLocaleString('vi-VN')}
          </div>
          <div className="text-[11px] text-[#5c616b] mt-1">
            Độ trễ tầng BE trung bình &lt; 3ms
          </div>
        </div>

        <div className="p-4 sm:p-5">
          <div className="text-[11px] font-medium uppercase tracking-[0.06em] text-[#5c616b]">
            Tin rác Group bị chặn sớm
          </div>
          <div className="font-mono text-2xl sm:text-[28px] font-semibold tabular-nums text-[#92400e] mt-1">
            {summary.noiseBlockedCount}
          </div>
          <div className="text-[11px] text-[#5c616b] mt-1">
            Chặn tuyển dụng &amp; spam trước khi gọi AI
          </div>
        </div>
      </div>

      {/* Unified Split 2-Step Flywheel Sandbox & Trace Inspector */}
      <Card className="overflow-hidden">
        <CardHeader className="p-4 border-b border-[#e5e3dc] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <CardTitle className="text-sm flex items-center gap-2">
              <Cpu className="w-4 h-4 text-[#2563eb]" />
              Phòng Thử Tiến Hoá BE ← AI (Kiểm chứng 0 Token trực tiếp)
            </CardTitle>
            <CardDescription>
              Gửi câu tiếng Việt nhiều tiếng lóng cho <strong className="text-[#14161a]">{activeBrand?.name}</strong>: lần 1 AI giải mã &amp; dạy BE → bấm thử lại lần 2 để thấy BE bắt dính 0 token.
            </CardDescription>
          </div>
          <div className="inline-flex rounded-lg border border-[#e5e3dc] bg-[#f2f1ec] p-0.5 gap-0.5 shrink-0">
            <button
              type="button"
              onClick={() => setTestMode('sandbox')}
              className={`rounded-lg px-2.5 py-1 text-xs font-medium cursor-pointer ${
                testMode === 'sandbox' ? 'bg-white text-[#14161a] border border-[#e5e3dc]' : 'text-[#5c616b]'
              }`}
            >
              Khách hỏi Bot
            </button>
            <button
              type="button"
              onClick={() => setTestMode('radar')}
              className={`rounded-lg px-2.5 py-1 text-xs font-medium cursor-pointer ${
                testMode === 'radar' ? 'bg-white text-[#14161a] border border-[#e5e3dc]' : 'text-[#5c616b]'
              }`}
            >
              Lọc tin Group (Radar)
            </button>
          </div>
        </CardHeader>

        <div className="grid grid-cols-1 lg:grid-cols-12 divide-y lg:divide-y-0 lg:divide-x divide-[#e5e3dc]">
          {/* Left: Presets + Input */}
          <div className="lg:col-span-6 p-4 sm:p-5 space-y-3 bg-white">
            <div className="text-[10px] font-mono uppercase tracking-[0.08em] text-[#5c616b]">
              3 Kịch bản mẫu chứng minh vòng lặp tiết kiệm token
            </div>
            <div className="flex flex-wrap gap-1.5">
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
                <Terminal className="w-3.5 h-3.5 text-[#2563eb]" />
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
                <Zap className="w-3.5 h-3.5 text-[#087868]" />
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
                <ShieldBan className="w-3.5 h-3.5 text-[#92400e]" />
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
                className="w-full rounded-lg border border-[#e5e3dc] bg-white px-3 py-2 text-xs sm:text-sm text-[#14161a] focus:outline-none focus:border-[#2563eb] focus:ring-1 focus:ring-[#2563eb]"
              />
              <Button type="submit" className="w-full" disabled={testing || !testText.trim()}>
                <Play className="w-3.5 h-3.5" />
                {testing
                  ? 'Đang phân luồng qua Tầng 1 BE & Tầng 2 AI...'
                  : 'Chạy phân luồng 2 tầng ngay'}
              </Button>
            </form>
          </div>

          {/* Right: Live Routing Trace Waterfall */}
          <div className="lg:col-span-6 p-4 sm:p-5 bg-[#faf9f6]">
            {!testResult ? (
              <div className="rounded-xl border border-dashed border-[#d4d1c7] bg-white p-8 text-center text-xs text-[#5c616b] space-y-2">
                <Bot className="w-5 h-5 text-[#858078] mx-auto" />
                <div>
                  Bấm 1 trong 3 kịch bản mẫu bên trái hoặc nhập câu mới để quan sát biên bản phân luồng BE Keyword vs AI Backup.
                </div>
              </div>
            ) : (
              <div className="space-y-3 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {traceMeta && <Badge variant={traceMeta.variant}>{traceMeta.label}</Badge>}
                    <Badge variant="outline">
                      {INTENT_LABELS[testResult.trace?.detectedIntent] || testResult.trace?.detectedIntent}
                    </Badge>
                  </div>
                  <div className="font-mono text-[11px] text-[#5c616b] tabular-nums">
                    {testResult.trace?.latencyMs}ms ·{' '}
                    {testResult.trace?.tokensEstimated > 0
                      ? `Tốn ~${testResult.trace.tokensEstimated} token AI`
                      : `Tiết kiệm +${testResult.trace?.tokensSaved} token`}
                  </div>
                </div>

                {/* Entities 3-cell hairline bar */}
                <div className="rounded-xl border border-[#e5e3dc] bg-white overflow-hidden grid grid-cols-3 divide-x divide-[#e5e3dc]">
                  <div className="px-3 py-2">
                    <div className="text-[10px] font-mono uppercase text-[#858078]">Ngân sách</div>
                    <div className="font-mono font-semibold text-[#14161a] mt-0.5 tabular-nums">
                      {testResult.budgetVnd > 0 ? formatPriceSmart(testResult.budgetVnd) : 'Không nêu'}
                    </div>
                  </div>
                  <div className="px-3 py-2">
                    <div className="text-[10px] font-mono uppercase text-[#858078]">Số khách</div>
                    <div className="font-semibold text-[#14161a] mt-0.5">
                      {testResult.guestsCount > 0 ? `${testResult.guestsCount} khách` : 'Mặc định'}
                    </div>
                  </div>
                  <div className="px-3 py-2">
                    <div className="text-[10px] font-mono uppercase text-[#858078]">SKU khớp</div>
                    <div className="font-mono font-semibold text-[#2563eb] mt-0.5 truncate">
                      {testResult.matchedSku?.code || 'FAQ / Lọc rác'}
                    </div>
                  </div>
                </div>

                {testResult.trace?.learnedPhrases?.length > 0 && (
                  <div className="rounded-xl border border-[#d4d1c7] bg-white px-3 py-2.5 space-y-1.5">
                    <div className="font-semibold text-[#2563eb]">
                      AI vừa trích xuất &amp; nạp vào BE Rule #{testResult.trace.distilledRuleId}:
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {testResult.trace.learnedPhrases.map((kw) => (
                        <code key={kw} className="rounded-lg bg-[#f2f1ec] border border-[#e5e3dc] px-2 py-0.5 text-[11px] text-[#14161a]">
                          {kw}
                        </code>
                      ))}
                    </div>
                  </div>
                )}

                {testResult.trace?.matchedPhrase && testResult.trace?.tokensEstimated === 0 && (
                  <div className="rounded-lg border border-[#e5e3dc] bg-white px-3 py-2 text-[#087868]">
                    Từ khoá khớp tại BE: <code className="font-semibold text-[#14161a]">{testResult.trace.matchedPhrase}</code>
                  </div>
                )}

                <div className="rounded-xl bg-white border border-[#e5e3dc] p-3 text-[#14161a] leading-relaxed">
                  {testResult.blockedNoise ? (
                    <span className="font-medium text-[#92400e]">{testResult.reason}</span>
                  ) : (
                    renderRichText(testResult.reply)
                  )}
                </div>

                {testResult.trace?.tier === 'AI_DISTILLED' && (
                  <Button
                    size="sm"
                    className="w-full bg-[#087868] border-[#087868] text-white"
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
        </div>
      </Card>

      {/* Rule Registry Table */}
      <Card className="overflow-hidden">
        <CardHeader className="p-4 border-b border-[#e5e3dc] space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <CardTitle className="text-sm">Từ điển Keyword &amp; Intent của Backend ({filteredRules.length})</CardTitle>
              <CardDescription>
                Quy tắc gắn theo nhóm ngành (<code>ROOM_NIGHT</code>, <code>TIME_SLOT</code>, <code>VIEWING_APPOINTMENT</code>) giúp toàn mạng lưới hưởng lợi khi 1 thương hiệu gặp câu hỏi mới.
              </CardDescription>
            </div>
            <Button size="sm" onClick={() => setShowAddRule((v) => !v)}>
              <Plus className="w-3.5 h-3.5" /> Thêm quy tắc Keyword
            </Button>
          </div>

          {showAddRule && (
            <form onSubmit={handleCreateRule} className="rounded-xl border border-[#e5e3dc] bg-[#faf9f6] p-4 space-y-3 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block font-medium text-[#5c616b] mb-1">Phạm vi áp dụng</label>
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
                  <label className="block font-medium text-[#5c616b] mb-1">Giá trị phạm vi</label>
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
                  <label className="block font-medium text-[#5c616b] mb-1">Loại Intent</label>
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
                  <label className="block font-medium text-[#5c616b] mb-1">Nhãn đích / SKU</label>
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

        <CardContent className="p-0">
          {filteredRules.length === 0 ? (
            <div className="p-10 text-center space-y-2 text-xs text-[#5c616b]">
              <div>Chưa có quy tắc nào trong bộ lọc này.</div>
              {ruleFilter !== 'ALL' && (
                <Button size="sm" variant="outline" onClick={() => setRuleFilter('ALL')}>
                  Xem tất cả quy tắc ({rules.length})
                </Button>
              )}
            </div>
          ) : (
            <Table flush>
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
                      <div className="flex flex-wrap gap-1 max-w-xs">
                        {r.keywords.map((kw) => (
                          <code
                            key={kw}
                            className="rounded-lg border border-[#e5e3dc] bg-[#faf9f6] px-1.5 py-0.5 text-[11px] text-[#14161a]"
                          >
                            {kw}
                          </code>
                        ))}
                      </div>
                      {r.sample_utterance && (
                        <div className="text-[11px] text-[#858078] mt-1 truncate max-w-xs">
                          Mẫu: “{r.sample_utterance}”
                        </div>
                      )}
                    </TableCell>
                    <TableCell className="text-xs">
                      <div className="font-semibold text-[#14161a]">
                        {INTENT_LABELS[r.intent_type] || r.intent_type}
                      </div>
                      <div className="font-mono text-[11px] text-[#5c616b] mt-0.5">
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
                      <Badge variant={r.source === 'AI_DISTILLED' ? 'info' : 'secondary'}>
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
                          variant="destructive"
                          className="h-7 px-2"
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
          )}
        </CardContent>
      </Card>

      {/* Telemetry Routing Audit Table */}
      <Card className="overflow-hidden">
        <CardHeader className="p-4 border-b border-[#e5e3dc]">
          <CardTitle className="text-sm flex items-center gap-2">
            <Activity className="w-4 h-4 text-[#087868]" />
            Nhật ký Phân luồng Gần đây ({recentLogs.length})
          </CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          {recentLogs.length === 0 ? (
            <div className="p-8 text-center text-xs text-[#5c616b]">Chưa có nhật ký phân luồng nào.</div>
          ) : (
            <Table flush>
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
                        <div className="font-medium text-[#14161a] truncate">{log.raw_text}</div>
                        <div className="font-mono text-[10px] text-[#858078] truncate mt-0.5">
                          Chuẩn hoá: {log.normalized_text}
                        </div>
                      </TableCell>
                      <TableCell className="text-xs text-[#5c616b]">
                        <span className="font-mono text-[#14161a]">{log.brand_id}</span> · {log.channel_context}
                      </TableCell>
                      <TableCell className="text-right font-mono text-xs tabular-nums">
                        {log.latency_ms}ms
                      </TableCell>
                      <TableCell className="text-right font-mono text-xs tabular-nums">
                        {log.tokens_estimated > 0 ? (
                          <span className="text-[#2563eb]">~{log.tokens_estimated} token</span>
                        ) : (
                          <span className="text-[#087868] font-semibold">0 (Tiết kiệm {log.tokens_saved})</span>
                        )}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
        </div>
      )}
    </div>
  );
}
