# Third-party notices

Parts of this repository were adapted from the third-party works below.

## TerminalSkills/skills: `electron` skill

- Source: https://github.com/TerminalSkills/skills/blob/main/skills/electron/SKILL.md
- License: Apache License 2.0 (https://www.apache.org/licenses/LICENSE-2.0)
- Used in: `.claude/skills/electron-security/SKILL.md` and `.claude/skills/electron-packaging/SKILL.md`
- Changes: The topic structure and security rules (context isolation, sandbox, narrow contextBridge API, IPC sender and argument validation, CSP, navigation and window-open restrictions, safe `shell.openExternal`, fuses, packaging and auto-update topics) were adapted, rewritten and extended for ALICE's toolchain (electron-vite + electron-builder, ADR 0001), its permission and audit model, and its Swift virtualization helper. No code was copied verbatim.
