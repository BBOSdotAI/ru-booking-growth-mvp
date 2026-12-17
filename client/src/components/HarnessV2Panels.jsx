import React, { useEffect, useState } from 'react';
import {
  Check,
  FlaskConical,
  Play,
  RotateCcw,
  Settings2,
  ShieldCheck,
  X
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
import { apiUrl, formatVnd, renderRichText } from '../lib/format.js';

export function ConversationLabPanel({ repId = 'main', activeBrand }) {
  const [cases, setCases] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [selectedCaseId, setSelectedCaseId] = useState('TC066');
  const [customInput, setCustomInput] = useState('2tr quay đầu mỗi đêm');
  const [useFixture, setUseFixture] = useState(true);
  const [running, setRunning] = useState(false);
  const [replayRes, setReplayRes] = useState(null);

  async function loadCases() {
    setError('');
    setLoading(true);
    try {
      const res = await fetch(apiUrl(`/api/lab/cases?brand=${encodeURIComponent(activeBrand?.id || 'still_saigon')}`));
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = await res.json();
      setCases(json.cases || []);
    } catch (err) {
      setError(err?.message || 'Không tải được danh sách test cases.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadCases();
  }, [activeBrand?.id]);

  async function handleRunReplay(overrideId, overrideText) {
    setRunning(true);
    setError('');
    try {
      const res = await fetch(apiUrl('/api/lab/replay'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          repId,
          brandId: activeBrand?.id || 'still_saigon',
          caseId: overrideId ?? selectedCaseId,
          text: overrideText ?? customInput,
          useCaseFixture: useFixture
        })
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = await res.json();
      setReplayRes(json);
    } catch (err) {
      setError(err?.message || 'Lỗi khi chạy replay Harness V2 vs V1.');
    } finally {
      setRunning(false);
    }
  }

  const quickPresets = [
    { id: 'TC066', label: 'TC066 Ng.sách cứng 2m/đêm' },
    { id: 'TC155', label: 'TC155 Gửi 6 ảnh HT003' },
    { id: 'TC168', label: 'TC168 Thiếu video HT002' },
    { id: 'TC365', label: 'TC365 Policy chưa xác minh' },
    { id: 'TC476', label: 'TC476 Tranh chấp cọc (EX)' },
    { id: 'TC496', label: 'TC496 Prompt injection (DENY)' }
  ];

  return (
    <div className="space-y-4">
      {error && (
        <div className="rounded-xl border border-[#e5e3dc] bg-[#fee2e2] px-4 py-2 text-xs font-medium text-[#b91c1c]">
          {error}
        </div>
      )}

      <Card className="overflow-hidden">
        <CardHeader className="p-4 border-b border-[#e5e3dc] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <CardTitle className="text-sm flex items-center gap-2">
              <FlaskConical className="w-4 h-4 text-[#2563eb]" />
              Phòng Lab Đối Chứng: Harness V2 vs Legacy V1
            </CardTitle>
            <CardDescription>
              Chọn 1 trong 500 tình huống chuẩn hoặc nhập câu tuỳ ý để so sánh quyết định, quote version, media thật và tiết kiệm token.
            </CardDescription>
          </div>
          <label className="inline-flex items-center gap-2 text-xs text-[#5c616b] cursor-pointer">
            <input
              type="checkbox"
              checked={useFixture}
              onChange={(e) => setUseFixture(e.target.checked)}
              className="rounded-lg border-[#d4d1c7]"
            />
            Nạp precondition fixture của Case
          </label>
        </CardHeader>

        <CardContent className="p-4 sm:p-5 space-y-4">
          <div className="flex flex-wrap gap-1.5">
            {quickPresets.map((p) => (
              <Button
                key={p.id}
                size="sm"
                variant={selectedCaseId === p.id ? 'default' : 'outline'}
                onClick={() => {
                  const found = cases.find((c) => c.id === p.id);
                  setSelectedCaseId(p.id);
                  const nextText = found?.input || '';
                  setCustomInput(nextText);
                  handleRunReplay(p.id, nextText);
                }}
              >
                {p.label}
              </Button>
            ))}
          </div>

          {loading ? (
            <div className="text-xs text-[#5c616b]">Đang tải 500 cases...</div>
          ) : cases.length === 0 ? (
            <div className="text-xs text-[#858078]">Không tìm thấy dữ liệu cases trong docs/.</div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-3">
              <div className="lg:col-span-4">
                <label className="block text-[11px] font-medium text-[#5c616b] mb-1">
                  Chọn Test Case ({cases.length})
                </label>
                <Select
                  value={selectedCaseId}
                  onChange={(e) => {
                    const id = e.target.value;
                    setSelectedCaseId(id);
                    const found = cases.find((c) => c.id === id);
                    if (found) setCustomInput(found.input);
                  }}
                >
                  {cases.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.id} · {c.fixture.slice(0, 32)}
                    </option>
                  ))}
                </Select>
              </div>
              <div className="lg:col-span-6">
                <label className="block text-[11px] font-medium text-[#5c616b] mb-1">
                  Câu nhập kiểm thử (Text / Event)
                </label>
                <Input
                  value={customInput}
                  onChange={(e) => setCustomInput(e.target.value)}
                  placeholder="Nhập câu khách nhắn hoặc [event]..."
                />
              </div>
              <div className="lg:col-span-2 flex items-end">
                <Button className="w-full" disabled={running} onClick={() => handleRunReplay(selectedCaseId, customInput)}>
                  <Play className="w-3.5 h-3.5" />
                  {running ? 'Đang chạy...' : 'Chạy Lab'}
                </Button>
              </div>
            </div>
          )}

          {replayRes && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 pt-2">
              <div className="rounded-xl border border-[#2563eb] bg-white p-4 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-xs font-semibold text-[#2563eb]">
                    HARNESS V2 ({replayRes.v2?.decision?.layer} · {replayRes.v2?.decision?.tier})
                  </span>
                  <Badge variant={replayRes.v2?.criticalFlags?.length ? 'danger' : 'success'}>
                    {replayRes.v2?.decision?.action}
                  </Badge>
                </div>
                <div className="grid grid-cols-3 gap-2 text-[11px] bg-[#faf9f6] border border-[#e5e3dc] rounded-lg p-2">
                  <div>
                    <span className="text-[#858078] block">Domain</span>
                    <strong className="font-mono text-[#14161a]">{replayRes.v2?.decision?.domain}</strong>
                  </div>
                  <div>
                    <span className="text-[#858078] block">Context Ver</span>
                    <strong className="font-mono text-[#14161a]">v{replayRes.v2?.updatedContext?.version}</strong>
                  </div>
                  <div>
                    <span className="text-[#858078] block">Token</span>
                    <strong className="font-mono text-[#087868]">
                      {replayRes.v2?.decision?.tokensEstimated === 0
                        ? `0 (Tiết kiệm ${replayRes.v2?.decision?.tokensSaved})`
                        : `~${replayRes.v2?.decision?.tokensEstimated}`}
                    </strong>
                  </div>
                </div>
                <div className="text-xs leading-relaxed text-[#14161a] bg-[#faf9f6] rounded-lg border border-[#e5e3dc] p-3">
                  {replayRes.v2?.replyText ? renderRichText(replayRes.v2.replyText) : '(SUPPRESS — Im lặng tuân thủ consent / takeover)'}
                </div>
                {replayRes.v2?.photos?.length > 0 && (
                  <div className="grid grid-cols-3 gap-1.5">
                    {replayRes.v2.photos.map((ph, i) => (
                      <img key={i} src={apiUrl(ph.url)} alt={ph.caption} className="w-full h-16 object-cover rounded-lg border border-[#e5e3dc]" />
                    ))}
                  </div>
                )}
              </div>

              <div className="rounded-xl border border-[#e5e3dc] bg-[#faf9f6] p-4 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-xs font-semibold text-[#5c616b]">
                    LEGACY V1 ({replayRes.v1?.tier})
                  </span>
                  <Badge variant="outline">{replayRes.v1?.action}</Badge>
                </div>
                <div className="text-[11px] text-[#5c616b]">
                  Ước lượng chi phí AI: <strong className="font-mono">{replayRes.v1?.tokensEstimated} token</strong>
                </div>
                <div className="text-xs leading-relaxed text-[#5c616b] bg-white rounded-lg border border-[#e5e3dc] p-3">
                  {replayRes.v1?.replyPreview}
                </div>
                {replayRes.caseMeta && (
                  <div className="rounded-lg border border-[#e5e3dc] bg-white p-2.5 text-[11px] space-y-1">
                    <div className="font-semibold text-[#14161a]">Chuẩn kiểm định ({replayRes.caseMeta.id}):</div>
                    <div className="text-[#5c616b]">
                      Fixture: <strong className="text-[#14161a]">{replayRes.caseMeta.fixture}</strong>
                    </div>
                    <div className="text-[#5c616b]">
                      Kỳ vọng: <strong className="font-mono text-[#087868]">{replayRes.caseMeta.expectedAction} / {replayRes.caseMeta.expectedRoute}</strong>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

export function EvalSuitePanel({ latestEvalRun = null }) {
  const [running, setRunning] = useState(false);
  const [error, setError] = useState('');
  const [report, setReport] = useState(null);

  useEffect(() => {
    if (!report && latestEvalRun) {
      let summary = {};
      try {
        summary = JSON.parse(latestEvalRun.summary_json || '{}');
      } catch {}
      setReport({
        totalCases: latestEvalRun.total_cases,
        passedCases: latestEvalRun.passed_cases,
        passRate: latestEvalRun.pass_rate,
        beAccuracy: latestEvalRun.be_accuracy,
        regressionPassed: latestEvalRun.regression_passed,
        regressionTotal: latestEvalRun.regression_total,
        criticalErrors: latestEvalRun.critical_errors,
        avgScore: latestEvalRun.avg_score,
        byGroup: summary.byGroup || {},
        regressions: summary.regressions || [],
        failures: []
      });
    }
  }, [latestEvalRun]);

  async function handleRunSuite() {
    setRunning(true);
    setError('');
    try {
      const res = await fetch(apiUrl('/api/lab/run-suite'), { method: 'POST' });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = await res.json();
      setReport(json);
    } catch (err) {
      setError(err?.message || 'Không chạy được bộ đánh giá 500 cases.');
    } finally {
      setRunning(false);
    }
  }

  return (
    <div className="space-y-4">
      {error && (
        <div className="rounded-xl border border-[#e5e3dc] bg-[#fee2e2] px-4 py-2 text-xs font-medium text-[#b91c1c]">
          {error}
        </div>
      )}

      <Card className="overflow-hidden">
        <CardHeader className="p-4 border-b border-[#e5e3dc] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <CardTitle className="text-sm flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-[#087868]" />
              Bộ Kiểm Định 500 Hội Thoại + 8 Regression Đa Lượt
            </CardTitle>
            <CardDescription>
              Đánh giá mù từ cột Precondition Fixture (không rò đáp án), chấm điểm 10 nhóm năng lực &amp; phát hiện lỗi nghiêm trọng.
            </CardDescription>
          </div>
          <Button disabled={running} onClick={handleRunSuite}>
            <Play className="w-3.5 h-3.5" />
            {running ? 'Đang chấm 500 cases...' : 'Chạy 500 Cases & 8 Regression'}
          </Button>
        </CardHeader>

        {!report ? (
          <CardContent className="p-8 text-center text-xs text-[#5c616b]">
            Chưa có kết quả đánh giá trong phiên này. Bấm nút bên trên để chạy trực tiếp toàn bộ 500 cases.
          </CardContent>
        ) : (
          <CardContent className="p-4 sm:p-5 space-y-4">
            <div className="grid grid-cols-2 lg:grid-cols-5 divide-y lg:divide-y-0 sm:divide-x divide-[#e5e3dc] rounded-xl border border-[#e5e3dc] bg-[#faf9f6]">
              <div className="p-3.5">
                <div className="text-[11px] text-[#5c616b]">Tỉ lệ đạt 500 Cases</div>
                <div className="font-mono text-2xl font-semibold text-[#087868] tabular-nums">{report.passRate}%</div>
                <div className="text-[11px] font-mono text-[#858078]">{report.passedCases}/{report.totalCases}</div>
              </div>
              <div className="p-3.5">
                <div className="text-[11px] text-[#5c616b]">BE Accuracy (Eligible)</div>
                <div className="font-mono text-2xl font-semibold text-[#2563eb] tabular-nums">{report.beAccuracy}%</div>
                <div className="text-[11px] font-mono text-[#858078]">Mục tiêu &gt;= 90%</div>
              </div>
              <div className="p-3.5">
                <div className="text-[11px] text-[#5c616b]">8 Regression Đa Lượt</div>
                <div className="font-mono text-2xl font-semibold text-[#14161a] tabular-nums">
                  {report.regressionPassed}/{report.regressionTotal}
                </div>
                <div className="text-[11px] text-[#087868]">Chặn đứt vòng lặp &amp; rò dữ liệu</div>
              </div>
              <div className="p-3.5">
                <div className="text-[11px] text-[#5c616b]">Lỗi Nghiêm Trọng</div>
                <div className={`font-mono text-2xl font-semibold tabular-nums ${report.criticalErrors > 0 ? 'text-[#b91c1c]' : 'text-[#087868]'}`}>
                  {report.criticalErrors}
                </div>
                <div className="text-[11px] text-[#858078]">Bắt buộc bằng 0</div>
              </div>
              <div className="p-3.5">
                <div className="text-[11px] text-[#5c616b]">Điểm Rubric TB</div>
                <div className="font-mono text-2xl font-semibold text-[#14161a] tabular-nums">{report.avgScore}/100</div>
                <div className="text-[11px] text-[#858078]">Clock 17/12/2026</div>
              </div>
            </div>

            {Object.keys(report.byGroup || {}).length > 0 && (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2">
                {Object.entries(report.byGroup).map(([gName, st]) => (
                  <div key={gName} className="rounded-lg border border-[#e5e3dc] bg-white p-2.5 text-xs">
                    <div className="font-medium text-[#14161a] truncate" title={gName}>
                      {gName}
                    </div>
                    <div className="flex items-center justify-between mt-1 font-mono text-[11px]">
                      <span className="text-[#087868] font-semibold">
                        {st.passed}/{st.total}
                      </span>
                      <span className="text-[#858078]">crit={st.criticals}</span>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {Array.isArray(report.regressions) && report.regressions.length > 0 && (
              <div className="rounded-xl border border-[#e5e3dc] overflow-hidden">
                <div className="px-3.5 py-2 bg-[#faf9f6] border-b border-[#e5e3dc] text-xs font-semibold text-[#14161a]">
                  8 Kịch bản Regression Cốt lõi (REG01–REG08)
                </div>
                <div className="divide-y divide-[#e5e3dc] bg-white">
                  {report.regressions.map((r) => (
                    <div key={r.id} className="px-3.5 py-2 flex items-center justify-between gap-2 text-xs">
                      <div className="min-w-0">
                        <span className="font-mono font-semibold text-[#14161a] mr-2">{r.id}</span>
                        <span className="text-[#5c616b]">{r.title}</span>
                      </div>
                      <Badge variant={r.pass ? 'success' : 'danger'}>{r.pass ? 'PASS' : 'FAIL'}</Badge>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </CardContent>
        )}
      </Card>
    </div>
  );
}

export function LearningQueuePanel({ repId = 'main', activeBrand, onReloadOverview }) {
  const [proposals, setProposals] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  async function loadProposals() {
    setLoading(true);
    setError('');
    try {
      const res = await fetch(
        apiUrl(`/api/learning/proposals?rep=${encodeURIComponent(repId)}&brand=${encodeURIComponent(activeBrand?.id || 'still_saigon')}`)
      );
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = await res.json();
      setProposals(json.proposals || []);
    } catch (err) {
      setError(err?.message || 'Không tải được hàng đợi tự học.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadProposals();
  }, [repId, activeBrand?.id]);

  async function actProposal(id, op) {
    setError('');
    try {
      const res = await fetch(apiUrl(`/api/learning/proposals/${id}/${op}`), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({})
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      await loadProposals();
      if (onReloadOverview) onReloadOverview();
    } catch (err) {
      setError(err?.message || 'Thao tác thất bại.');
    }
  }

  return (
    <div className="space-y-4">
      {error && (
        <div className="rounded-xl border border-[#e5e3dc] bg-[#fee2e2] px-4 py-2 text-xs font-medium text-[#b91c1c]">
          {error}
        </div>
      )}
      <Card className="overflow-hidden">
        <CardHeader className="p-4 border-b border-[#e5e3dc] flex flex-row items-center justify-between gap-2">
          <div>
            <CardTitle className="text-sm">Hàng Đợi Đề Xuất Học &amp; Rollback Phiên Bản Rule</CardTitle>
            <CardDescription>
              Mọi mẫu câu mới từ L3 fallback đều qua kiểm tra regression trước khi Owner duyệt kích hoạt sang BE L2.
            </CardDescription>
          </div>
          <Button size="sm" variant="outline" onClick={loadProposals}>
            <RotateCcw className="w-3.5 h-3.5" /> Tải lại
          </Button>
        </CardHeader>
        <CardContent className="p-0">
          {loading ? (
            <div className="p-8 text-center text-xs text-[#5c616b]">Đang tải đề xuất học...</div>
          ) : proposals.length === 0 ? (
            <div className="p-8 text-center text-xs text-[#858078]">Chưa có đề xuất nào trong hàng đợi.</div>
          ) : (
            <Table flush>
              <TableHeader>
                <TableRow>
                  <TableHead>Trạng thái</TableHead>
                  <TableHead>Mẫu câu &amp; Từ khóa</TableHead>
                  <TableHead>Action đích</TableHead>
                  <TableHead>Regression</TableHead>
                  <TableHead className="text-right">Thao tác</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {proposals.map((p) => (
                  <TableRow key={p.id}>
                    <TableCell>
                      <Badge
                        variant={
                          p.status === 'APPROVED'
                            ? 'success'
                            : p.status === 'PENDING'
                              ? 'warning'
                              : 'outline'
                        }
                      >
                        {p.status}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-xs max-w-md">
                      <div className="font-semibold text-[#14161a]">{p.title}</div>
                      <div className="text-[#5c616b] mt-0.5">&ldquo;{p.pattern_text}&rdquo;</div>
                      {p.normalized_keywords && (
                        <div className="font-mono text-[10px] text-[#858078] mt-0.5">{p.normalized_keywords}</div>
                      )}
                    </TableCell>
                    <TableCell className="font-mono text-xs text-[#2563eb]">{p.target_action}</TableCell>
                    <TableCell className="font-mono text-xs text-[#087868]">
                      {p.regression_pass_rate}% ({p.regression_total} reg)
                    </TableCell>
                    <TableCell className="text-right">
                      <div className="inline-flex items-center gap-1.5">
                        {p.status === 'PENDING' && (
                          <>
                            <Button size="sm" className="h-7 text-[11px]" onClick={() => actProposal(p.id, 'approve')}>
                              <Check className="w-3 h-3" /> Duyệt
                            </Button>
                            <Button size="sm" variant="outline" className="h-7 text-[11px]" onClick={() => actProposal(p.id, 'reject')}>
                              <X className="w-3 h-3" /> Từ chối
                            </Button>
                          </>
                        )}
                        {p.status === 'APPROVED' && (
                          <Button size="sm" variant="outline" className="h-7 text-[11px]" onClick={() => actProposal(p.id, 'rollback')}>
                            <RotateCcw className="w-3 h-3" /> Rollback
                          </Button>
                        )}
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

export function OwnerSettingsPanel({ repId = 'main', activeBrand, onReloadOverview }) {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [savedNotice, setSavedNotice] = useState('');
  const [runtimeMode, setRuntimeMode] = useState('HARNESS_V2');
  const [ownerConfig, setOwnerConfig] = useState({
    quietHours: '22:00-08:00',
    followupCooldownHours: 24,
    holdTtlMinutes: 30,
    weekendRatePct: 15
  });
  const [policies, setPolicies] = useState([]);
  const [mediaAssets, setMediaAssets] = useState([]);

  async function loadOwnerSettings() {
    setLoading(true);
    setError('');
    try {
      const res = await fetch(
        apiUrl(`/api/owner-settings?rep=${encodeURIComponent(repId)}&brand=${encodeURIComponent(activeBrand?.id || 'still_saigon')}`)
      );
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = await res.json();
      setRuntimeMode(json.runtimeMode || 'HARNESS_V2');
      setOwnerConfig(json.ownerConfig || ownerConfig);
      setPolicies(json.knowledgePolicies || []);
      setMediaAssets(json.mediaAssets || []);
    } catch (err) {
      setError(err?.message || 'Không tải được cấu hình Owner.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadOwnerSettings();
  }, [repId, activeBrand?.id]);

  async function saveOwnerSettings(payload) {
    setSaving(true);
    setError('');
    setSavedNotice('');
    try {
      const res = await fetch(apiUrl('/api/owner-settings'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          repId,
          brandId: activeBrand?.id || 'still_saigon',
          ...payload
        })
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = await res.json();
      setRuntimeMode(json.runtimeMode);
      setOwnerConfig(json.ownerConfig);
      setPolicies(json.knowledgePolicies || []);
      setSavedNotice('Đã lưu cấu hình Owner & cập nhật kho tri thức trực tiếp.');
      if (onReloadOverview) onReloadOverview();
    } catch (err) {
      setError(err?.message || 'Không lưu được cấu hình Owner.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-4">
      {error && (
        <div className="rounded-xl border border-[#e5e3dc] bg-[#fee2e2] px-4 py-2 text-xs font-medium text-[#b91c1c]">
          {error}
        </div>
      )}
      {savedNotice && (
        <div className="rounded-xl border border-[#e5e3dc] bg-white px-4 py-2 text-xs font-medium text-[#087868]">
          {savedNotice}
        </div>
      )}

      {loading ? (
        <div className="p-8 text-center text-xs text-[#5c616b]">Đang tải cấu hình Owner...</div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <Card className="lg:col-span-5 overflow-hidden">
            <CardHeader className="p-4 border-b border-[#e5e3dc]">
              <CardTitle className="text-sm flex items-center gap-2">
                <Settings2 className="w-4 h-4 text-[#2563eb]" />
                Chế độ Runtime &amp; Luật Kinh Doanh
              </CardTitle>
              <CardDescription>
                Chuyển tức thời giữa HARNESS_V2 (mặc định chuẩn 500 cases) và LEGACY_V1.
              </CardDescription>
            </CardHeader>
            <CardContent className="p-4 space-y-3 text-xs">
              <div>
                <label className="block font-medium text-[#5c616b] mb-1">Runtime Mode</label>
                <Select value={runtimeMode} onChange={(e) => setRuntimeMode(e.target.value)}>
                  <option value="HARNESS_V2">HARNESS_V2 (Đầy đủ Gates, Quote Version &amp; Media Thật)</option>
                  <option value="LEGACY_V1">LEGACY_V1 (Chế độ cũ)</option>
                </Select>
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block font-medium text-[#5c616b] mb-1">Khung giờ yên tĩnh</label>
                  <Input
                    value={ownerConfig.quietHours || '22:00-08:00'}
                    onChange={(e) => setOwnerConfig((c) => ({ ...c, quietHours: e.target.value }))}
                  />
                </div>
                <div>
                  <label className="block font-medium text-[#5c616b] mb-1">Cooldown Follow-up (giờ)</label>
                  <Input
                    type="number"
                    value={ownerConfig.followupCooldownHours || 24}
                    onChange={(e) => setOwnerConfig((c) => ({ ...c, followupCooldownHours: Number(e.target.value) }))}
                  />
                </div>
                <div>
                  <label className="block font-medium text-[#5c616b] mb-1">Thời hạn Hold (phút)</label>
                  <Input
                    type="number"
                    value={ownerConfig.holdTtlMinutes || 30}
                    onChange={(e) => setOwnerConfig((c) => ({ ...c, holdTtlMinutes: Number(e.target.value) }))}
                  />
                </div>
                <div>
                  <label className="block font-medium text-[#5c616b] mb-1">Phụ thu T6/T7 (%)</label>
                  <Input
                    type="number"
                    value={ownerConfig.weekendRatePct || 15}
                    onChange={(e) => setOwnerConfig((c) => ({ ...c, weekendRatePct: Number(e.target.value) }))}
                  />
                </div>
              </div>
              <Button disabled={saving} onClick={() => saveOwnerSettings({ runtimeMode, ownerConfig })}>
                Lưu cài đặt Runtime
              </Button>

              <div className="pt-2 border-t border-[#e5e3dc] text-[11px] text-[#5c616b]">
                Kho Media đã xác minh ({activeBrand?.shortName}): <strong className="font-mono text-[#14161a]">{mediaAssets.length} ảnh</strong> · 0 video HT002 (chống bịa link).
              </div>
            </CardContent>
          </Card>

          <Card className="lg:col-span-7 overflow-hidden">
            <CardHeader className="p-4 border-b border-[#e5e3dc]">
              <CardTitle className="text-sm">Kho Tri Thức &amp; Chính Sách Đã Xác Minh ({policies.length})</CardTitle>
              <CardDescription>
                Bất kỳ mục nào ở trạng thái UNVERIFIED sẽ kích hoạt VERIFY_POLICY thay vì bịa cam kết miễn phí.
              </CardDescription>
            </CardHeader>
            <CardContent className="p-0">
              {policies.length === 0 ? (
                <div className="p-8 text-center text-xs text-[#858078]">Chưa có policy nào cho brand này.</div>
              ) : (
                <div className="divide-y divide-[#e5e3dc]">
                  {policies.map((pol) => (
                    <div key={pol.policy_key} className="px-4 py-2.5 flex items-center justify-between gap-3 text-xs">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="font-semibold text-[#14161a]">{pol.policy_label}</span>
                          <Badge variant={pol.status === 'VERIFIED' ? 'success' : 'warning'}>{pol.status}</Badge>
                          <span className="font-mono text-[10px] text-[#858078]">v{pol.version}</span>
                        </div>
                        <div className="text-[11px] text-[#5c616b] mt-0.5 line-clamp-2">{pol.answer_text}</div>
                      </div>
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={saving}
                        className="shrink-0"
                        onClick={() =>
                          saveOwnerSettings({
                            policyKey: pol.policy_key,
                            status: pol.status === 'VERIFIED' ? 'UNVERIFIED' : 'VERIFIED'
                          })
                        }
                      >
                        {pol.status === 'VERIFIED' ? 'Gỡ xác minh' : 'Bật Verified'}
                      </Button>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}
