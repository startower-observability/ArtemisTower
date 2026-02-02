# ArtemisTower Documentation Style Guide (OpenClaw Inspired)

This guide defines the user-focused writing style for ArtemisTower. Our goal is to move from technical reference to actionable user guides.

## Core Writing Principles

1.  **Goal-Oriented**: Every page must state a clear objective.
    *   *Format*: "Goal: go from **X** → **Y** as quickly as possible"
2.  **User-First Language**: Minimize jargon. Use "Why it matters" callouts for deep architecture.
3.  **Real Examples**: Use JSON5 with comments. Show real values, not `<PLACEHOLDERS>`.
4.  **Inline Troubleshooting**: Keep fixes on the same page as the feature.

---

## Page Template

```markdown
---
title: [Title]
description: [One-line description]
---

# [Title]

Goal: go from **[Start State]** → **[End Result]** as quickly as possible

## Quick Setup (Beginner)

1. [Actionable step]
2. [Next step]

Minimal config (`config.json5`):
\```json5
{
  // Connect to the main tower
  "host": "127.0.0.1",
  "port": 8080
}
\```

## Verify

Run this command to check success:
\```bash
artemis status
\```

## [Main Content Sections]
[Detailed explanations and advanced usage]

## FAQ

**Question in bold?**
Clear, concise answer.

## Troubleshooting (Quick)

**Symptom**
- Description of the error or behavior
- Fix: [Actionable solution]
```

---

## Do's and Don'ts

| Do | Don't |
| :--- | :--- |
| Start with a "Goal" line | Start with history or "Overview" |
| Use numbered 1, 2, 3 steps | Use bullet points for procedures |
| Show `artemis verify` commands | Assume the user knows it worked |
| Use JSON5 with comments | Use raw JSON without context |
| Keep troubleshooting on-page | Link to a generic "Help" document |

## Example Snippets

**Goal Line:**
`Goal: go from **zero** → **first working chat** as quickly as possible`

**FAQ Item:**
**Will Artemis message random contacts?**
No. Default DM policy is restricted to whitelisted IDs only.

**Troubleshooting:**
**Connection Timed Out**
- The CLI hangs for 30 seconds then exits.
- Fix: Verify `tower.port` matches your server config.
