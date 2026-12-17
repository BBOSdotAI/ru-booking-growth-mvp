import { saveEvaluationRun } from '../src/db.js';
import { runFull500Benchmark } from '../src/evalSuite500.js';

const report = runFull500Benchmark();

saveEvaluationRun({
  runCode: `eval_${Date.now()}`,
  mode: 'HARNESS_V2',
  totalCases: report.totalCases,
  passedCases: report.passedCases,
  passRate: report.passRate,
  regressionPassed: report.regressionPassed,
  regressionTotal: report.regressionTotal,
  criticalErrors: report.criticalErrors,
  beAccuracy: report.beAccuracy,
  avgScore: report.avgScore,
  summary: { byGroup: report.byGroup, regressions: report.regressions }
});

console.log('=== HARNESS V2 BENCHMARK SUMMARY ===');
console.log(`Total: ${report.passedCases}/${report.totalCases} (${report.passRate}%)`);
console.log(`BE Accuracy: ${report.beCorrect}/${report.beTotal} (${report.beAccuracy}%)`);
console.log(`Regressions: ${report.regressionPassed}/${report.regressionTotal}`);
console.log(`Critical Errors: ${report.criticalErrors} | Avg Rubric Score: ${report.avgScore}`);

console.log('\n--- BY GROUP ---');
for (const [g, s] of Object.entries(report.byGroup)) {
  console.log(`  ${g}: ${s.passed}/${s.total} (crit=${s.criticals})`);
}

console.log('\n--- REGRESSIONS ---');
for (const r of report.regressions) {
  console.log(`  [${r.pass ? 'PASS' : 'FAIL'}] ${r.id}: ${r.title} => ${r.actual}`);
}

if (report.failures.length > 0) {
  const byMismatch = {};
  for (const f of report.failures) {
    const key = `${f.expectedAction}/${f.expectedRoute} -> ${f.actualAction}/${f.actualRoute} (crit=${f.criticalErrors.join(',') || 'none'}, inv=${f.invariantOk})`;
    if (!byMismatch[key]) byMismatch[key] = { count: 0, samples: [] };
    byMismatch[key].count += 1;
    if (byMismatch[key].samples.length < 2) {
      byMismatch[key].samples.push(`${f.id} [${f.fixture}] "${f.input}" => "${f.replyPreview}"`);
    }
  }
  console.log('\n--- TOP MISMATCH PATTERNS ---');
  for (const [k, v] of Object.entries(byMismatch).sort((a, b) => b[1].count - a[1].count).slice(0, 35)) {
    console.log(`  (${v.count}) ${k}`);
    for (const s of v.samples) console.log(`      • ${s}`);
  }
}
