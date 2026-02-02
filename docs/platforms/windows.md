---
title: Windows
description: Running ArtemisTower on Windows 10/11
---

# Windows

Goal: go from **PowerShell** → **fully operational Windows AI assistant** as quickly as possible

ArtemisTower is optimized for the Windows ecosystem, using native APIs for secret storage and inter-process communication.

## Prerequisites

### 1. Install Bun
Open PowerShell and run:
```powershell
powershell -c "irm bun.sh/install.ps1 | iex"
```

### 2. Install Git
```powershell
winget install Git.Git
```

## Installation

```powershell
# Clone repository
git clone https://github.com/artemis-tower/artemis-tower.git
cd artemis-tower

# Install dependencies
bun install

# Initialize configuration
artemis init
```

## Windows-Specific Features

### Secret Storage
Artemis uses the **Windows Credential Manager** to keep your API keys safe. You can find them under "Windows Credentials" prefixed with `artemis-`.

### Inter-Process Communication
On Windows, services communicate via **Named Pipes**. 
Default path: `\\.\pipe\artemis-bus`

## Running as a Background Service

### Using Task Scheduler (Recommended)
1. Create a "Basic Task" in Task Scheduler.
2. Trigger: "When I log on".
3. Action: "Start a program".
4. Program: `bun`.
5. Arguments: `run start` (ensure `artemis` CLI is in your path).

## Why it matters

Windows is the most common desktop environment. By using native Named Pipes instead of TCP sockets for local IPC, we avoid firewall prompts and provide a more secure, "stealth" installation that feels like a native part of the OS.

## FAQ

**Do I need WSL (Windows Subsystem for Linux)?**
No. ArtemisTower runs natively on Windows.

**Which terminal should I use?**
PowerShell 7+ or the modern Windows Terminal are highly recommended for the best emoji and formatting support in the CLI.

## Troubleshooting (Quick)

**Execution Policy Error**
- PowerShell may block the Bun installation script.
- Fix: Run `Set-ExecutionPolicy RemoteSigned -Scope CurrentUser`.

**Keytar / Secret Storage Fails**
- Ensure you aren't running in a restricted session (like a Windows Sandbox).
- Fix: Run PowerShell as your standard user (not Administrator) to ensure access to your user's Credential Manager.
