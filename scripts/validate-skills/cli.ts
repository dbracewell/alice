import { resolve } from 'node:path';
import { validateSkills } from './validate.ts';

const root = resolve(process.argv[2] ?? '.claude/skills');
const issues = validateSkills(root);

if (issues.length === 0) {
  console.log(`✔ skills valid (${root})`);
} else {
  for (const { skill, file, message } of issues) {
    console.error(`✖ ${skill}/${file}: ${message}`);
  }
  console.error(`\n${issues.length} issue(s) found.`);
  process.exitCode = 1;
}
