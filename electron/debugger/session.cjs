const fs = require('node:fs/promises');
const path = require('node:path');
const { isDeepStrictEqual } = require('node:util');
const { Receiver } = require('./receiver.cjs');
const { readProject, signature, idFor, selectCalls, needsActivation, migrateLayout, clearSelections,
  sampleRoutes, sampledFrames, randomUUID } = require('./project.cjs');
const { submitActivation } = require('./control.cjs');

const defaultLayout = () => [{ id: 'main', name: '数据变化窗口', calls: [] }];
const directoryTimeout = 3500;

class DebuggerSession {
  constructor(lua, preferencesFile, publish) {
    this.lua = lua;
    this.preferencesFile = preferencesFile;
    this.publish = publish;
    this.receiver = new Receiver(error => publish('notice', error));
    this.queue = Promise.resolve();
    this.routes = new Map();
    this.reset();
  }

  reset() {
    this.root = '';
    this.project = null;
    this.revision = '';
    this.diskSignature = '';
    this.initialError = '';
    this.entered = false;
    this.directory = undefined;
    this.routes.clear();
    this.receiver.buffer.clear();
  }

  run(task) {
    const result = this.queue.then(task);
    this.queue = result.catch(() => {});
    return result;
  }

  async savePreferences() {
    await fs.mkdir(path.dirname(this.preferencesFile), { recursive: true });
    const temporary = this.preferencesFile + '.tmp';
    await fs.writeFile(temporary, JSON.stringify(this.prefs));
    await fs.rename(temporary, this.preferencesFile);
  }

  layout() {
    const panels = migrateLayout(this.prefs.projects[this.root]?.layout || defaultLayout());
    return panels.length ? panels : defaultLayout();
  }

  snapshot() {
    if (!this.root) throw Error('请先打开调试工作区');
    const layout = this.layout();
    return { root: this.root, project: this.project, layout: this.entered ? layout : clearSelections(layout),
      port: this.receiver.port, revision: this.revision, entered: this.entered, initialError: this.initialError };
  }

  publishWorkspace() {
    const state = this.snapshot();
    this.routes = this.entered ? sampleRoutes(state.layout, state.project) : new Map();
    this.publish('workspace', state);
    return state;
  }

  async refresh() {
    const stamp = await signature(this.root);
    if (stamp === this.diskSignature) return;
    const next = await readProject(this.root, this.lua);
    this.diskSignature = stamp;
    if (isDeepStrictEqual(this.project, next)) return;
    if (this.project.session !== next.session) {
      this.entered = false;
      this.directory = undefined;
      this.clearCache();
    }
    this.project = next;
    this.revision = randomUUID();
    this.publishWorkspace();
  }

  open(root) {
    return this.run(async () => {
      if (root === this.root) return this.snapshot();
      const stamp = await signature(root);
      const project = await readProject(root, this.lua);
      const cleanupError = await this.closeWorkspace();
      try {
        const saved = JSON.parse(await fs.readFile(this.preferencesFile, 'utf8'));
        this.prefs = { ...saved, projects: saved.projects || {} };
      } catch {
        this.prefs = { projects: {} };
      }
      this.root = root;
      this.project = project;
      this.diskSignature = stamp;
      this.revision = randomUUID();
      this.initialError = cleanupError || '';
      try {
        await this.receiver.listen(this.prefs.projects[root]?.port || project.activation.Port || 19090);
      } catch (error) {
        this.initialError = [this.initialError, error.message].filter(Boolean).join('\n');
      }
      this.batchTimer = setInterval(() => this.dispatchFrames(), 4);
      this.refreshTimer = setInterval(() => {
        if (this.refreshing) return;
        this.refreshing = true;
        this.run(() => this.root && this.refresh()).catch(error => {
          if (this.diskSignature !== 'failed') this.publish('notice', error.message);
          this.diskSignature = 'failed';
        }).finally(() => { this.refreshing = false; });
      }, 1200);
      return this.snapshot();
    });
  }

  dispatchFrames() {
    if (this.editing || !this.project) return;
    const batch = this.receiver.buffer.drain();
    if (!batch.length) return;
    const { session } = this.project;
    for (const frame of batch) {
      if (frame.session !== session || !frame.directory || (this.directory && frame.frame <= this.directory.frame)) continue;
      const objects = new Map();
      for (const { Branch, ObjectId } of frame.directory) {
        if (!objects.has(Branch)) objects.set(Branch, new Set());
        objects.get(Branch).add(ObjectId);
      }
      this.directory = { frame: frame.frame, received: Date.now(), objects };
    }
    const frames = sampledFrames(batch, session, this.routes, this.isOnline() ? this.directory.objects : new Map());
    if (frames.length) this.publish('frames', frames);
  }

  isOnline() {
    return this.directory && Date.now() - this.directory.received < directoryTimeout;
  }

  change(input, entering = false) {
    return this.run(async () => {
      this.dispatchFrames();
      if (entering && !this.isOnline()) throw Error('等待当前游戏会话上线');
      this.editing = true;
      try {
        return await this.edit(entering ? { ...input, layout: this.layout() } : input, entering);
      } finally {
        this.editing = false;
        this.dispatchFrames();
      }
    });
  }

  async edit(input, entering = false) {
    if (!this.project || input.root !== this.root || input.session !== this.project.session || input.revision !== this.revision)
      throw Error('工作区已更新，请重新操作');
    if (entering && this.entered) return this.snapshot();
    const layout = this.entered && !entering ? input.layout : clearSelections(input.layout);
    const desired = selectCalls(layout, this.project.catalog, this.project.session);
    const previous = this.prefs.projects[this.root] || {};
    const owned = { ...previous.owned };
    for (const panel of previous.layout ?? this.layout()) for (const call of panel.calls) owned[idFor(call)] = true;
    const nextOwned = Object.fromEntries(desired.map(call => [call.Id, true]));
    let applied;
    if (previous.unconfirmedSession === input.session || needsActivation(this.project.activation, desired, owned, input.endpoint)) {
      // Retain ownership if the game applies an update but its receipt is lost.
      this.prefs.projects[this.root] = { ...previous, owned: { ...owned, ...nextOwned }, unconfirmedSession: input.session };
      try {
        await this.savePreferences();
        applied = await submitActivation(input.session, { desired, owned, endpoint: input.endpoint });
      } catch (error) {
        if (!error.deliveryUnknown) {
          this.prefs.projects[this.root] = previous;
          await this.savePreferences().catch(console.error);
        }
        this.diskSignature = '';
        throw error;
      }
      this.project = { ...this.project, activation: applied.activation };
      this.diskSignature = '';
    }
    const recovery = this.prefs.projects[this.root];
    this.prefs.projects[this.root] = { port: previous.port, layout, owned: nextOwned };
    try {
      await this.savePreferences();
    } catch (error) {
      this.prefs.projects[this.root] = recovery;
      if (applied) {
        this.revision = randomUUID();
        this.publishWorkspace();
      }
      throw error;
    }
    this.revision = randomUUID();
    if (entering) this.entered = true;
    return { ...this.publishWorkspace(), appliedAfterFrame: applied?.frame };
  }

  setPort(port) {
    return this.run(async () => {
      this.snapshot();
      if (this.receiver.port === port && port !== 0) return this.snapshot();
      await this.receiver.listen(port);
      this.initialError = '';
      this.directory = undefined;
      this.clearCache();
      this.prefs.projects[this.root] = { ...this.prefs.projects[this.root], port };
      await this.savePreferences();
      return this.publishWorkspace();
    });
  }

  clearCache() {
    this.receiver.buffer.clear();
    this.publish('cache-cleared');
  }

  close() {
    return this.run(() => this.closeWorkspace());
  }

  async closeWorkspace() {
    clearInterval(this.batchTimer);
    clearInterval(this.refreshTimer);
    this.receiver.close();
    try {
      if (this.entered) {
        const { root, project, revision, layout } = this.snapshot();
        await this.edit({ root, session: project.session, revision, layout: clearSelections(layout) });
      }
    } catch (error) {
      // The saved ownership lets the next session reconcile these subscriptions.
      return error.message;
    } finally {
      this.reset();
    }
  }
}

module.exports = { DebuggerSession };
