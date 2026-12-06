'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const CampaignLaunchEngine = require('./launch_engine.js');

const data = JSON.parse(fs.readFileSync(path.join(__dirname, '../dashboard/replay-data.json'), 'utf8'));
const campaigns = data.campaigns;
const fingerprint = data.provenance.primary_source_sha256;
const create = snapshot => new CampaignLaunchEngine(campaigns, fingerprint, snapshot);
const mutable = value => JSON.parse(JSON.stringify(value));
let tests = 0;
function test(name, fn) {
  fn();
  tests++;
  process.stdout.write('PASS ' + name + '\n');
}

test('UMD exports browser class without DOM, network, secrets or providers', () => {
  const sandbox = {};
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, 'launch_engine.js'), 'utf8'), sandbox);
  assert.equal(typeof sandbox.CampaignLaunchEngine, 'function');
  const engine = new sandbox.CampaignLaunchEngine(campaigns, fingerprint);
  assert.equal(engine.getSnapshot().mode, 'demo');
});

test('double click start and post-completion start create no duplicate run or events', () => {
  const engine = create();
  const started = engine.start(1000);
  assert.deepEqual(engine.start(1000), started);
  const complete = engine.advance(100000);
  assert.equal(complete.run.status, 'complete');
  assert.equal(complete.summary.simulatedCampaigns, 10);
  assert.equal(complete.summary.simulatedContacts, 11275);
  assert.equal(complete.run.events.filter(event => event.type === 'campaign_simulated').length, 10);
  assert.deepEqual(engine.start(200000), complete);
  assert.deepEqual(engine.advance(300000), complete);
});

test('specific deterministic queue timings and ordered audits even after a long pause', () => {
  const engine = create();
  engine.start(0);
  assert.equal(engine.advance(399).summary.simulatingCampaigns, 0);
  assert.equal(engine.advance(400).summary.simulatingCampaigns, 1);
  assert.equal(engine.advance(2599).summary.simulatedCampaigns, 0);
  assert.equal(engine.advance(2600).summary.simulatedCampaigns, 1);
  const complete = engine.advance(8900);
  assert.equal(complete.run.status, 'complete');
  assert.equal(complete.run.completedAt, 8900);
  assert.equal(complete.run.events.length, 22);
  assert.ok(complete.run.events.every((event, index, events) => index === 0 || events[index - 1].at <= event.at));
});

test('restore and advance catch up elapsed time with the same final audit as continuous playback', () => {
  const first = create();
  first.start(1000);
  const mid = first.advance(4400);
  const restored = create(mutable(mid));
  assert.deepEqual(restored.getSnapshot(), mid);
  const resumed = restored.advance(20000);
  assert.deepEqual(resumed, first.advance(20000));
});

test('cancel and retry retain simulated rows and never simulate a campaign twice', () => {
  const engine = create();
  engine.start(1000);
  const cancelled = engine.cancel(4000);
  assert.equal(cancelled.run.status, 'cancelled');
  assert.ok(cancelled.summary.simulatedCampaigns > 0);
  assert.ok(cancelled.summary.cancelledCampaigns > 0);
  const already = cancelled.run.campaigns.filter(row => row.status === 'simulated');
  const cancelledAgain = engine.cancel(5000);
  assert.deepEqual(cancelledAgain, cancelled);
  const retry = engine.retryCancelled(6000);
  assert.equal(retry.run.status, 'running');
  assert.deepEqual(engine.retryCancelled(6000), retry);
  already.forEach(row => assert.deepEqual(retry.run.campaigns.find(other => row.campaignId === other.campaignId), row));
  assert.deepEqual(create(retry).advance(30000), engine.advance(30000));
  const complete = engine.getSnapshot();
  const simulatedIds = complete.run.events.filter(event => event.type === 'campaign_simulated').map(event => event.campaignId);
  assert.equal(new Set(simulatedIds).size, campaigns.length);
  assert.equal(simulatedIds.length, campaigns.length);
  assert.equal(complete.summary.simulatedContacts, 11275);
});

test('cancel advances elapsed rows first; already completed simulation stays complete', () => {
  const engine = create();
  engine.start(0);
  const snapshot = engine.cancel(9000);
  assert.equal(snapshot.run.status, 'complete');
  assert.equal(snapshot.summary.cancelledCampaigns, 0);
  assert.deepEqual(engine.retryCancelled(10000), snapshot);
});

test('snapshots and summaries are deep immutable copies; reset is explicit', () => {
  const engine = create();
  const snapshot = engine.start(0);
  assert.throws(() => { snapshot.run.campaigns[0].contacts = 999; }, TypeError);
  assert.throws(() => { snapshot.run.events.push({}); }, TypeError);
  assert.equal(engine.getSnapshot().run.campaigns[0].contacts, campaigns[0].scored.contacts);
  const summary = engine.getSummary();
  assert.throws(() => { summary.simulatedContacts = 1; }, TypeError);
  assert.equal(engine.reset().run, null);
  assert.equal(engine.start(100000).run.startedAt, 100000);
});

test('tampered official IDs, counts, channels, contacts, costs, mode, plan and event order are rejected atomically', () => {
  const engine = create();
  const valid = engine.start(1000);
  const mutations = [
    value => { value.version = 2; },
    value => { value.mode = 'live'; },
    value => { value.planKey += '-other'; },
    value => { value.run.campaigns.pop(); },
    value => { value.run.campaigns[0].campaignId = 'invented'; },
    value => { value.run.campaigns[0].channel = 'sms'; },
    value => { value.run.campaigns[0].contacts += 1; },
    value => { value.run.campaigns[0].cost += 1; },
    value => { value.run.campaigns[0].beginsAt += 1; },
    value => { value.run.campaigns[0].simulatedAt = 1234; },
    value => { value.run.events[0].sequence = 2; },
    value => { value.run.events[0].message = 'Actually delivered'; },
    value => { value.run.events[0].at = Infinity; },
    value => { value.run.events[0].recipientId = 'synthetic-recipient'; },
    value => { value.summary.simulatedContacts = 100; },
    value => { value.run.status = 'complete'; }
  ];
  mutations.forEach(mutate => {
    const bad = mutable(valid);
    mutate(bad);
    assert.throws(() => engine.restore(bad), /Invalid demo state/);
    assert.deepEqual(engine.getSnapshot(), valid);
  });
  assert.throws(() => new CampaignLaunchEngine(campaigns, 'different-plan', valid), /plan mismatch/);
});

test('timestamp bounds, backwards clocks and duplicate simulated events are handled', () => {
  const engine = create();
  for (const now of [-1, NaN, Infinity, '1000', Number.MAX_SAFE_INTEGER]) assert.throws(() => engine.start(now));
  engine.start(1000);
  const current = engine.advance(4000);
  assert.deepEqual(engine.advance(2000), current);
  const completed = mutable(engine.advance(20000));
  const target = completed.run.events.find(event => event.type === 'campaign_simulated');
  const duplicate = { ...target, sequence: completed.run.nextSequence++, id: completed.run.id + ':event:' + completed.run.events.length + 1, at: completed.run.updatedAt };
  completed.run.events.push(duplicate);
  assert.throws(() => create(completed), /Invalid demo state/);
});

test('audit log cap survives repeated cancellation/retry, then durable restore', () => {
  const engine = create();
  engine.start(1000);
  for (let i = 0; i < 25; i++) {
    engine.cancel(1000 + i * 10);
    engine.retryCancelled(1001 + i * 10);
  }
  const value = engine.getSnapshot();
  assert.equal(value.run.events.length, 200);
  assert.ok(value.run.events[0].sequence > 1);
  assert.deepEqual(create(value).getSnapshot(), value);
  assert.equal(create(value).advance(50000).summary.simulatedCampaigns, 10);
});

test('source mutation after construction cannot change engine input aggregates', () => {
  const official = mutable(campaigns);
  const engine = new CampaignLaunchEngine(official, fingerprint);
  official[0].scored.contacts = 1;
  official[0].channel = 'sms';
  assert.equal(engine.start(0).run.campaigns[0].contacts, campaigns[0].scored.contacts);
  assert.equal(engine.getSnapshot().run.campaigns[0].channel, campaigns[0].channel);
});

process.stdout.write('\n' + tests + ' launch-engine checks passed. No network requests or deliveries.\n');
