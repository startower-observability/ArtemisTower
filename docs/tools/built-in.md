---
title: Built-in Tools
description: Core capabilities available to every Artemis agent
---

# Built-in Tools

Goal: go from **zero access** → **performing file and web operations** as quickly as possible

Artemis comes with a suite of high-performance built-in tools for filesystem access, web searching, and audio processing. These tools are optimized for reliability and speed.

## Quick Setup (Beginner)

1. Most file tools are enabled by default.
2. Web tools require a search provider API key in your `config.json5`.

## File Operations

### `read_file`
Reads the content of a file from the disk.
- **Risk**: Low
- **Parameters**: `path`, `encoding` (optional)

### `write_file`
Writes or overwrites content to a file.
- **Risk**: Medium
- **Parameters**: `path`, `content`

### `list_directory`
Lists all files and folders in a given path.
- **Risk**: Low
- **Parameters**: `path`, `recursive` (optional)

## System & Shell

### `shell`
Executes terminal commands.
- **Risk**: **High**
- **Parameters**: `command`, `cwd`
- **Note**: Always runs in a restricted sandbox. By default, it requires manual user approval for every call.

## Web & Search

### `web_search`
Searches the web using providers like Tavily, Brave, or SerpApi.
- **Parameters**: `query`, `numResults`

### `browser_fetch`
Downloads the content of a webpage and converts it to Markdown for the LLM to read.
- **Parameters**: `url`, `selector` (optional)

## Why it matters

Built-in tools are the foundation of the Artemis "Sentinel" tier. Unlike external skills, these tools are compiled with the core runtime, ensuring they have the lowest latency possible. They use the **Security Gateway** to verify that the agent has the necessary permissions before touching your actual hardware, maintaining high-tier security isolation (Tier 1).

## Tool Permission Reference

| Tool | Risk Level | Requires Approval |
|:---|:---|:---|
| `read_file` | Low | No |
| `write_file` | Medium | Configurable |
| `shell` | High | **Yes** |
| `web_search` | Low | No |
| `transcribe_audio` | Low | No |

## FAQ

**Can I disable the 'shell' tool for safety?**
Yes. Set `tools.shell.enabled: false` in your `config.json5`.

**Where can I find the search API keys?**
You can get them from [Tavily](https://tavily.com/), [Brave Search](https://api.search.brave.com/), or [SerpApi](https://serpapi.com/).

## Troubleshooting (Quick)

**Permission Denied (filesystem)**
- The tool is trying to access a path outside of the `sandbox.allowedPaths`.
- Fix: Add the path to your whitelist in `config.json5`.

**Shell command not found**
- The sandbox environment has a limited `PATH`.
- Fix: Use absolute paths for binaries or add the binary to `sandbox.allowedBinaries`.
