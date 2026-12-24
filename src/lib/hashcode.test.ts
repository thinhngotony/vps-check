import test from 'node:test';
import assert from 'node:assert/strict';
import {
  decodeReportHashcode,
  encodeReportHashcode,
  extractHashcodeFromInput,
  HASHCODE_PREFIX,
} from './hashcode.ts';
import { PRESET_PROFILES } from './vps.ts';

test('encodeReportHashcode and decodeReportHashcode roundtrip all presets accurately', () => {
  for (const preset of Object.values(PRESET_PROFILES)) {
    const code = encodeReportHashcode(preset);
    assert.ok(code.startsWith(HASHCODE_PREFIX));
    assert.ok(/^[A-Za-z0-9._-]+$/.test(code), 'hashcode must be strictly URL-safe');

    const decoded = decodeReportHashcode(code);
    assert.equal(decoded.ok, true);
    if (decoded.ok) {
      assert.equal(decoded.report.system.hostname, preset.system.hostname);
      assert.equal(decoded.report.system.arch, preset.system.arch);
      assert.equal(decoded.report.isa.isArm64, preset.isa.isArm64);
      assert.equal(decoded.report.isa.verdict, preset.isa.verdict);
      assert.equal(decoded.report.memory.usedPct, preset.memory.usedPct);
      assert.equal(decoded.report.benchmark.writeSpeed, preset.benchmark.writeSpeed);
      assert.equal(decoded.report.security.securityLabel, preset.security.securityLabel);
    }
  }
});

test('decodeReportHashcode extracts hashcode from full #r= URLs and terminal snippet lines', () => {
  const code = encodeReportHashcode(PRESET_PROFILES['macos-m2']);

  const fromUrl = decodeReportHashcode(`https://vpscheck.example.com/#r=${code}`);
  assert.equal(fromUrl.ok, true);
  if (fromUrl.ok) {
    assert.equal(fromUrl.report.system.hostname, 'macbook-m2pro');
    assert.equal(fromUrl.report.isa.isArm64, true);
  }

  const fromCliLine = decodeReportHashcode(`  Report Code  ${code}  `);
  assert.equal(fromCliLine.ok, true);
  assert.equal(extractHashcodeFromInput(`Report Code ${code}`), code);
});

test('decodeReportHashcode accepts raw --json output and sanitizes unsafe strings/bounds', () => {
  const rawJson = JSON.stringify({
    v: 1,
    h: 'bad\u0000host\n<script>alert(1)</script>',
    os: 'Debian 13',
    c: 999999,
    mp: 150,
    dp: -20,
    v2: true,
    v3: true,
  });

  const decoded = decodeReportHashcode(rawJson);
  assert.equal(decoded.ok, true);
  if (decoded.ok) {
    assert.ok(!decoded.report.system.hostname.includes('\u0000'));
    assert.ok(!decoded.report.system.hostname.includes('\n'));
    assert.equal(decoded.report.system.cores, 2048);
    assert.equal(decoded.report.memory.usedPct, 100);
    assert.equal(decoded.report.storage.usedPct, 0);
  }
});

test('decodeReportHashcode rejects empty, oversized, corrupted, and unsupported payloads', () => {
  assert.equal(decodeReportHashcode('').ok, false);
  assert.equal(decodeReportHashcode('not-a-valid-code').ok, false);
  assert.equal(decodeReportHashcode('vpsc1.!!!invalid!!!').ok, false);
  assert.equal(decodeReportHashcode('vpsc1.' + 'A'.repeat(9000)).ok, false);

  const wrongVersion = 'vpsc1.' + Buffer.from(JSON.stringify({ v: 99, h: 'x' })).toString('base64url');
  assert.equal(decodeReportHashcode(wrongVersion).ok, false);
});

test('hashcode roundtrips APAC/EU regional latencies and UTF-8 metadata cleanly', () => {
  const mac = PRESET_PROFILES['macos-m2'];
  const code = encodeReportHashcode(mac);
  const decoded = decodeReportHashcode(code);
  assert.equal(decoded.ok, true);
  if (decoded.ok) {
    const labels = decoded.report.network.regional.map((r) => `${r.label}:${r.latencyMs}`);
    assert.ok(labels.includes('Singapore:34'));
    assert.ok(labels.includes('Tokyo:64'));
    assert.ok(labels.includes('Frankfurt:162'));
  }
});

test('decodeReportHashcode marks flags unavailable when v2=false and missing list is empty, and strips bidi overrides', () => {
  const payload = JSON.stringify({
    v: 1,
    h: 'srv\u202E01\u200B',
    os: 'Alpine Linux',
    ar: 'x86_64',
    v2: false,
    v3: false,
    ms: '',
  });
  const decoded = decodeReportHashcode(payload);
  assert.equal(decoded.ok, true);
  if (decoded.ok) {
    assert.equal(decoded.report.system.hostname, 'srv01');
    assert.equal(decoded.report.isa.verdict, 'fail');
    assert.ok(decoded.report.isa.verdictMessage.includes('unavailable'));
    assert.equal(decoded.report.isa.v2Flags.every((f) => !f.present), true);
    assert.equal(decoded.report.isa.v3Flags.every((f) => !f.present), true);
  }
});

