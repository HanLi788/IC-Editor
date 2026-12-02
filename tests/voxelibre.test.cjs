const test = require('node:test');
const assert = require('node:assert/strict');
const { localizeConfig } = require('../electron/voxelibre.cjs');

const font = 'C:\\Windows\\Fonts\\STZHONGS.TTF';

test('new profiles use Chinese and installed fonts, keeping the game fallback font', () => {
  const result = localizeConfig(null, font);
  assert.equal(result.language, 'zh_CN');
  assert.match(result.text, /^menu_last_game = mineclone2$/m);
  assert.match(result.text, /^language = zh_CN$/m);
  assert.ok(result.text.includes('font_path = ' + font));
  assert.ok(result.text.includes('mono_font_path_bold_italic = ' + font));
  assert.doesNotMatch(result.text, /^fallback_font_path/m);
  assert.deepEqual(localizeConfig(result.text, font), result);
});

test('migration changes top-level preferences once and preserves unrelated settings', () => {
  const other = '# language = fr\r\nworld_settings = {\r\n  language = en\r\n}\r\nnotes = """\r\nfont_path = example\r\n"""\r\n';
  const original = other + 'language = en\r\nfont_path = old.ttf\r\ncreative_mode = true';
  const { text } = localizeConfig(original, font);
  assert.ok(text.startsWith(other + 'language = zh_CN\r\nfont_path = ' + font + '\r\ncreative_mode = true'));
  const customized = text.replace('language = zh_CN', 'language = fr').replace(font, 'custom.ttf');
  assert.deepEqual(localizeConfig(customized, font), { text: customized, language: 'fr' });
});

test('a missing font leaves engine defaults available and can be installed later', () => {
  const first = localizeConfig(null, null);
  assert.doesNotMatch(first.text, /font_path/);
  const next = localizeConfig(first.text.replace('language = zh_CN', 'language = en'), font);
  assert.equal(next.language, 'en');
  assert.ok(next.text.includes('font_path = ' + font));
});
