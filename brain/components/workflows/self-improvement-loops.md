---
name: self-improvement-loops
type: workflows
description: >
  Use when an agent repeats a mistake: turn it into a test, try one change at a time, keep or drop it, and pick the tool that runs the loop.
source_repo: stanford-iris-lab/meta-harness
source_url: https://github.com/stanford-iris-lab/meta-harness/tree/main/template
license: MIT
cli_compat: [claude, codex, gemini, opencode]
maturity: experimental
eval_score: null
verified_at: 2026-12-28
related: [microsoft-skillopt, google-research-rrsi, google-research-harness2, gepa-ai-gepa, stanford-iris-lab-meta-harness, karpathy-autoresearch, evo-hq-evo, promptfoo]
tags: [self-improvement, loop, harness, evals, optimization]
---
## What it is
A small loop in four steps, and a map from it to seven tools in this catalog. The source link is a starter template of such a loop, with no dependencies.

1. **A mistake becomes a test.** Write the failure down as a check that fails today.
2. **One try at a time.** Change one thing, so that the result has one cause.
3. **A gate that nobody may bend.** Run the new test, every old one and some cases the agent never saw. The agent cannot edit the tests, the scorer or the pass mark.
4. **Kept or dropped, with the reason.** Keep a change only if it passes the gate and beats the current version. Log the change, the score and the reason each time, so that a failed idea is not tried twice.

## When to use it
When an agent makes the same mistake again, and you can say in a test what right looks like. Start by hand. Once you have enough cases to score, choose a tool:

- [[microsoft-skillopt]] when the thing to improve is a skill file, and you have tasks or past sessions to replay.
- [[google-research-rrsi]] when scores rise on your own test set, and you fear that the harness only memorizes it.
- [[google-research-harness2]] when each task is new, and you have no right answers to score against.
- [[gepa-ai-gepa]] when the thing to improve is a prompt or other text, you can score it in Python, and tries are costly.
- [[stanford-iris-lab-meta-harness]] when you want to search over the code around a fixed model: what it stores, retrieves and shows.
- [[karpathy-autoresearch]] when you have one file to change, one number to beat and one NVIDIA GPU. Its `program.md` is also a clear example of the whole loop in one file.
- [[evo-hq-evo]] when you want the loop on an existing codebase, with tests as gates and several tries in parallel.

## How to install / invoke
To see the loop run with no API key, use the template's own demo, from a clone of the source repository:

```bash
cd template
python3 meta_harness.py --work-dir runs/demo --iterations 2 --proposer mock
```

For real proposals, change `mock` to `claude`, `codex`, `opencode` or `gemini`. Each try lands in `runs/demo/evolution_summary.jsonl` with its score and its distance from the best one. The log has no field for why a try was dropped, so add that line yourself.

Each of the seven tools has its own install steps in its README.

## Notes
- The demo command comes from the template's README. It was not run for this page, and none of the seven tools was scored here. The map follows each project's own README, read on 28 December 2026.
- Every real try calls a model and costs money. Set the number of tries before you start.
- A gate that the agent can edit is no gate. Autoresearch tells its agent that the scoring file is read-only. Evo drops a try that fails a gate, even when its score is the best.
- RRSI and Harness2 are research code, set up for Google Cloud's Vertex AI by default. Harness2 gives its agents open network access, so use a throwaway machine.
- Best alternative: with only a few cases, skip the optimizers. Fix by hand, and run the tests on every change with [[promptfoo]].
