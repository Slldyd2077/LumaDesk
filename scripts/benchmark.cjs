'use strict';

const { readFileSync } = require('node:fs');

const groups = [
  'product', 'viewer_version', 'host_version', 'viewer_os', 'host_os',
  'network', 'route', 'profile', 'operator', 'task'
];
const fields = ['run', 'trial', ...groups, 'result', 'click_ms'];
const header = fields.join(',');
const choices = {
  product: ['LumaDesk', 'UU', 'local'],
  viewer_os: ['windows', 'macos'],
  host_os: ['windows', 'macos'],
  route: ['direct', 'relay', 'unknown', 'local'],
  operator: ['human', 'skydive'],
  task: ['join', 'click', 'grid', 'edit', 'agent', 'stop'],
  result: ['pass', 'fail']
};

function parseLine(line, number) {
  const fail = message => { throw new Error(`Line ${number}: ${message}`); };
  const cells = line.split(',');
  if (cells.length !== fields.length) fail(`expected ${fields.length} unquoted fields`);
  const record = Object.fromEntries(fields.map((name, i) => [name, cells[i]]));
  for (const field of fields) {
    if (field === 'click_ms') continue;
    const value = record[field];
    if (!/^[A-Za-z0-9][A-Za-z0-9._+-]{0,79}$/.test(value)) fail(`missing or invalid ${field}`);
    if (choices[field] && !choices[field].includes(value)) fail(`unknown ${field}`);
  }
  if (!/^[1-9]\d*$/.test(record.trial) || !Number.isSafeInteger(Number(record.trial))) {
    fail('trial must be a positive integer');
  }
  if (record.task === 'click' && record.result === 'pass') {
    const ms = Number(record.click_ms);
    if (!/^\d+(?:\.\d+)?$/.test(record.click_ms) || !(ms > 0 && ms <= 2000)) {
      fail('successful click needs 0 < click_ms <= 2000');
    }
  } else if (record.click_ms !== '') {
    fail('leave click_ms empty except for successful clicks');
  }
  const local = record.product === 'local';
  if (local !== (record.route === 'local') || local !== (record.network === 'local') ||
      (local && record.viewer_os !== record.host_os)) fail('inconsistent local baseline');
  if (record.operator === 'skydive' && record.viewer_os !== 'macos') fail('Skydive requires a Mac viewer');
  if (record.task === 'agent' && record.operator !== 'skydive') fail('agent task requires Skydive');
  return record;
}

function summarize(csv) {
  const lines = csv.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').replace(/\n$/, '').split('\n');
  if (lines[0] !== header) throw new Error(`Line 1: expected ${header}`);
  if (lines.length === 1) throw new Error('No trials. Fill a copy of docs/trial.csv first.');
  const runs = new Map();
  const buckets = new Map();
  for (let i = 1; i < lines.length; ++i) {
    const row = parseLine(lines[i], i + 1);
    const dimensions = Object.fromEntries(groups.map(name => [name, row[name]]));
    const key = JSON.stringify(dimensions);
    const run = runs.get(row.run) ?? { key, trials: new Set() };
    if (run.key !== key) throw new Error(`Line ${i + 1}: run changed conditions or task`);
    if (run.trials.has(row.trial)) throw new Error(`Line ${i + 1}: duplicate run/trial`);
    run.trials.add(row.trial);
    runs.set(row.run, run);

    const bucket = buckets.get(key) ?? { dimensions, runs: new Set(), attempts: 0, passes: 0, ms: [] };
    bucket.runs.add(row.run);
    bucket.attempts++;
    if (row.result === 'pass') bucket.passes++;
    if (row.click_ms !== '') bucket.ms.push(Number(row.click_ms));
    buckets.set(key, bucket);
  }
  for (const [id, run] of runs) {
    for (let n = 1; n <= run.trials.size; n++) {
      if (!run.trials.has(String(n))) throw new Error(`Run ${id}: missing trial ${n}`);
    }
  }
  return Array.from(buckets.values(), ({ dimensions, runs, attempts, passes, ms }) => {
    ms.sort((a, b) => a - b);
    const percentile = p => ms.length ? ms[Math.ceil(ms.length * p / 100) - 1] : null;
    return {
      ...dimensions, runs: runs.size, attempts, passes, failures: attempts - passes,
      success_pct: Number((100 * passes / attempts).toFixed(2)),
      click_samples: ms.length, p50_ms: percentile(50), p95_ms: percentile(95)
    };
  });
}

if (require.main === module) {
  try {
    if (process.argv.length !== 3) throw new Error('Usage: node scripts/benchmark.cjs <trials.csv>');
    console.log(JSON.stringify(summarize(readFileSync(process.argv[2], 'utf8')), null, 2));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}

module.exports = { summarize, header };
