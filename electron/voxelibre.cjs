const fs = require('node:fs/promises');
const { createReadStream } = require('node:fs');
const { createHash, randomUUID } = require('node:crypto');
const path = require('node:path');
const { execFile, spawn } = require('node:child_process');
const { promisify } = require('node:util');

const extract = promisify(execFile);
const engine = 'luanti-5.18.1-win64';
const game = 'voxelibre-0.92.4';
const checksums = {
  [engine]: 'f83e985f3cad0ea69bc121086a15f2fdb726f282ff5e429fe998df91fa33d2fc',
  [game]: '6215d4da27900874959ff586fb266091be3d4161b9d4f5d27ce0d0cdc49f1af2',
};

async function unpack(archives, name, destination) {
  const archive = path.join(archives, name + '.zip');
  const hash = createHash('sha256');
  for await (const bytes of createReadStream(archive)) hash.update(bytes);
  if (hash.digest('hex') !== checksums[name]) throw Error('游戏包校验失败：' + archive);
  const tar = path.join(process.env.SystemRoot, 'System32', 'tar.exe');
  await extract(tar, ['-xf', archive, '-C', destination], { windowsHide: true });
}

async function prepareGame(archives, profile) {
  const installed = path.join(profile, engine + '-' + game);
  const executable = path.join(installed, 'bin', 'luanti.exe');
  try {
    await fs.access(executable);
    return executable;
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }

  const worlds = path.join(profile, 'worlds');
  await fs.mkdir(worlds, { recursive: true });
  const staging = await fs.mkdtemp(path.join(profile, '.install-'));
  try {
    await unpack(archives, engine, staging);
    const root = path.join(staging, engine);
    const games = path.join(root, 'games');
    await fs.mkdir(games, { recursive: true });
    await unpack(archives, game, games);
    await fs.access(path.join(games, 'mineclone2', 'game.conf'));
    // The upstream portable binary always creates worlds beside its executable.
    await fs.symlink(worlds, path.join(root, 'worlds'), 'junction');
    try {
      await fs.rename(root, installed);
    } catch (error) {
      // Another editor may have finished installing the same verified bundle.
      await fs.access(executable).catch(() => { throw error; });
    }
  } finally {
    await fs.rm(staging, { recursive: true, force: true });
  }
  return executable;
}

async function readOptional(file, encoding = 'utf8') {
  try {
    return await fs.readFile(file, encoding);
  } catch (error) {
    if (error.code === 'ENOENT') return null;
    throw error;
  }
}

async function replaceFile(file, text) {
  const temp = file + '.' + randomUUID() + '.tmp';
  try {
    await fs.writeFile(temp, text, { flag: 'wx' });
    await fs.rename(temp, file);
  } finally {
    await fs.rm(temp, { force: true });
  }
}

async function findChineseFont() {
  const folders = [path.join(process.env.SystemRoot, 'Fonts')];
  if (process.env.LOCALAPPDATA) folders.push(path.join(process.env.LOCALAPPDATA, 'Microsoft', 'Windows', 'Fonts'));
  for (const folder of folders) {
    const file = path.join(folder, 'STZHONGS.TTF');
    try {
      if ((await fs.stat(file)).isFile()) return file;
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
  }
  return null;
}

function settingLines(lines) {
  const settings = new Map();
  let depth = 0, multiline = false;
  for (const [index, line] of lines.entries()) {
    const trimmed = line.trim();
    if (multiline) {
      if (trimmed === '"""') multiline = false;
      continue;
    }
    if (trimmed === '}') { depth = Math.max(0, depth - 1); continue; }
    const entry = /^([^#=][^=]*?)\s*=\s*(.*)$/.exec(trimmed);
    if (!entry) continue;
    const [, name, value] = entry;
    if (value === '{') { depth++; continue; }
    if (value === '"""') { multiline = true; continue; }
    if (!depth) settings.set(name, index);
  }
  return settings;
}

function localizeConfig(original, font) {
  const text = original ?? 'menu_last_game = mineclone2\n';
  const eol = text.includes('\r\n') ? '\r\n' : '\n';
  const lines = text.split(/\r?\n/);
  const settings = settingLines(lines);
  const currentLanguage = lines[settings.get('language')]?.split('=')[1].trim() || '';
  const updates = new Map();
  if (!settings.has('ic_editor_language_configured')) {
    updates.set('language', 'zh_CN');
    updates.set('ic_editor_language_configured', 'true');
  }
  if (font && !settings.has('ic_editor_font_configured')) {
    for (const family of ['font_path', 'mono_font_path']) {
      for (const style of ['', '_bold', '_italic', '_bold_italic']) updates.set(family + style, font);
    }
    updates.set('ic_editor_font_configured', 'true');
  }
  const language = updates.get('language') ?? currentLanguage;
  if (!updates.size) return { text, language };
  if (lines.at(-1) === '') lines.pop();
  for (const [name, value] of updates) {
    const line = name + ' = ' + value;
    if (settings.has(name)) lines[settings.get(name)] = line;
    else lines.push(line);
  }
  return { text: lines.join(eol) + eol, language };
}

async function prepareLocalization(archives, executable, config) {
  const original = await readOptional(config);
  const localized = localizeConfig(original, await findChineseFont());
  const gameDirectory = path.resolve(path.dirname(executable), '../games/mineclone2');
  const chinese = localized.language ? localized.language === 'zh_CN' : Intl.DateTimeFormat().resolvedOptions().locale === 'zh-CN';
  const catalog = 'ic_editor.zh_CN.tr';
  const resources = [
    [catalog, path.join('mods/HUD/mcl_inventory/locale', catalog)],
    [chinese ? 'footer.zh_CN.png' : 'footer.upstream.png', 'menu/footer.png'],
  ];
  for (const [source, target] of resources) {
    const file = path.join(gameDirectory, target);
    const bytes = await fs.readFile(path.join(archives, source));
    if (!(await readOptional(file, null))?.equals(bytes)) await replaceFile(file, bytes);
  }
  if (localized.text !== original) await replaceFile(config, localized.text);
  return localized.language;
}

function createGameLauncher({ archives, profile, onState, onError }) {
  let state = 'ready';
  function update(value) {
    state = value;
    onState(value);
  }
  async function launch() {
    if (state !== 'ready') return;
    update('starting');
    try {
      const executable = await prepareGame(archives, profile);
      const config = path.join(profile, 'minetest.conf');
      const language = await prepareLocalization(archives, executable, config);
      const logfile = path.join(profile, 'debug.txt');
      const child = spawn(executable, ['--config', config, '--logfile', logfile], {
        cwd: path.dirname(executable), stdio: 'ignore', detached: true,
        // Windows gettext also reads the locale inherited when its DLL loads.
        env: language ? { ...process.env, LANG: language, LANGUAGE: language, LC_ALL: language } : process.env,
      });
      child.once('exit', (code, signal) => {
        update('ready');
        if (code !== 0 && !signal) onError(logfile, code);
      });
      await new Promise((resolve, reject) => {
        child.once('error', reject);
        child.once('spawn', resolve);
      });
      child.unref();
      update('running');
    } catch (error) {
      update('ready');
      throw error;
    }
  }
  return { launch, get state() { return state; } };
}

module.exports = { createGameLauncher, localizeConfig };
