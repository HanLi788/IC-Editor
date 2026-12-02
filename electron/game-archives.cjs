const { createReadStream } = require('node:fs');
const { createHash } = require('node:crypto');

const engine = {
  name: 'luanti-5.18.1-win64',
  url: 'https://github.com/luanti-org/luanti/releases/download/5.18.1/luanti-5.18.1-win64.zip',
  sha256: 'f83e985f3cad0ea69bc121086a15f2fdb726f282ff5e429fe998df91fa33d2fc',
};
const game = {
  name: 'voxelibre-0.92.4',
  url: 'https://cdn.content.luanti.org/uploads/3e11bd7181.zip',
  sha256: '6215d4da27900874959ff586fb266091be3d4161b9d4f5d27ce0d0cdc49f1af2',
};

async function matchesArchive(file, archive) {
  const hash = createHash('sha256');
  for await (const bytes of createReadStream(file)) hash.update(bytes);
  return hash.digest('hex') === archive.sha256;
}

module.exports = { engine, game, matchesArchive };
