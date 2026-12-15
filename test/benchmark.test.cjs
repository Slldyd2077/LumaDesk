'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { summarize, header } = require('../scripts/benchmark.cjs');

const csv = (...rows) => [header, ...rows].join('\n');
const row = 'a,1,LumaDesk,0.1.0,0.1.0,macos,windows,lan,direct,1080p,human,click,pass,33.5';

test('empty template is not benchmark evidence', () => {
  const template = readFileSync(join(__dirname, '../docs/trial.csv'), 'utf8');
  assert.equal(template.trim(), header);
  assert.throws(() => summarize(template), /No trials/);
  for (const input of ['', row, header + ',trial', header.replace('trial', 'run')]) {
    assert.throws(() => summarize(input), /Line 1/);
  }
});

test('nearest rank, numeric sort, pooling and failures in denominator', () => {
  const samples = Array.from({ length: 20 }, (_, n) =>
    row.replace('a,1,', `a,${n + 1},`).replace('33.5', String(20 - n)));
  const failed = row.replace('a,1,', 'b,1,').replace('pass,33.5', 'fail,');
  const [out] = summarize('\uFEFF' + csv(...samples, failed).replaceAll('\n', '\r\n') + '\r\n');
  assert.equal(out.runs, 2);
  assert.equal(out.attempts, 21);
  assert.equal(out.passes, 20);
  assert.equal(out.failures, 1);
  assert.equal(out.success_pct, 95.24);
  assert.equal(out.click_samples, 20);
  assert.equal(out.p50_ms, 10);
  assert.equal(out.p95_ms, 19);
});

test('keep versions, directions, networks, products and tasks separate', () => {
  const records = [row, row.replace('LumaDesk', 'UU'), row.replace('0.1.0', '0.1.1'),
    row.replace('0.1.0,macos', '0.2.0,macos'), row.replace('macos,windows', 'windows,macos'),
    row.replace('lan', 'wan'), row.replace('direct', 'relay'), row.replace('1080p', '2160p'),
    row.replace('human,click,pass,33.5', 'skydive,agent,pass,'),
    row.replace('pass,33.5', 'fail,').replace('macos', 'windows')];
  const out = summarize(csv(...records.map((r, i) => r.replace('a,1,', `run${i},1,`))));
  assert.equal(out.length, records.length);
  assert.equal(out[0].p50_ms, 33.5);
  assert.equal(out.at(-2).p50_ms, null);
  assert.equal(out.at(-1).p95_ms, null);
  assert.equal(out.at(-1).success_pct, 0);
});

test('reject malformed or missing data before returning a report', () => {
  for (const invalid of ['', row + ',', row.replace('lan', ''), row.replace('lan', '"lan"'),
    row.replace('direct', 'local'), row.replace('pass', 'skip'), row.replace('pass', 'fail'),
    row.replace('click', 'grid'), row.replace('click,pass,33.5', 'agent,pass,'),
    row.replace('macos', 'windows').replace('human', 'skydive'),
    row.replace(',1,', ',0,'), row.replace(',1,', ',01,'),
    ...['', '-10', '0', '1e2', '2000.01', 'NaN', 'Infinity'].map(n => row.replace('33.5', n))]) {
    assert.throws(() => summarize(csv(invalid, row.replace('a,1,', 'b,1,'))), /Line 2/);
  }
  assert.throws(() => summarize(csv(row, row)), /duplicate/);
  assert.throws(() => summarize(csv(row, row.replace(',1,', ',3,'))), /missing trial 2/);
  assert.throws(() => summarize(csv(row, row.replace(',1,', ',2,').replace('lan', 'wan'))), /changed/);
});

test('local measurements use one computer and no network', () => {
  const baseline = 'local1,1,local,1.0,1.0,windows,windows,local,local,desk,human,click,pass,9';
  const [out] = summarize(csv(baseline));
  assert.equal(out.p95_ms, 9);
  assert.equal(out.route, 'local');
  assert.throws(() => summarize(csv(baseline.replace('windows', 'macos'))), /local baseline/);
  assert.throws(() => summarize(csv(baseline.replace('local,local', 'lan,local'))), /local baseline/);
});

test('the adaptive Windows table matches every reported run in both languages', () => {
  const records = require('../docs/benchmarks/2026-12-15-windows-motion.json')
  assert.deepEqual(records.map(group=>group.samples.length),[8,12,8,2,8,6])
  const automatic = records.find(group=>group.group==='adaptive').samples
  const range = values => [Math.min(...values),Math.max(...values)].map(n=>n.toFixed(1)).join('–')
  const repeats = records.find(group=>group.group==='adaptive-repeat').samples
  const both=[...automatic,...repeats]
  assert.equal(both.length,16)
  assert.equal(both.filter(x=>x.presentedFps>30).length,15)
  const exception=both.find(x=>x.presentedFps<=30)
  assert.equal(exception.presentedFps,10.8)
  assert.equal(exception.wheelToVideoMs.p50,155.1)
  for (const doc of ['latency.md','latency.zh-CN.md']) {
    const text=readFileSync(join(__dirname,'../docs',doc),'utf8')
    for (const observation of ['15/16','10.8','155.1']) assert.ok(text.includes(observation))
  }
  for (const width of [1920,2560]) {
    const samples = automatic.filter(x=>x.sourceWidth===width)
    assert.equal(samples.length,4)
    for (const x of samples) {
      assert.equal(x.fixedProbe,undefined)
      assert.equal(x.wheelToVideoMs.samples,20)
      assert.ok(x.callbacksFps>30 && x.presentedFps>30)
      assert.equal(x.width,1280)
    }
    const fields = [range(samples.map(x=>x.presentedFps)),range(samples.map(x=>x.wheelToVideoMs.p50)),
      range(samples.map(x=>x.wheelToVideoMs.p95))]
    for (const file of ['latency.zh-CN.md','latency.md']) {
      const md=readFileSync(join(__dirname,'../docs',file),'utf8')
      const row=md.split('\n').find(line=>line.startsWith('| '+width+' × ') && line.includes('| 1280 × ') && line.includes(fields[0]))
      assert.ok(row && fields.every(value=>row.includes(value)))
    }
  }
})
