const fs = require('node:fs/promises');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { execFile } = require('node:child_process');
const { promisify } = require('node:util');
const { engine, game, matchesArchive } = require('../electron/game-archives.cjs');

const run = promisify(execFile);

async function download(archive, temporary) {
  const args = [
    '--fail', '--location', '--silent', '--show-error', '--retry', '2',
    '--connect-timeout', '20', '--speed-limit', '256', '--speed-time', '90',
    '--proto', '=https', '--proto-redir', '=https',
    '--continue-at', '-', '--output', temporary, archive.url,
  ];
  for (let attempt = 1; ; attempt++) {
    try {
      await run(process.platform === 'win32' ? 'curl.exe' : 'curl', args, { windowsHide: true });
      return;
    } catch (error) {
      if (![18, 28, 33, 52, 55, 56].includes(error.code) || attempt >= 10) throw error;
      // Some TLS endpoints close without a final notification even after the last byte.
      const partial = await fs.stat(temporary).catch(() => null);
      if (partial?.size && await matchesArchive(temporary, archive)) return;
      if (error.code === 33) await fs.rm(temporary, { force: true }); // Server declined a range request.
      console.log('传输中断，正在重试 ' + archive.name + '（第 ' + (attempt + 1) + ' 次）');
    }
  }
}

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
    await download(archive, temporary);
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
