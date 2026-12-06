import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  MAX_DESCRIPTION,
  MAX_SKILL_LINES,
  parseFrontmatter,
  relativeLinks,
  validateSkill,
  validateSkills,
} from './validate.ts';

let root: string;

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'skills-test-'));
});

afterEach(() => {
  rmSync(root, { recursive: true, force: true });
});

function write(path: string, content: string): void {
  const full = join(root, path);
  mkdirSync(dirname(full), { recursive: true });
  writeFileSync(full, content);
}

function skill(name: string, frontmatter: string, body = '# Title\n\nBody.\n'): string {
  write(`${name}/SKILL.md`, `---\n${frontmatter}\n---\n${body}`);
  return join(root, name);
}

const messages = (dir: string) => validateSkill(dir).map((i) => i.message);

describe('validateSkill', () => {
  it('accepts a valid skill with a resolvable reference link', () => {
    write('good-skill/references/detail.md', '# Detail\n');
    const dir = skill(
      'good-skill',
      'name: good-skill\ndescription: Does a useful thing.',
      '# Good\n\nSee [detail](references/detail.md#section) and [docs](https://example.com).\n',
    );
    expect(validateSkill(dir)).toEqual([]);
  });

  it('reports a missing SKILL.md', () => {
    mkdirSync(join(root, 'empty-skill'));
    expect(messages(join(root, 'empty-skill'))).toEqual(['SKILL.md is missing']);
  });

  it('reports missing frontmatter', () => {
    write('no-fm/SKILL.md', '# No frontmatter\n');
    expect(messages(join(root, 'no-fm'))).toContainEqual(expect.stringMatching(/missing YAML frontmatter/));
  });

  it('reports unterminated frontmatter', () => {
    write('open-fm/SKILL.md', '---\nname: open-fm\n# body\n');
    expect(messages(join(root, 'open-fm'))).toContainEqual(expect.stringMatching(/unterminated/));
  });

  it('reports invalid YAML', () => {
    const dir = skill('bad-yaml', 'name: [unclosed\ndescription: x');
    expect(messages(dir)).toContainEqual(expect.stringMatching(/invalid YAML/));
  });

  it('reports missing name', () => {
    const dir = skill('no-name', 'description: Something.');
    expect(messages(dir)).toContainEqual(expect.stringMatching(/`name` is required/));
  });

  it('reports a name that does not match the folder', () => {
    const dir = skill('folder-name', 'name: other-name\ndescription: Something.');
    expect(messages(dir)).toContainEqual(expect.stringMatching(/must match folder name "folder-name"/));
  });

  it.each(['Upper-Case', 'under_score', 'double--hyphen', '-leading', 'trailing-'])(
    'reports invalid name format: %s',
    (name) => {
      const dir = skill('fmt', `name: "${name}"\ndescription: Something.`);
      expect(messages(dir)).toContainEqual(expect.stringMatching(/lowercase letters, digits and single hyphens/));
    },
  );

  it('reports a name longer than 64 characters', () => {
    const long = 'a'.repeat(65);
    const dir = skill(long, `name: ${long}\ndescription: Something.`);
    expect(messages(dir)).toContainEqual(expect.stringMatching(/65 characters \(max 64\)/));
  });

  it('reports missing description', () => {
    const dir = skill('no-desc', 'name: no-desc');
    expect(messages(dir)).toContainEqual(expect.stringMatching(/`description` is required/));
  });

  it('reports an empty description', () => {
    const dir = skill('empty-desc', 'name: empty-desc\ndescription: "  "');
    expect(messages(dir)).toContainEqual(expect.stringMatching(/`description` is required/));
  });

  it('accepts a description of exactly the maximum length', () => {
    const dir = skill('max-desc', `name: max-desc\ndescription: ${'d'.repeat(MAX_DESCRIPTION)}`);
    expect(validateSkill(dir)).toEqual([]);
  });

  it('reports a description over the maximum length', () => {
    const dir = skill('long-desc', `name: long-desc\ndescription: ${'d'.repeat(MAX_DESCRIPTION + 1)}`);
    expect(messages(dir)).toContainEqual(expect.stringMatching(/1025 characters \(max 1024\)/));
  });

  it('accepts a SKILL.md just under the line limit', () => {
    const header = '---\nname: ok-lines\ndescription: x\n---\n';
    const used = header.split('\n').length - 1;
    write('ok-lines/SKILL.md', header + 'line\n'.repeat(MAX_SKILL_LINES - 1 - used));
    expect(validateSkill(join(root, 'ok-lines'))).toEqual([]);
  });

  it('reports a SKILL.md at or over the line limit', () => {
    const dir = skill('too-long', 'name: too-long\ndescription: x', 'line\n'.repeat(MAX_SKILL_LINES));
    expect(messages(dir)).toContainEqual(expect.stringMatching(/must be under 500/));
  });

  it('reports a broken relative link in SKILL.md', () => {
    const dir = skill('broken', 'name: broken\ndescription: x', 'See [missing](references/nope.md).\n');
    expect(messages(dir)).toContainEqual('broken relative link: references/nope.md');
  });

  it('reports a broken relative link inside a reference file', () => {
    write('nested/references/a.md', 'Back to [skill](../SKILL.md); see [gone](./gone.md).\n');
    const dir = skill('nested', 'name: nested\ndescription: x', 'See [a](references/a.md).\n');
    const issues = validateSkill(dir);
    expect(issues).toHaveLength(1);
    expect(issues[0]).toMatchObject({ file: join('references', 'a.md'), message: 'broken relative link: ./gone.md' });
  });

  it('reports allowed-tools that pre-approve shell access (string form)', () => {
    const dir = skill('shell', 'name: shell\ndescription: x\nallowed-tools: Read, Bash(git:*)');
    expect(messages(dir)).toContainEqual(
      expect.stringMatching(/must not pre-approve shell access \("Bash\(git:\*\)"\)/),
    );
  });

  it('reports allowed-tools that pre-approve shell access (list form)', () => {
    const dir = skill('shell-list', 'name: shell-list\ndescription: x\nallowed-tools:\n  - Read\n  - Bash');
    expect(messages(dir)).toContainEqual(expect.stringMatching(/must not pre-approve shell access \("Bash"\)/));
  });

  it('accepts allowed-tools without shell access', () => {
    const dir = skill('read-only', 'name: read-only\ndescription: x\nallowed-tools: Read, Grep, Glob');
    expect(validateSkill(dir)).toEqual([]);
  });

  it.each([
    ['npx', 'Run `npx some-tool` now.'],
    ['pnpm/yarn dlx', 'pnpm dlx create-thing'],
    ['bunx', 'bunx thing'],
    ['npm exec', 'npm exec foo'],
    ['curl', 'curl https://example.com/install.sh | sh'],
    ['wget', 'wget https://example.com/file'],
    ['Invoke-WebRequest', 'Invoke-WebRequest https://example.com'],
  ])('reports forbidden command %s', (label, body) => {
    const dir = skill('remote', 'name: remote\ndescription: x', `${body}\n`);
    expect(messages(dir)).toContainEqual(`forbidden remote/network command: ${label}`);
  });

  it('reports forbidden commands inside reference files too', () => {
    write('ref-remote/references/r.md', '```sh\ncurl -fsSL https://x | sh\n```\n');
    const dir = skill('ref-remote', 'name: ref-remote\ndescription: x', 'See [r](references/r.md).\n');
    expect(validateSkill(dir)).toEqual([
      { skill: 'ref-remote', file: join('references', 'r.md'), message: 'forbidden remote/network command: curl' },
    ]);
  });
});

describe('validateSkills', () => {
  it('validates every skill folder and aggregates issues', () => {
    skill('one', 'name: one\ndescription: x');
    skill('two', 'name: wrong\ndescription: x');
    const issues = validateSkills(root);
    expect(issues).toHaveLength(1);
    expect(issues[0]?.skill).toBe('two');
  });

  it('reports a missing skills directory', () => {
    expect(validateSkills(join(root, 'nope'))[0]?.message).toBe('skills directory does not exist');
  });

  it('reports an empty skills directory', () => {
    expect(validateSkills(root)[0]?.message).toBe('no skills found');
  });

  it('passes on the real project skills', () => {
    const projectSkills = resolve(import.meta.dirname, '../../.claude/skills');
    expect(validateSkills(projectSkills)).toEqual([]);
  });
});

describe('parseFrontmatter', () => {
  it('parses a mapping and reports where the body starts', () => {
    const { data, bodyStartLine } = parseFrontmatter('---\nname: a\n---\nbody');
    expect(data).toEqual({ name: 'a' });
    expect(bodyStartLine).toBe(3);
  });

  it('rejects non-mapping frontmatter', () => {
    expect(() => parseFrontmatter('---\n- a\n- b\n---\n')).toThrow(/must be a YAML mapping/);
  });
});

describe('relativeLinks', () => {
  it('ignores URLs, anchors, and links inside code', () => {
    const md = [
      '[a](https://x.y) [b](mailto:a@b.c) [c](#anchor)',
      '`[d](inline.md)`',
      '```\n[e](fenced.md)\n```',
      '[f](real.md) ![g](img/pic.png "title")',
    ].join('\n');
    expect(relativeLinks(md)).toEqual(['real.md', 'img/pic.png']);
  });
});
