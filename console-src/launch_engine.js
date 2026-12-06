(function (root, factory) {
  'use strict';
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.CampaignLaunchEngine = factory();
}(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  // This engine only changes local DEMO state. No networking or delivery exists.
  var VERSION = 1;
  var EVENT_LIMIT = 200;
  var MAX_TIME = Number.MAX_SAFE_INTEGER - 100000;
  var ROW_STATES = ['queued', 'simulating', 'simulated', 'cancelled'];
  var EVENT_TYPES = ['run_started', 'campaign_simulating', 'campaign_simulated',
    'campaign_cancelled', 'run_cancelled', 'run_complete', 'run_retried'];

  function fail(message) { throw new Error('Invalid demo state: ' + message); }
  function isObject(value) { return !!value && typeof value === 'object' && !Array.isArray(value); }
  function integer(value, min, max) {
    return Number.isSafeInteger(value) && value >= min && value <= max;
  }
  function timestamp(value) {
    if (!integer(value, 0, MAX_TIME)) fail('timestamp must be a safe nonnegative integer');
    return value;
  }
  function clone(value) { return JSON.parse(JSON.stringify(value)); }
  function freeze(value) {
    if (value && typeof value === 'object') {
      Object.keys(value).forEach(function (key) { freeze(value[key]); });
      Object.freeze(value);
    }
    return value;
  }
  function exactKeys(value, keys) {
    if (!isObject(value)) return false;
    var actual = Object.keys(value).sort();
    return actual.join('|') === keys.slice().sort().join('|');
  }
  function same(a, b) { return JSON.stringify(a) === JSON.stringify(b); }
  function eventMessage(type, index) {
    if (type === 'run_started') return 'DEMO simulation started. No customers or providers are contacted.';
    if (type === 'campaign_simulating') return 'Campaign ' + index + ' is simulating in this browser only.';
    if (type === 'campaign_simulated') return 'Campaign ' + index + ' marked simulated; no delivery occurred.';
    if (type === 'campaign_cancelled') return 'Campaign ' + index + ' demo simulation cancelled.';
    if (type === 'run_cancelled') return 'DEMO simulation cancelled. Already simulated rows are retained.';
    if (type === 'run_complete') return 'DEMO simulation complete. These are simulated contacts, not deliveries.';
    if (type === 'run_retried') return 'Cancelled demo rows requeued. Previously simulated rows will not run again.';
    fail('unknown event');
  }
  function normalizedCampaigns(campaigns) {
    if (!Array.isArray(campaigns) || !campaigns.length || campaigns.length > 100) fail('campaign list');
    var ids = new Set();
    var indices = new Set();
    return campaigns.map(function (campaign) {
      if (!isObject(campaign) || !isObject(campaign.scored)) fail('official campaign record');
      if (typeof campaign.id !== 'string' || !/^[A-Za-z0-9_-]{1,240}$/.test(campaign.id)) fail('official campaign ID');
      if (!integer(campaign.index, 1, 100) || indices.has(campaign.index) || ids.has(campaign.id)) fail('duplicate campaign');
      if (typeof campaign.channel !== 'string' || !/^[a-z][a-z0-9_]{0,39}$/.test(campaign.channel)) fail('official channel');
      if (!integer(campaign.scored.contacts, 1, 1000000) || !integer(campaign.scored.cost, 0, 1000000000)) fail('official audience or cost');
      ids.add(campaign.id);
      indices.add(campaign.index);
      return { campaignId: campaign.id, index: campaign.index, channel: campaign.channel,
        contacts: campaign.scored.contacts, cost: campaign.scored.cost };
    });
  }
  function summary(official, run) {
    var value = { totalCampaigns: official.length,
      totalContacts: official.reduce(function (n, campaign) { return n + campaign.contacts; }, 0),
      simulatedCampaigns: 0, simulatedContacts: 0, pendingCampaigns: 0, pendingContacts: 0,
      cancelledCampaigns: 0, cancelledContacts: 0, queuedCampaigns: 0, simulatingCampaigns: 0 };
    if (run) run.campaigns.forEach(function (row) {
      if (row.status === 'simulated') { value.simulatedCampaigns++; value.simulatedContacts += row.contacts; }
      else if (row.status === 'cancelled') { value.cancelledCampaigns++; value.cancelledContacts += row.contacts; }
      else {
        value.pendingCampaigns++; value.pendingContacts += row.contacts;
        if (row.status === 'queued') value.queuedCampaigns++;
        else value.simulatingCampaigns++;
      }
    });
    return value;
  }
  function schedule(row, at, position, attempt) {
    row.status = 'queued';
    row.queuedAt = at;
    row.queuePosition = position;
    row.beginsAt = at + 400 + position * 700;
    row.completesAt = row.beginsAt + 2200 + (position % 3) * 350;
    row.simulatedAt = null;
    row.cancelledAt = null;
    row.attempt = attempt;
  }

  function CampaignLaunchEngine(campaigns, planFingerprint, persistedSnapshot) {
    if (!(this instanceof CampaignLaunchEngine)) return new CampaignLaunchEngine(campaigns, planFingerprint, persistedSnapshot);
    if (typeof planFingerprint !== 'string' || !/^[A-Za-z0-9_.:-]{1,160}$/.test(planFingerprint)) fail('plan fingerprint');
    this._official = freeze(normalizedCampaigns(campaigns));
    this._planKey = 'pallipalli-demo-v1:' + planFingerprint;
    this._run = null;
    if (persistedSnapshot !== undefined && persistedSnapshot !== null) this.restore(persistedSnapshot);
  }

  CampaignLaunchEngine.prototype.getSnapshot = function () {
    return freeze(clone({ version: VERSION, mode: 'demo', planKey: this._planKey,
      run: this._run, summary: summary(this._official, this._run) }));
  };
  CampaignLaunchEngine.prototype.getSummary = function () {
    return freeze(summary(this._official, this._run));
  };
  CampaignLaunchEngine.prototype._append = function (type, at, row) {
    var sequence = this._run.nextSequence++;
    this._run.events.push({ id: this._run.id + ':event:' + sequence, sequence: sequence,
      at: at, type: type, campaignId: row ? row.campaignId : null,
      message: eventMessage(type, row ? row.index : null) });
    if (this._run.events.length > EVENT_LIMIT) this._run.events.splice(0, this._run.events.length - EVENT_LIMIT);
  };
  CampaignLaunchEngine.prototype.start = function (now) {
    timestamp(now);
    if (this._run) return this._run.status === 'running' ? this.advance(now) : this.getSnapshot();
    this._run = { id: 'demo-' + now, status: 'running', startedAt: now, updatedAt: now,
      completedAt: null, attempt: 1, campaigns: this._official.map(function (official, position) {
        var row = clone(official);
        schedule(row, now, position, 1);
        return row;
      }), events: [], nextSequence: 1 };
    this._append('run_started', now, null);
    return this.getSnapshot();
  };
  CampaignLaunchEngine.prototype.advance = function (now) {
    timestamp(now);
    if (!this._run || this._run.status !== 'running') return this.getSnapshot();
    now = Math.max(now, this._run.updatedAt);
    var due = [];
    this._run.campaigns.forEach(function (row, position) {
      if (row.status === 'queued' && row.beginsAt <= now) due.push({ type: 'campaign_simulating', at: row.beginsAt, row: row, position: position, order: 0 });
      if ((row.status === 'queued' || row.status === 'simulating') && row.completesAt <= now) due.push({ type: 'campaign_simulated', at: row.completesAt, row: row, position: position, order: 1 });
    });
    due.sort(function (a, b) { return a.at - b.at || a.order - b.order || a.position - b.position; });
    due.forEach(function (event) {
      if (event.type === 'campaign_simulating') event.row.status = 'simulating';
      else { event.row.status = 'simulated'; event.row.simulatedAt = event.at; }
      this._append(event.type, event.at, event.row);
    }, this);
    this._run.updatedAt = now;
    if (this._run.campaigns.every(function (row) { return row.status === 'simulated'; })) {
      this._run.status = 'complete';
      this._run.completedAt = Math.max.apply(null, this._run.campaigns.map(function (row) { return row.simulatedAt; }));
      this._append('run_complete', this._run.completedAt, null);
    }
    return this.getSnapshot();
  };
  CampaignLaunchEngine.prototype.cancel = function (now) {
    timestamp(now);
    this.advance(now);
    if (!this._run || this._run.status !== 'running') return this.getSnapshot();
    now = Math.max(now, this._run.updatedAt);
    this._run.campaigns.forEach(function (row) {
      if (row.status === 'queued' || row.status === 'simulating') {
        row.status = 'cancelled';
        row.cancelledAt = now;
        this._append('campaign_cancelled', now, row);
      }
    }, this);
    this._run.status = 'cancelled';
    this._run.updatedAt = now;
    this._append('run_cancelled', now, null);
    return this.getSnapshot();
  };
  CampaignLaunchEngine.prototype.retryCancelled = function (now) {
    timestamp(now);
    if (!this._run || this._run.status !== 'cancelled') return this.getSnapshot();
    now = Math.max(now, this._run.updatedAt);
    this._run.attempt++;
    var position = 0;
    this._run.campaigns.forEach(function (row) {
      if (row.status === 'cancelled') schedule(row, now, position++, this._run.attempt);
    }, this);
    this._run.status = 'running';
    this._run.updatedAt = now;
    this._run.completedAt = null;
    this._append('run_retried', now, null);
    return this.getSnapshot();
  };
  CampaignLaunchEngine.prototype.reset = function () {
    this._run = null;
    return this.getSnapshot();
  };

  CampaignLaunchEngine.prototype.restore = function (snapshot) {
    if (!exactKeys(snapshot, ['version', 'mode', 'planKey', 'run', 'summary']) || snapshot.version !== VERSION || snapshot.mode !== 'demo' || snapshot.planKey !== this._planKey) fail('version, mode or plan mismatch');
    var candidate;
    try { candidate = clone(snapshot); } catch (_error) { fail('snapshot is not serializable'); }
    var run = candidate.run;
    if (run !== null) {
      if (!exactKeys(run, ['id', 'status', 'startedAt', 'updatedAt', 'completedAt', 'attempt', 'campaigns', 'events', 'nextSequence'])) fail('run fields');
      timestamp(run.startedAt); timestamp(run.updatedAt);
      if (run.updatedAt < run.startedAt || run.id !== 'demo-' + run.startedAt || !integer(run.attempt, 1, 1000000)) fail('run identity or times');
      if (['running', 'complete', 'cancelled'].indexOf(run.status) < 0) fail('run status');
      if (!Array.isArray(run.campaigns) || run.campaigns.length !== this._official.length) fail('campaign count');
      var rowMap = new Map();
      run.campaigns.forEach(function (row, position) {
        var official = this._official[position];
        if (!exactKeys(row, ['campaignId', 'index', 'channel', 'contacts', 'cost', 'status', 'queuedAt', 'queuePosition', 'beginsAt', 'completesAt', 'simulatedAt', 'cancelledAt', 'attempt'])) fail('campaign fields');
        ['campaignId', 'index', 'channel', 'contacts', 'cost'].forEach(function (key) {
          if (row[key] !== official[key]) fail('official campaign aggregate mismatch');
        });
        if (ROW_STATES.indexOf(row.status) < 0 || !integer(row.attempt, 1, run.attempt) || !integer(row.queuePosition, 0, run.campaigns.length - 1)) fail('campaign status or attempt');
        timestamp(row.queuedAt); timestamp(row.beginsAt); timestamp(row.completesAt);
        if (row.queuedAt < run.startedAt || row.queuedAt > run.updatedAt || row.beginsAt !== row.queuedAt + 400 + row.queuePosition * 700 || row.completesAt !== row.beginsAt + 2200 + (row.queuePosition % 3) * 350) fail('campaign schedule');
        if (row.attempt === 1 && (row.queuedAt !== run.startedAt || row.queuePosition !== position)) fail('initial campaign schedule');
        if (row.status === 'simulated') {
          if (row.simulatedAt !== row.completesAt || row.simulatedAt > run.updatedAt || row.cancelledAt !== null) fail('simulated checkpoint');
        } else {
          if (row.simulatedAt !== null) fail('unsimulated row has simulated timestamp');
          if (row.status === 'cancelled') {
            timestamp(row.cancelledAt);
            if (row.cancelledAt < row.queuedAt || row.cancelledAt >= row.completesAt || row.cancelledAt > run.updatedAt) fail('cancellation checkpoint');
          } else {
            if (row.cancelledAt !== null) fail('active row has cancellation timestamp');
            if (row.status === 'queued' && run.updatedAt >= row.beginsAt) fail('queued row is overdue');
            if (row.status === 'simulating' && (run.updatedAt < row.beginsAt || run.updatedAt >= row.completesAt)) fail('simulating checkpoint');
          }
        }
        rowMap.set(row.campaignId, row);
      }, this);
      var allSimulated = run.campaigns.every(function (row) { return row.status === 'simulated'; });
      var anyPending = run.campaigns.some(function (row) { return row.status === 'queued' || row.status === 'simulating'; });
      var anyCancelled = run.campaigns.some(function (row) { return row.status === 'cancelled'; });
      if ((run.status === 'complete' && (!allSimulated || run.completedAt !== Math.max.apply(null, run.campaigns.map(function (row) { return row.simulatedAt; })))) ||
          (run.status !== 'complete' && run.completedAt !== null) ||
          (run.status === 'running' && (!anyPending || anyCancelled)) ||
          (run.status === 'cancelled' && (anyPending || !anyCancelled))) fail('inconsistent run status');
      if (!Array.isArray(run.events) || !run.events.length || run.events.length > EVENT_LIMIT || !integer(run.nextSequence, 2, Number.MAX_SAFE_INTEGER)) fail('audit log bounds');
      var previousSequence = run.events[0].sequence - 1;
      var previousAt = run.startedAt;
      var simulated = new Set();
      run.events.forEach(function (event) {
        if (!exactKeys(event, ['id', 'sequence', 'at', 'type', 'campaignId', 'message']) || !integer(event.sequence, 1, Number.MAX_SAFE_INTEGER) || event.sequence !== previousSequence + 1 || event.id !== run.id + ':event:' + event.sequence || EVENT_TYPES.indexOf(event.type) < 0) fail('audit identity or order');
        timestamp(event.at);
        if (event.at < previousAt || event.at > run.updatedAt) fail('audit time order');
        var row = event.campaignId === null ? null : rowMap.get(event.campaignId);
        if (event.type.indexOf('campaign_') === 0 ? !row : event.campaignId !== null) fail('audit campaign ID');
        if (event.message !== eventMessage(event.type, row ? row.index : null)) fail('audit message');
        if (event.type === 'campaign_simulated') {
          if (simulated.has(event.campaignId) || row.status !== 'simulated' || row.simulatedAt !== event.at) fail('duplicate or inconsistent simulated event');
          simulated.add(event.campaignId);
        }
        previousSequence = event.sequence;
        previousAt = event.at;
      });
      if (run.nextSequence !== previousSequence + 1) fail('next audit sequence');
      if (run.events[0].sequence === 1 && (run.events[0].type !== 'run_started' || run.events[0].at !== run.startedAt)) fail('initial audit event');
      var last = run.events[run.events.length - 1];
      if (run.status === 'complete' && (last.type !== 'run_complete' || last.at !== run.completedAt)) fail('completion audit');
      if (run.status === 'cancelled' && (last.type !== 'run_cancelled' || last.at !== run.updatedAt)) fail('cancellation audit');
    }
    if (!same(candidate.summary, summary(this._official, run))) fail('summary mismatch');
    this._run = run;
    return this.getSnapshot();
  };

  CampaignLaunchEngine.VERSION = VERSION;
  CampaignLaunchEngine.EVENT_LIMIT = EVENT_LIMIT;
  return CampaignLaunchEngine;
}));
