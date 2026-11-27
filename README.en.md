# Review Mode

[简体中文](README.md) · [Download](https://github.com/Brain-XYE/review-mode/releases/latest) · [Full guide in Chinese](docs/复习模式-完整说明.md)

A Codex skill for university exam prep. It uses course materials and past papers to plan what to study, teach worked examples, grade practice, and pick up where you left off in a new chat.

## Why I built it

I built this after my midterms. It was a pure vibe-coding project with GPT, mainly to help students at Chinese universities prepare for midterms and finals. In my experience, many of those exams follow familiar patterns. When time is short, it helps to know what gets tested, how questions are framed, and where the marks come from. Codex is the current target. I plan to try DeepSeek Harness (dsh) later.

## What it does

- **Course-specific study plans.** Builds a section-by-section route from lecture materials, the exam scope, the latest exam format, and verified past papers.
- **Five study speeds.** Study one concept, split a section across rounds, cover a section or chapter in one round, or let the skill adjust the pace. Each mode explains new ideas and works through the steps that determine the answer.
- **Practice and chapter tests.** Submit multiple-choice answers or open worked solutions for regular exercises. Take a full chapter test in its own chat and get feedback after explicitly submitting it. Difficulty, question counts, and exam format can follow course rules.
- **Resume across chats.** Chapter handoffs save coverage, outstanding work, and the next step. Return to the original chat to resume a test in progress. Coverage and submitted work are tracked separately.

## Install and start

1. Download `review-mode-VERSION.zip` from [Releases](https://github.com/Brain-XYE/review-mode/releases/latest), or use the `skills/review-mode/` directory from the source tree.
2. Put the extracted `review-mode/` directory under `.agents/skills/` in either your home directory or the course project. The resulting path should be `.agents/skills/review-mode/SKILL.md`.
3. Open your local course folder in Codex, add lecture notes, past papers, and exam instructions, then ask for a review plan. For English instruction, try “Use the review-mode skill to plan my exam review in English.”

In-chat exercises depend on the client's interactive capabilities. Text answers and worked solutions are also available. The optional helpers use the Node.js standard library, with Node 20 or later recommended. To upgrade, back up and replace the skill directory. Course progress lives in the course project's `.review/` directory.

- [Quick start in Chinese](docs/复习模式-快速使用.md)
- [Development and release guide](docs/DEVELOPMENT.md)
- [Changelog](CHANGELOG.md)
