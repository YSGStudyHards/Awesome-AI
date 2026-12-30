import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const script = fileURLToPath(new URL('./build-site.mjs', import.meta.url));

test('站点统计随清单中的资源和分类变化', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'awesome-ai-stats-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const readme = path.join(dir, 'README.md');
  const out = path.join(dir, 'site');
  const build = (md) => {
    fs.writeFileSync(readme, md);
    execFileSync(process.execPath, [script], {
      env: { ...process.env, README_PATH: readme, SITE_OUT: out, NO_STARS: '1' },
      stdio: 'pipe',
    });
    return {
      stats: JSON.parse(fs.readFileSync(path.join(out, 'data.json'), 'utf8')).stats,
      html: fs.readFileSync(path.join(out, 'index.html'), 'utf8'),
    };
  };
  const source = `<!-- part: 🌱 基础 -->
## 📈 分类
### 子类
| 名称 | 描述 | 链接 |
| --- | --- | --- |
| 网站 | 描述 | https://example.com/ |
`;
  const first = build(source);
  assert.deepEqual(first.stats, { parts: 1, sections: 1, subs: 1, items: 1, github: 0 });
  assert.match(first.html, /<span class="ov-name">分类<\/span><span class="ov-count">1<\/span>/);

  const second = build(`${source}| 项目 | 描述 | https://github.com/example/project |
## 🧠 新分类
### 新子类
| 名称 | 描述 | 链接 |
| --- | --- | --- |
| 新网站 | 描述 | https://example.org/ |
## 📚 空分类
## 🧭 学习路线
| 阶段 | 说明 |
| --- | --- |
| 入门 | 学习基础 |
`);
  assert.deepEqual(second.stats, { parts: 1, sections: 4, subs: 2, items: 3, github: 1 });
  assert.match(second.html, /<b>4<\/b><span>大分类<\/span>/);
  assert.match(second.html, /<b>2<\/b><span>子类<\/span>/);
  assert.match(second.html, /<b>3<\/b><span>精选资源<\/span>/);
  assert.match(second.html, /<b>1<\/b><span>GitHub 项目<\/span>/);
  assert.match(second.html, /搜索 3 条资源/);
  assert.match(second.html, /<span class="ov-name">分类<\/span><span class="ov-count">2<\/span>/);
  assert.match(second.html, /<span class="ov-name">新分类<\/span><span class="ov-count">1<\/span>/);
  assert.match(second.html, /<span class="ov-name">空分类<\/span><span class="ov-count">0<\/span>/);
  assert.match(second.html, /<span class="ov-name">学习路线<\/span><span class="ov-count">路线<\/span>/);
});

test('Star 总数标识元数据不完整，并按仓库去重', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'awesome-ai-stars-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const readme = path.join(dir, 'README.md');
  const out = path.join(dir, 'site');
  const mock = path.join(dir, 'fetch.cjs');
  fs.writeFileSync(readme, `<!-- part: 🌱 基础 -->
## 📈 分类
### 子类
| 名称 | 描述 | 链接 |
| --- | --- | --- |
| 一 | 描述 | https://github.com/example/one |
| 重复 | 描述 | https://github.com/EXAMPLE/ONE |
| 二 | 描述 | https://github.com/example/two |
`);
  fs.writeFileSync(mock, `
global.fetch = async () => ({ json: async () => ({
  data: process.env.STAR_CASE === 'none' ? {} : {
    r0: { stargazerCount: 10 },
    ...(process.env.STAR_CASE === 'full' ? { r1: { stargazerCount: 20 } } : {})
  }
}) });
`);
  const build = (starCase) => {
    execFileSync(process.execPath, [script], {
      env: {
        ...process.env, README_PATH: readme, SITE_OUT: out, NO_STARS: '',
        GITHUB_TOKEN: 'test', GITHUB_REPOSITORY: 'example/site',
        NODE_OPTIONS: `--require=${mock}`, STAR_CASE: starCase,
      },
      stdio: 'pipe',
    });
    return fs.readFileSync(path.join(out, 'index.html'), 'utf8');
  };
  assert.match(build('full'), /<b>30<\/b><span>项目累计 Star<\/span>/);
  assert.match(build('partial'), /<b>10<\/b><span>项目 Star（1\/2）<\/span>/);
  assert.match(build('none'), /<b>—<\/b><span>项目 Star（0\/2）<\/span>/);
});

test('目录自动生成后可通过校验且重复执行不产生变更', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'awesome-ai-toc-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const readme = path.join(dir, 'README.md');
  fs.writeFileSync(readme, `<!-- stats:start -->
旧统计
<!-- stats:end -->
<!-- toc:start -->
旧目录
<!-- toc:end -->
<!-- part: 🌱 基础 -->
## 📈 新分类
> 简介
### 子类
| 名称 | 描述 | 链接 |
| --- | --- | --- |
| 网站 | 描述 | https://example.com/ |
`);
  const run = (arg) => execFileSync(process.execPath, [script, arg], {
    env: { ...process.env, README_PATH: readme },
    stdio: 'pipe',
  });
  run('--toc');
  const generated = fs.readFileSync(readme, 'utf8');
  assert.match(generated, /\[📈 新分类\]\(#-新分类\)/);
  assert.match(generated, /\*\*1\*\* 条精选资源/);
  run('--check');
  run('--toc');
  assert.equal(fs.readFileSync(readme, 'utf8'), generated);
});
