---
name: persistent-ai-agents-course
type: workflows
description: >
  Use when you design an agent that must outlive one session: a free course on each mechanism it needs and the failure that each one prevents.
source_url: https://melboucierayane.com/courses/persistent-agents
license: unknown
maturity: beta
eval_score: null
verified_at: 2026-12-28
related: [walkinglabs-learn-harness-engineering, agingbench, letta-ai-letta, self-improvement-loops]
tags: [course, long-running-agents, harness, memory, durable-execution, approvals]
---
## What it is
A free web course of 8 modules and 36 lessons. It is theory, with nothing to install and no code to read. It follows the agent of one invented shop for more than five months, and each lesson begins on a day when something goes wrong.

## When to use it
Before you build or review an agent that runs for days, must survive a crash or works while nobody watches. Use the table as a checklist: for each failure, ask what in your design prevents it.

| Module | Mechanism | Failure it prevents |
| --- | --- | --- |
| 1. The Persistent Harness | State kept outside the program | Tomorrow starts from zero |
| 2. Durable Agent State | One state file, written whole, with a lock | A crash in the middle of a save, or two programs that save at once |
| 3. Cross-Session Context | A log, cursors and summaries | A replaced model, a lost session, or a history too long to send |
| 4. Durable Execution | Work recorded first, and idempotency keys | A restart that loses work or repeats an action |
| 5. Background Subagents | Workers that only read, with a sign of life | A blocked conversation, or a worker that died unnoticed |
| 6. Durable Approvals | One exact approval for each change, and write boundaries | A change nobody approved, a stranger's words in memory, or a password shown to the model |
| 7. Self-Waking Agents | Goals that plain code checks, and a budget | A model paid to find that all is well, or runs with no limit |
| 8. Unattended Operation | Remote approval, traces, and evidence before trust | A failure that nobody hears about |

## How to install / invoke
Open the course and read the lessons in order the first time: https://melboucierayane.com/courses/persistent-agents

The last lesson puts every part on one page and says which ones to build first: https://melboucierayane.com/courses/persistent-agents/whole-architecture

## Notes
- It needs no account. By its own estimate a lesson takes about 20 minutes, so all 36 take about 12 hours.
- It is one author's view, and the page says so. It stays at a high level, and it says that a real agent needs more, above all for security.
- The page has a copyright line and no open license, so link to it and do not copy it.
- The table follows the course's own summary of each module. Not every lesson was read for this page.
- Best alternative: [[walkinglabs-learn-harness-engineering]], a project-based course with code, on the harness of coding agents.
- To measure the memory decay that such an agent meets, use [[agingbench]].
