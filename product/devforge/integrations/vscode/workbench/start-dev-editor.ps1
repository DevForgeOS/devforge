param(
    [Parameter(Mandatory = $true)] [string] $CodeOssRoot,
    [string] $Workspace,
    [string] $ElectronExecutable,
    [string] $ProfilePath,
    [string] $ExtensionsPath,
    [switch] $Hidden
)

$ErrorActionPreference = 'Stop'
$projectRoot = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '../../..')).Path
$sourceRoot = (Resolve-Path -LiteralPath $CodeOssRoot).Path
if (-not $Workspace) { $Workspace = $projectRoot }
$workspacePath = (Resolve-Path -LiteralPath $Workspace).Path
$editor = if ($ElectronExecutable) { (Resolve-Path -LiteralPath $ElectronExecutable).Path } else { Join-Path $sourceRoot '.build/electron/Code - OSS.exe' }
$extension = Join-Path $projectRoot 'apps/vscode-extension'
$profile = if ($ProfilePath) { [IO.Path]::GetFullPath($ProfilePath) } else { Join-Path $projectRoot 'work/experimental-code-oss-profile' }
$extensions = if ($ExtensionsPath) { [IO.Path]::GetFullPath($ExtensionsPath) } else { Join-Path $projectRoot 'work/experimental-code-oss-extensions' }

foreach ($required in @($editor, (Join-Path $sourceRoot 'out/vs/code/electron-browser/workbench/workbench-dev.html'), (Join-Path $extension 'dist/extension.cjs'), (Join-Path $sourceRoot 'node_modules/@vscode/policy-watcher/build/Release/vscode-policy-watcher.node'))) {
    if (-not (Test-Path -LiteralPath $required)) { throw "Required development build file is missing: $required" }
}

New-Item -ItemType Directory -Force -Path $profile, $extensions | Out-Null
$env:VSCODE_DEV = '1'
$env:NODE_ENV = 'development'
function Quote-Argument([string] $value) { '"' + $value.Replace('"', '\"') + '"' }
$arguments = @((Quote-Argument $sourceRoot), (Quote-Argument $workspacePath), '--new-window', '--skip-welcome', '--skip-release-notes', ('--user-data-dir=' + (Quote-Argument $profile)), ('--extensions-dir=' + (Quote-Argument $extensions)), ('--extensionDevelopmentPath=' + (Quote-Argument $extension)))
Write-Host 'Starting experimental Code - OSS with a separate development profile. This is not an installed release.'
if ($Hidden) { Start-Process -FilePath $editor -ArgumentList $arguments -WindowStyle Hidden -PassThru }
else { Start-Process -FilePath $editor -ArgumentList $arguments -PassThru }
