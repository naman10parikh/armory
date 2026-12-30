# install.ps1 — Wire Armory into any coding harness (Windows / PowerShell).
#
# Usage:
#   .\install.ps1                     Auto-detect harness from current directory
#   .\install.ps1 -Cli claude         Target a specific harness
#   .\install.ps1 -Help

param(
  [string]$Cli = "",
  [switch]$Help
)

$ErrorActionPreference = "Stop"
$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Definition

# ── colours ───────────────────────────────────────────────────────────────────
function OK   ($msg) { Write-Host "  [OK] $msg" -ForegroundColor Green }
function INFO ($msg) { Write-Host "  --> $msg"  -ForegroundColor Cyan  }
function WARN ($msg) { Write-Host "  [!] $msg"  -ForegroundColor Yellow }
function DIE  ($msg) { Write-Host "  [X] $msg"  -ForegroundColor Red; exit 1 }

# ── help ──────────────────────────────────────────────────────────────────────
function Show-Help {
  Write-Host @"

Armory installer (Windows) — wire the 60,000+ component registry into any coding harness.

Usage:
  .\install.ps1                   Auto-detect harness from current directory
  .\install.ps1 -Cli <harness>    Target a specific harness
  .\install.ps1 -Help             Show this message

Supported harnesses: claude, codex, opencode, gemini, hermes

Per-harness install command (no script needed):
  Claude Code : claude plugin marketplace add naman10parikh/armory && claude plugin install armory@armory
  Codex       : codex plugin marketplace add naman10parikh/armory
  OpenCode    : (opencode.json auto-discovered — copy from armory repo into project)
  Gemini CLI  : (copy .gemini\settings.json from armory repo into project)
  Hermes      : hermes plugin add naman10parikh/armory

"@
}

if ($Help) { Show-Help; exit 0 }

# ── MCP JSON merge ─────────────────────────────────────────────────────────────
function Inject-McpEntry {
  param([string]$Target, [string]$Key, [hashtable]$Entry = @{ command = "npx"; args = @("-y", "armory-mcp") })

  if (-not (Test-Path $Target)) {
    $cfg = @{ $Key = @{ armory = $entry } }
    $cfg | ConvertTo-Json -Depth 10 | Set-Content $Target -Encoding UTF8
    OK "Created $Target with armory MCP entry"
    return
  }

  $raw = Get-Content $Target -Raw -Encoding UTF8
  try {
    $cfg = $raw | ConvertFrom-Json -AsHashtable
  } catch {
    WARN "Could not parse $Target — add this under `"$Key`" by hand: `"armory`": $($Entry | ConvertTo-Json -Compress)"
    return
  }

  if ($cfg[$Key] -and $cfg[$Key]["armory"]) {
    WARN "armory entry already present in $Target — skipping"
    return
  }

  if (-not $cfg[$Key]) { $cfg[$Key] = @{} }
  $cfg[$Key]["armory"] = $entry
  $cfg | ConvertTo-Json -Depth 10 | Set-Content $Target -Encoding UTF8
  OK "Merged armory MCP entry into $Target"
}

# ── detect harness ─────────────────────────────────────────────────────────────
function Detect-Harness {
  if ((Test-Path ".claude") -or (Test-Path ".claude\settings.json")) { return "claude" }
  if ((Test-Path ".codex")  -or (Test-Path ".codex\config.toml"))    { return "codex"  }
  if ((Test-Path "opencode.json") -or (Test-Path ".opencode"))       { return "opencode" }
  if ((Test-Path ".gemini") -or (Test-Path ".gemini\settings.json")) { return "gemini" }
  if (Test-Path ".hermes")                                            { return "hermes" }
  return "unknown"
}

# ── per-harness install ────────────────────────────────────────────────────────
function Install-Claude {
  Write-Host "`nInstalling Armory for Claude Code" -ForegroundColor White
  INFO "Step 1: Wiring armory-mcp into .mcp.json"
  Inject-McpEntry ".mcp.json" "mcpServers"
  INFO "Step 2: Installing the Claude Code plugin"
  Write-Host "`nRun these commands now:" -ForegroundColor White
  Write-Host "  claude plugin marketplace add naman10parikh/armory"
  Write-Host "  claude plugin install armory@armory`n"
  OK "MCP wired. Run the two commands above to complete plugin install."
}

function Install-Codex {
  Write-Host "`nInstalling Armory for Codex" -ForegroundColor White
  if (-not (Test-Path ".codex")) { New-Item -ItemType Directory -Path ".codex" | Out-Null }
  # Codex reads one TOML file, once you trust the project (same as install.sh).
  $toml = ".codex/config.toml"
  if ((Test-Path $toml) -and (Select-String -Path $toml -Pattern '^\s*\[mcp_servers\.armory\]' -Quiet)) {
    WARN "armory entry already present in $toml — skipping"
  } else {
    Add-Content $toml "`n[mcp_servers.armory]`ncommand = `"npx`"`nargs = [`"-y`", `"armory-mcp`"]" -Encoding Ascii
    OK "Added armory MCP entry to $toml"
  }
  Write-Host "`nRun this to add the marketplace:" -ForegroundColor White
  Write-Host "  codex plugin marketplace add naman10parikh/armory`n"
  OK "MCP wired. Add the marketplace to complete install."
}

function Install-OpenCode {
  Write-Host "`nInstalling Armory for OpenCode" -ForegroundColor White
  # OpenCode takes a typed entry with the command and its args in one array (same as install.sh and cli/src/targets.ts).
  Inject-McpEntry "opencode.json" "mcp" @{ type = "local"; command = @("npx", "-y", "armory-mcp") }
  OK "Done. OpenCode auto-discovers opencode.json from the project root."
}

function Install-Gemini {
  Write-Host "`nInstalling Armory for Gemini CLI" -ForegroundColor White
  if (-not (Test-Path ".gemini")) { New-Item -ItemType Directory -Path ".gemini" | Out-Null }
  Inject-McpEntry ".gemini\settings.json" "mcpServers"
  OK "Done. Restart Gemini CLI to pick up the new MCP server."
}

function Install-Hermes {
  Write-Host "`nInstalling Armory for Hermes" -ForegroundColor White
  # Hermes reads one YAML file in the home folder. This script does not edit it: it checks the file and shows the block
  # (same as install.sh).
  $yaml = Join-Path $HOME ".hermes/config.yaml"
  if ((Test-Path $yaml) -and ((Get-Content $yaml -Raw) -match '(?ms)^mcp_servers:(?:(?!^[^\s#]).)*?^[ \t]+armory:')) {
    OK "armory is already in ~/.hermes/config.yaml. Restart Hermes to activate."
    return
  }
  Write-Host "`nAdd this to ~/.hermes/config.yaml (if mcp_servers is already there, add only the armory part under it):`n" -ForegroundColor White
  Write-Host "mcp_servers:`n  armory:`n    command: npx`n    args: [`"-y`", `"armory-mcp`"]"
  Write-Host "`nOptional: hermes plugin add naman10parikh/armory`n"
  DIE "Not wired yet: add the block above to ~/.hermes/config.yaml, then restart Hermes."
}

# ── main ───────────────────────────────────────────────────────────────────────
Write-Host "`nArmory v0.2.0 installer (Windows)" -ForegroundColor White
Write-Host "Repo: $ScriptDir"

$harness = $Cli
if (-not $harness) {
  $harness = Detect-Harness
  if ($harness -eq "unknown") {
    WARN "No harness detected. Use -Cli <harness> to target one explicitly."
    Show-Help
    exit 0
  }
  INFO "Detected harness: $harness"
}

switch ($harness) {
  "claude"   { Install-Claude   }
  "codex"    { Install-Codex    }
  "opencode" { Install-OpenCode }
  "gemini"   { Install-Gemini   }
  "hermes"   { Install-Hermes   }
  default    { DIE "Unknown harness '$harness'. Supported: claude, codex, opencode, gemini, hermes" }
}

Write-Host "`nArmory install complete" -ForegroundColor White
Write-Host "  MCP server : npx -y armory-mcp (starts on-demand)"
Write-Host "  Skills     : $ScriptDir\skills\"
Write-Host "  Subagents  : $ScriptDir\subagents\"
Write-Host "  Workflows  : $ScriptDir\workflows\"
Write-Host "  Rules      : $ScriptDir\claudemd-rules\"
Write-Host "  Docs       : https://armory-murex.vercel.app`n"
