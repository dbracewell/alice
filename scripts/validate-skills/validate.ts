/**
 * Validates project agent skills (.claude/skills/<name>/SKILL.md).
 *
 * Rules (story #1, AC2 and AC5):
 *  - SKILL.md exists and starts with YAML frontmatter
 *  - `name`: lowercase letters, digits and single hyphens, at most 64 characters, equal to the folder name
 *  - `description`: 1–1024 characters
 *  - SKILL.md is under 500 lines (put longer detail in references/)
 *  - every relative Markdown link in the skill's .md files resolves
 *  - no `allowed-tools` entry pre-approves shell access
 *  - no remote package runners or network-fetching install steps
 */
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { parse as parseYaml } from 'yaml';

export const MAX_DESCRIPTION = 1024;
export const MAX_NAME = 64;
export const MAX_SKILL_LINES = 500;
const NAME_PATTERN = /^[a-z0-9]+(-[a-z0-9]+)*$/;

/** Commands that download and run remote code, or fetch over the network. */
export const FORBIDDEN_COMMANDS: ReadonlyArray<{ pattern: RegExp; label: string }> = [
  { pattern: /\bnpx\s/, label: 'npx' },
  { pattern: /\b(pnpm|yarn)\s+dlx\b/, label: 'pnpm/yarn dlx' },
  { pattern: /\bbunx\s/, label: 'bunx' },
  { pattern: /\bnpm\s+exec\b/, label: 'npm exec' },
  { pattern: /\bcurl\s/, label: 'curl' },
  { pattern: /\bwget\s/, label: 'wget' },
  { pattern: /\bInvoke-WebRequest\b|\biwr\s/, label: 'Invoke-WebRequest' },
];

export interface SkillIssue {
  skill: string;
  file: string;
  message: string;
}

export interface Frontmatter {
  data: Record<string, unknown>;
  bodyStartLine: number;
}

/** Extracts and parses YAML frontmatter delimited by `---` lines. Throws on malformed input. */
export function parseFrontmatter(source: string): Frontmatter {
  const lines = source.split(/\r?\n/);
  if (lines[0]?.trim() !== '---') {
    throw new Error('missing YAML frontmatter (file must start with ---)');
  }
  const end = lines.findIndex((line, i) => i > 0 && line.trim() === '---');
  if (end === -1) {
    throw new Error('unterminated YAML frontmatter (no closing ---)');
  }
  let data: unknown;
  try {
    data = parseYaml(lines.slice(1, end).join('\n'));
  } catch (err) {
    throw new Error(`invalid YAML frontmatter: ${(err as Error).message}`, { cause: err });
  }
  if (data === null || typeof data !== 'object' || Array.isArray(data)) {
    throw new Error('frontmatter must be a YAML mapping');
  }
  return { data: data as Record<string, unknown>, bodyStartLine: end + 1 };
}

/** Returns the relative link targets in Markdown, ignoring URLs, anchors and code. */
export function relativeLinks(markdown: string): string[] {
  const withoutCode = markdown.replace(/```[\s\S]*?```/g, '').replace(/`[^`\n]*`/g, '');
  const links: string[] = [];
  const linkPattern = /!?\[[^\]]*\]\(\s*<?([^)\s>]+)>?(?:\s+"[^"]*")?\s*\)/g;
  for (const match of withoutCode.matchAll(linkPattern)) {
    const target = match[1] ?? '';
    if (/^[a-z][a-z0-9+.-]*:/i.test(target) || target.startsWith('#')) continue;
    const path = target.split('#')[0] ?? '';
    if (path) links.push(decodeURI(path));
  }
  return links;
}

function markdownFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) out.push(...markdownFiles(full));
    else if (entry.endsWith('.md')) out.push(full);
  }
  return out;
}

function checkFrontmatter(skill: string, file: string, data: Record<string, unknown>): SkillIssue[] {
  const issues: SkillIssue[] = [];
  const add = (message: string) => issues.push({ skill, file, message });

  const { name, description } = data;
  if (typeof name !== 'string' || name.length === 0) {
    add('frontmatter `name` is required and must be a string');
  } else {
    if (!NAME_PATTERN.test(name)) {
      add(`\`name\` "${name}" must be lowercase letters, digits and single hyphens`);
    }
    if (name.length > MAX_NAME) add(`\`name\` is ${name.length} characters (max ${MAX_NAME})`);
    if (name !== skill) add(`\`name\` "${name}" must match folder name "${skill}"`);
  }

  if (typeof description !== 'string' || description.trim().length === 0) {
    add('frontmatter `description` is required and must be a non-empty string');
  } else if (description.length > MAX_DESCRIPTION) {
    add(`\`description\` is ${description.length} characters (max ${MAX_DESCRIPTION})`);
  }

  const allowed = data['allowed-tools'];
  if (allowed !== undefined) {
    const entries = Array.isArray(allowed) ? allowed.map(String) : String(allowed).split(/[,\s]+(?![^(]*\))/);
    for (const entry of entries) {
      if (/^\s*(Bash|PowerShell|Shell)\b/i.test(entry)) {
        add(`\`allowed-tools\` must not pre-approve shell access ("${entry.trim()}")`);
      }
    }
  }
  return issues;
}

/** Validates a single skill folder. Returns an empty array when valid. */
export function validateSkill(skillDir: string): SkillIssue[] {
  const skill = skillDir.split(/[\\/]/).filter(Boolean).pop() ?? skillDir;
  const skillFile = join(skillDir, 'SKILL.md');
  if (!existsSync(skillFile)) {
    return [{ skill, file: 'SKILL.md', message: 'SKILL.md is missing' }];
  }

  const issues: SkillIssue[] = [];
  const source = readFileSync(skillFile, 'utf8');

  try {
    issues.push(...checkFrontmatter(skill, 'SKILL.md', parseFrontmatter(source).data));
  } catch (err) {
    issues.push({ skill, file: 'SKILL.md', message: (err as Error).message });
  }

  const lineCount = source.replace(/\r?\n$/, '').split(/\r?\n/).length;
  if (lineCount >= MAX_SKILL_LINES) {
    issues.push({
      skill,
      file: 'SKILL.md',
      message: `SKILL.md has ${lineCount} lines (must be under ${MAX_SKILL_LINES}; move detail to references/)`,
    });
  }

  for (const file of markdownFiles(skillDir)) {
    const rel = relative(skillDir, file);
    const text = readFileSync(file, 'utf8');
    for (const link of relativeLinks(text)) {
      if (!existsSync(resolve(dirname(file), link))) {
        issues.push({ skill, file: rel, message: `broken relative link: ${link}` });
      }
    }
    for (const { pattern, label } of FORBIDDEN_COMMANDS) {
      if (pattern.test(text)) {
        issues.push({ skill, file: rel, message: `forbidden remote/network command: ${label}` });
      }
    }
  }
  return issues;
}

/** Validates every skill folder under `skillsRoot`. */
export function validateSkills(skillsRoot: string): SkillIssue[] {
  if (!existsSync(skillsRoot)) {
    return [{ skill: '-', file: skillsRoot, message: 'skills directory does not exist' }];
  }
  const dirs = readdirSync(skillsRoot)
    .map((entry) => join(skillsRoot, entry))
    .filter((full) => statSync(full).isDirectory());
  if (dirs.length === 0) {
    return [{ skill: '-', file: skillsRoot, message: 'no skills found' }];
  }
  return dirs.flatMap(validateSkill);
}
