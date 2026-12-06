import fs from 'fs';
import path from 'path';

/** Рекурсивно собирает файлы исходников приложения. */
function collect(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) return e.name === '__tests__' ? [] : collect(full);
    return /\.(ts|tsx)$/.test(e.name) ? [full] : [];
  });
}

describe('логотип LiveBeat', () => {
  it('рисуется только в BrandLogo, других своих копий слова LIVEBEAT нет', () => {
    const root = path.join(__dirname, '..');
    const offenders = collect(root)
      .filter((f) => !f.endsWith('BrandLogo.tsx'))
      .filter((f) => fs.readFileSync(f, 'utf8').includes('>LIVEBEAT<') || /text=["']●? ?LIVEBEAT/.test(fs.readFileSync(f, 'utf8')));
    expect(offenders).toEqual([]);
  });
});
