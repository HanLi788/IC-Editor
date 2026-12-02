const fs = require('node:fs/promises');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { execFile } = require('node:child_process');
const { promisify } = require('node:util');
const { engine, game, matchesArchive } = require('../electron/game-archives.cjs');

const run = promisify(execFile);

async function prepareArchive(folder, archive) {
  const file = path.join(folder, archive.name + '.zip');
  try {
    if (await matchesArchive(file, archive)) {
      console.log('已校验本地游戏包：' + archive.name);
      return;
    }
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }

  const temporary = file + '.' + randomUUID() + '.tmp';
  console.log('正在下载 ' + archive.name + '：' + archive.url);
  try {
    await run(process.platform === 'win32' ? 'curl.exe' : 'curl', [
      '--fail', '--location', '--silent', '--show-error', '--retry', '2',
      '--connect-timeout', '20', '--speed-limit', '256', '--speed-time', '90',
      '--proto', '=https', '--proto-redir', '=https', '--output', temporary, archive.url,
    ], { windowsHide: true });
    if (!await matchesArchive(temporary, archive)) throw Error('下载文件 SHA-256 校验失败：' + archive.name);
    await fs.rename(temporary, file);
    console.log('游戏包已就绪：' + archive.name);
  } finally {
    await fs.rm(temporary, { force: true });
  }
}

async function main() {
  const folder = path.join(__dirname, '..', 'runtime', 'voxelibre');
  await fs.mkdir(folder, { recursive: true });
  for (const archive of [engine, game]) await prepareArchive(folder, archive);
}

main().catch(error => {
  console.error('准备游戏资源失败：' + error.message);
  process.exitCode = 1;
});
