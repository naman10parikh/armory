---
name: stripe-integration
type: skills
description: >
  Get paid from day one. Payments, subscriptions, billing portal, webhooks, metered billing, Stripe Connect. The complete guide to implementing Stripe correctly, including all the edge cases that will bite you at 3am. This isn't just API calls - it's the full payment system: handling failures, managing subscriptions, dealing with dunning, and keeping revenue flowing. Use when: stripe, payments, subscription, billing, checkout.
source_repo: davila7/claude-code-templates
source_url: https://github.com/davila7/claude-code-templates/blob/main/cli-tool/components/skills/development/stripe-integration/SKILL.md
license: MIT
cli_compat: [claude]
maturity: beta
stars: null
eval_score: null
verified_at: 2026-05-27
related: []
tags: [stripe-integration, skills]
---
## What it is
Get paid from day one. Payments, subscriptions, billing portal, webhooks, metered billing, Stripe Connect. The complete guide to implementing Stripe correctly, including all the edge cases that will bite you at 3am. This isn't just API calls - it's the full payment system: handling failures, managing subscriptions, dealing with dunning, and keeping revenue flowing. Use when: stripe, payments, subscription, billing, checkout.

## When to use it
For Stripe payments, subscriptions, billing or checkout, when Stripe's own skills do not fit.

## How to install / invoke
Try [Stripe's own skills](https://docs.stripe.com/skills.md) first. Install the Stripe CLI, then run `stripe agent setup`. That plugin route keeps them up to date. By hand, run `npx skills add https://docs.stripe.com`, and `npx skills update -y` to refresh.

To install this third-party skill instead:
```bash
# Copy the skill into your .claude/skills/ directory
curl -sL https://raw.githubusercontent.com/davila7/claude-code-templates/main/cli-tool/components/skills/development/stripe-integration/SKILL.md -o .claude/skills/stripe-integration/SKILL.md
```

## Notes
Extracted from [`davila7/claude-code-templates`](https://github.com/davila7/claude-code-templates/blob/main/cli-tool/components/skills/development/stripe-integration/SKILL.md) — stripe-integration category. Type: skills. Pending verify -> promote.
