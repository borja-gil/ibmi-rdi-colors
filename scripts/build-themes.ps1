<#
.SYNOPSIS
  Generates the color themes in themes/ from src/rdi-rules.json and src/variants.json.

.DESCRIPTION
  A variant with "uiFrom" and "editorFrom" instead of "include" is a light
  theme with a dark editor: workbench colors from uiFrom, editor colors and
  token colors from editorFrom, all written into the theme (no include).

  src/rdi-rules.json holds the IBM i token rules. Each rule names a color slot
  ("settings": { "color": "cyan" }) instead of a hex color. src/variants.json
  gives, for every theme, its name, the base theme it includes and the hex color
  of each slot. This script writes one theme file per variant.

  Do not edit the generated *-rdi-color-theme.json files by hand: change the
  rules or the palettes and run this script again.

  Runs on Windows PowerShell 5.1 and PowerShell 7, with nothing to install.

.PARAMETER Check
  Does not write anything: exits with code 1 if any theme file is missing or
  differs from what the sources generate (use it before packaging).

.EXAMPLE
  powershell -ExecutionPolicy Bypass -File scripts/build-themes.ps1
.EXAMPLE
  powershell -ExecutionPolicy Bypass -File scripts/build-themes.ps1 -Check
#>
param(
  [switch]$Check
)

$ErrorActionPreference = 'Stop'

$root = Split-Path -Parent $PSScriptRoot
$utf8 = New-Object System.Text.UTF8Encoding $false

function Read-JsonFile([string]$Path) {
  return [System.IO.File]::ReadAllText($Path, $utf8) | ConvertFrom-Json
}

function Format-JsonString([string]$Text) {
  $sb = New-Object System.Text.StringBuilder
  [void]$sb.Append('"')
  foreach ($ch in $Text.ToCharArray()) {
    switch ($ch) {
      '"'  { [void]$sb.Append('\"') }
      '\'  { [void]$sb.Append('\\') }
      "`n" { [void]$sb.Append('\n') }
      "`r" { [void]$sb.Append('\r') }
      "`t" { [void]$sb.Append('\t') }
      default {
        if ([int]$ch -lt 0x20) { [void]$sb.AppendFormat('\u{0:x4}', [int]$ch) }
        else { [void]$sb.Append($ch) }
      }
    }
  }
  [void]$sb.Append('"')
  return $sb.ToString()
}

# Writes JSON the way the theme files are laid out: two-space indentation,
# every object and array on several lines.
function Format-Json([object]$Value, [int]$Level) {
  $pad = '  ' * ($Level + 1)
  $end = '  ' * $Level
  if ($null -eq $Value) { return 'null' }
  if ($Value -is [string]) { return Format-JsonString $Value }
  if ($Value -is [bool]) { if ($Value) { return 'true' } else { return 'false' } }
  if ($Value -is [int] -or $Value -is [long] -or $Value -is [double] -or $Value -is [decimal]) {
    return [string]::Format([System.Globalization.CultureInfo]::InvariantCulture, '{0}', $Value)
  }
  if ($Value -is [System.Collections.IDictionary]) {
    $items = foreach ($key in $Value.Keys) { $pad + (Format-JsonString $key) + ': ' + (Format-Json $Value[$key] ($Level + 1)) }
    if (-not $items) { return '{}' }
    return "{`n" + ($items -join ",`n") + "`n$end}"
  }
  if ($Value -is [System.Collections.IEnumerable]) {
    $items = foreach ($item in $Value) { $pad + (Format-Json $item ($Level + 1)) }
    if (-not $items) { return '[]' }
    return "[`n" + ($items -join ",`n") + "`n$end]"
  }
  if ($Value -is [System.Management.Automation.PSCustomObject]) {
    $dict = [ordered]@{}
    foreach ($p in $Value.PSObject.Properties) { $dict[$p.Name] = $p.Value }
    return Format-Json $dict $Level
  }
  throw "Unsupported value in JSON: $Value"
}

# Reads a theme and the themes it includes. Returns its colors (included first,
# then its own), tokenColors (in the same order) and semantic token settings.
function Resolve-Theme([string]$Path) {
  $json = Read-JsonFile $Path
  $out = @{ colors = [ordered]@{}; tokenColors = @(); semanticHighlighting = $null; semanticTokenColors = $null }
  if ($json.PSObject.Properties['include']) {
    $base = Resolve-Theme (Join-Path (Split-Path -Parent $Path) $json.include)
    $out.colors = $base.colors
    $out.tokenColors = $base.tokenColors
    $out.semanticHighlighting = $base.semanticHighlighting
    $out.semanticTokenColors = $base.semanticTokenColors
  }
  if ($json.PSObject.Properties['colors']) {
    foreach ($p in $json.colors.PSObject.Properties) { $out.colors[$p.Name] = $p.Value }
  }
  if ($json.PSObject.Properties['tokenColors']) { $out.tokenColors = @($out.tokenColors) + @($json.tokenColors) }
  if ($json.PSObject.Properties['semanticHighlighting']) { $out.semanticHighlighting = $json.semanticHighlighting }
  if ($json.PSObject.Properties['semanticTokenColors']) { $out.semanticTokenColors = $json.semanticTokenColors }
  return $out
}

# Colors of the editor area: in a light theme with a dark editor ("uiFrom" +
# "editorFrom") they come from the dark theme, everything else from the light one.
function Test-EditorColor([string]$Key) {
  return ($Key -match '^(editor|minimap|diffEditor|peekView)') -and ($Key -notmatch '^editorGroup')
}

$rules = Read-JsonFile (Join-Path $root 'src/rdi-rules.json')
$variants = (Read-JsonFile (Join-Path $root 'src/variants.json')).variants

$slots = @($rules | ForEach-Object { $_.settings.color } | Where-Object { $_ } | Sort-Object -Unique)
$failed = $false

foreach ($variant in $variants) {
  $palette = @{}
  foreach ($p in $variant.colors.PSObject.Properties) { $palette[$p.Name] = $p.Value }

  $missing = @($slots | Where-Object { -not $palette.ContainsKey($_) })
  if ($missing.Count) { throw "Variant '$($variant.name)' has no color for: $($missing -join ', ')" }
  $unused = @($palette.Keys | Where-Object { $slots -notcontains $_ })
  if ($unused.Count) { Write-Warning "Variant '$($variant.name)': slots not used by any rule: $($unused -join ', ')" }

  $tokenColors = foreach ($rule in $rules) {
    $out = [ordered]@{}
    foreach ($p in $rule.PSObject.Properties) {
      if ($p.Name -ne 'settings') { $out[$p.Name] = $p.Value; continue }
      $settings = [ordered]@{}
      foreach ($s in $p.Value.PSObject.Properties) {
        if ($s.Name -eq 'color') { $settings['foreground'] = $palette[$s.Value] }
        else { $settings[$s.Name] = $s.Value }
      }
      $out['settings'] = $settings
    }
    $out
  }

  $ui = [ordered]@{}
  if ($variant.PSObject.Properties['uiFrom']) {
    # Light theme with a dark editor: no include. The workbench colors of uiFrom without its
    # editor colors, the editor colors and token colors of editorFrom, then the IBM i rules.
    $light = Resolve-Theme (Join-Path $root $variant.uiFrom)
    $dark = Resolve-Theme (Join-Path $root $variant.editorFrom)
    foreach ($k in $light.colors.Keys) { if (-not (Test-EditorColor $k)) { $ui[$k] = $light.colors[$k] } }
    foreach ($k in $dark.colors.Keys) { if (Test-EditorColor $k) { $ui[$k] = $dark.colors[$k] } }
    $theme = [ordered]@{
      '$schema'     = 'vscode://schemas/color-theme'
      'name'        = $variant.name
      'type'        = 'light'
      'tokenColors' = @($dark.tokenColors) + @($tokenColors)
    }
    if ($null -ne $dark.semanticHighlighting) { $theme['semanticHighlighting'] = $dark.semanticHighlighting }
    if ($null -ne $dark.semanticTokenColors) { $theme['semanticTokenColors'] = $dark.semanticTokenColors }
  }
  else {
    $theme = [ordered]@{
      '$schema'     = 'vscode://schemas/color-theme'
      'name'        = $variant.name
      'include'     = $variant.include
      'tokenColors' = @($tokenColors)
    }
  }
  # Workbench colors (the theme's "colors"), copied as they are.
  if ($variant.PSObject.Properties['uiColors']) {
    foreach ($p in $variant.uiColors.PSObject.Properties) { $ui[$p.Name] = $p.Value }
  }
  if ($ui.Count) { $theme['colors'] = $ui }
  $text = (Format-Json $theme 0) + "`n"
  $path = Join-Path $root ('themes/' + $variant.file)

  if ($Check) {
    $current = if (Test-Path $path) { [System.IO.File]::ReadAllText($path, $utf8) -replace "`r`n", "`n" } else { $null }
    if ($current -ne $text) { Write-Host "OUT OF DATE  themes/$($variant.file)"; $failed = $true }
    else { Write-Host "ok           themes/$($variant.file)" }
  }
  else {
    [System.IO.File]::WriteAllText($path, $text, $utf8)
    Write-Host "written      themes/$($variant.file)"
  }
}

if ($failed) {
  Write-Host 'Run scripts/build-themes.ps1 to regenerate the themes.'
  exit 1
}
