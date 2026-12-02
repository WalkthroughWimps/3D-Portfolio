[CmdletBinding()]
param(
    [string]$MediaRoot,
    [string]$Manifest,
    [switch]$StageUnused,
    [switch]$Remux,
    [string]$OutputDirectory,
    [switch]$Help
)

$ErrorActionPreference = 'Stop'
$toolDirectory = Split-Path -Parent $MyInvocation.MyCommand.Path
$repoRoot = Split-Path -Parent $toolDirectory

function Write-Usage {
    @'
Usage:
  check-media.bat -MediaRoot "D:\Video\Media"
  check-media.bat -MediaRoot "D:\Video\Media" -Manifest "D:\Video\sunil-timeline.json" -StageUnused
  check-media.bat -MediaRoot "D:\Video\Media" -Remux

Defaults: uses sunil-tools\sunil-timeline.json when present, otherwise the
repository timeline-extract.json. The script only reports by default.

-StageUnused copies unreferenced media to a timestamped sibling review folder.
It requires an explicit complete manifest and no manifest warnings/errors.
-Remux makes stream-copy remuxes only for files that probe and fully decode
without errors. It writes to a timestamped sibling review folder and copies
the untouched originals under that folder's _originals directory. It never
replaces source files. Decode errors are reported as not repairable by remux.
'@ | Write-Host
}

function Resolve-InputPath([string]$Path, [string]$Base) {
    if ([string]::IsNullOrWhiteSpace($Path)) { return $null }
    if (-not [IO.Path]::IsPathRooted($Path)) { $Path = Join-Path $Base $Path }
    try { return [IO.Path]::GetFullPath($Path) } catch { return $null }
}

function Add-ManifestPath([System.Collections.Generic.HashSet[string]]$Set, [string]$Path, [string]$Base) {
    $resolved = Resolve-InputPath $Path $Base
    if ($resolved) { [void]$Set.Add($resolved.TrimEnd('\').ToLowerInvariant()) }
}

function Get-UniqueSiblingDirectory([string]$Root, [string]$Label) {
    $parent = Split-Path -Parent $Root
    $leaf = Split-Path -Leaf $Root
    $stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
    $candidate = Join-Path $parent ("{0}_{1}_{2}" -f $leaf, $Label, $stamp)
    $suffix = 1
    while (Test-Path -LiteralPath $candidate) {
        $candidate = Join-Path $parent ("{0}_{1}_{2}_{3}" -f $leaf, $Label, $stamp, $suffix)
        $suffix++
    }
    return $candidate
}

function Get-RelativePathSafe([string]$Root, [string]$Path) {
    $rootFull = [IO.Path]::GetFullPath($Root).TrimEnd('\') + '\'
    $pathFull = [IO.Path]::GetFullPath($Path)
    if (-not $pathFull.StartsWith($rootFull, [StringComparison]::OrdinalIgnoreCase)) {
        throw "Refusing path outside media root: $Path"
    }
    return $pathFull.Substring($rootFull.Length)
}

if ($Help -or $args -contains '/?') { Write-Usage; exit 0 }
if (-not $MediaRoot) { $MediaRoot = Read-Host 'Media folder to scan (source files are never changed)' }
$MediaRoot = Resolve-InputPath $MediaRoot (Get-Location).Path
if (-not $MediaRoot -or -not (Test-Path -LiteralPath $MediaRoot -PathType Container)) {
    Write-Error 'MediaRoot must name an existing folder.'; exit 2
}
$MediaRoot = (Get-Item -LiteralPath $MediaRoot).FullName

if (-not $Manifest) {
    $candidate = Join-Path $toolDirectory 'sunil-timeline.json'
    if (-not (Test-Path -LiteralPath $candidate)) { $candidate = Join-Path $repoRoot 'timeline-extract.json' }
    $Manifest = $candidate
}
$Manifest = Resolve-InputPath $Manifest (Get-Location).Path
if (-not $Manifest -or -not (Test-Path -LiteralPath $Manifest -PathType Leaf)) {
    Write-Error "Manifest not found: $Manifest"; exit 2
}
$manifestBase = Split-Path -Parent $Manifest

$ffprobe = Get-Command ffprobe.exe -ErrorAction SilentlyContinue
if (-not $ffprobe) { $ffprobe = Get-Command ffprobe -ErrorAction SilentlyContinue }
$ffmpeg = Get-Command ffmpeg.exe -ErrorAction SilentlyContinue
if (-not $ffmpeg) { $ffmpeg = Get-Command ffmpeg -ErrorAction SilentlyContinue }
if (-not $ffprobe -or -not $ffmpeg) {
    Write-Error 'ffprobe and ffmpeg must both be available on PATH. Install a local FFmpeg build, then reopen the command window.'; exit 2
}

$manifestObject = $null
try { $manifestObject = Get-Content -LiteralPath $Manifest -Raw | ConvertFrom-Json }
catch { Write-Error "Manifest JSON could not be read: $($_.Exception.Message)"; exit 2 }

$usedPaths = [System.Collections.Generic.HashSet[string]]::new([StringComparer]::OrdinalIgnoreCase)
$pathPropertyCount = 0
$pathFields = @('path', 'sourcePath', 'filePath', 'mediaPath')
foreach ($field in $pathFields) {
    if ($manifestObject.PSObject.Properties.Name -contains $field) {
        foreach ($entry in @($manifestObject.$field)) {
            if ($entry -is [string]) { Add-ManifestPath $usedPaths $entry $manifestBase; $pathPropertyCount++ }
        }
    }
}
foreach ($collectionName in @('media', 'items', 'clips', 'references')) {
    if ($manifestObject.PSObject.Properties.Name -contains $collectionName) {
        foreach ($entry in @($manifestObject.$collectionName)) {
            if ($null -eq $entry) { continue }
            foreach ($field in $pathFields) {
                if ($entry.PSObject.Properties.Name -contains $field -and $entry.$field -is [string]) {
                    Add-ManifestPath $usedPaths $entry.$field $manifestBase; $pathPropertyCount++
                }
            }
        }
    }
}

$timelineExtract = ($manifestObject.PSObject.Properties.Name -contains 'selectedSequences') -and ($manifestObject.PSObject.Properties.Name -contains 'timebaseTicksPerSecond')
$complete = ($manifestObject.PSObject.Properties.Name -contains 'scanComplete') -and ($manifestObject.scanComplete -eq $true)
$warnings = @(); $errors = @()
if ($manifestObject.PSObject.Properties.Name -contains 'warnings') { $warnings = @($manifestObject.warnings) | Where-Object { -not [string]::IsNullOrWhiteSpace([string]$_) } }
if ($manifestObject.PSObject.Properties.Name -contains 'errors') { $errors = @($manifestObject.errors) | Where-Object { -not [string]::IsNullOrWhiteSpace([string]$_) } }
$manifestRootAligned = $false
if ($manifestObject.PSObject.Properties.Name -contains 'media' -and @($manifestObject.media).Count -gt 0) {
    $rootPrefix = [IO.Path]::GetFullPath($MediaRoot).TrimEnd('\') + '\'
    $mediaPaths = @($manifestObject.media | ForEach-Object { if ($_.PSObject.Properties.Name -contains 'path' -and $_.path -is [string]) { Resolve-InputPath $_.path $manifestBase } })
    $manifestRootAligned = $mediaPaths.Count -gt 0
    foreach ($mediaPath in $mediaPaths) {
        if (-not $mediaPath -or -not $mediaPath.StartsWith($rootPrefix, [StringComparison]::OrdinalIgnoreCase) -or -not (Test-Path -LiteralPath $mediaPath -PathType Leaf)) { $manifestRootAligned = $false; break }
    }
}
$canStageUnused = $complete -and $warnings.Count -eq 0 -and $errors.Count -eq 0 -and $pathPropertyCount -gt 0 -and $manifestRootAligned
if ($timelineExtract) { $canStageUnused = $false }

$extensions = @('.mp4','.mov','.mxf','.avi','.mkv','.webm','.mpg','.mpeg','.m4v','.mts','.m2ts','.ts','.wmv','.3gp','.mp3','.wav','.m4a','.aac','.flac','.ogg','.opus','.wma','.aiff','.aif','.caf')
$files = @(Get-ChildItem -LiteralPath $MediaRoot -File -Recurse | Where-Object {
    $extensions -contains $_.Extension.ToLowerInvariant() -and $_.FullName -notmatch '[\\/](?:_unused[^\\/]*|_remuxed[^\\/]*|_originals)(?:[\\/]|$)'
})
if ($files.Count -eq 0) { Write-Host "No supported audio/video files found under $MediaRoot"; exit 0 }

$stageDir = $null
$remuxDir = $null
if ($StageUnused -and -not $canStageUnused) {
    Write-Warning 'Unused-media staging is blocked: the manifest must explicitly certify a complete scan with no warnings/errors, and every declared media path must resolve inside this media folder. No media will be organized.'
    if ($timelineExtract) { Write-Warning 'timeline-extract.json covers selected sequences only; it cannot establish that files are unused.' }
}
if ($StageUnused -and $canStageUnused) { $stageDir = Get-UniqueSiblingDirectory $MediaRoot 'unused-review' }
if ($Remux) { $remuxDir = Get-UniqueSiblingDirectory $MediaRoot 'remux-review' }

$runStamp = Get-Date -Format 'yyyyMMdd-HHmmss'
$reportDir = if ($OutputDirectory) { Resolve-InputPath $OutputDirectory (Get-Location).Path } else { Join-Path $toolDirectory 'reports' }
New-Item -ItemType Directory -Path $reportDir -Force | Out-Null
$reportPath = Join-Path $reportDir "media-check-$runStamp.csv"
$results = [System.Collections.Generic.List[object]]::new()
$fileIndex = 0
foreach ($file in $files) {
    $fileIndex++
    $canonical = $file.FullName.TrimEnd('\').ToLowerInvariant()
    $isUsed = $usedPaths.Contains($canonical)
    $status = 'unchecked'; $probeError = ''; $decodeError = ''; $probeJson = $null
    Write-Progress -Activity 'Checking media with ffprobe and ffmpeg' -Status "$fileIndex / $($files.Count): $($file.Name)" -PercentComplete ([int](100 * $fileIndex / $files.Count))

    try {
        $probeText = & $ffprobe.Source -v error -show_error -show_format -show_streams -of json $file.FullName 2>&1
        $probeExit = $LASTEXITCODE
        $probeError = (@($probeText | Where-Object { $_ -is [string] }) -join "`n").Trim()
        if ($probeExit -eq 0) {
            try { $probeJson = ($probeText -join "`n") | ConvertFrom-Json } catch { $probeError = 'ffprobe returned invalid JSON.' }
        }
        if ($probeExit -ne 0 -or -not $probeJson -or @($probeJson.streams).Count -eq 0) {
            $status = 'probe-error'
            if (-not $probeError) { $probeError = 'No readable media streams were reported.' }
        } else {
            $decodeText = & $ffmpeg.Source -nostdin -v error -xerror -i $file.FullName -map '0:v?' -map '0:a?' -f null NUL 2>&1
            $decodeExit = $LASTEXITCODE
            $decodeError = (@($decodeText | ForEach-Object { [string]$_ }) -join "`n").Trim()
            if ($decodeExit -ne 0 -or $decodeError) { $status = 'decode-error' }
            else { $status = 'ok' }
        }
    } catch { $status = 'check-error'; $probeError = $_.Exception.Message }

    $stagePath = ''; $remuxPath = ''; $originalPath = ''; $action = ''
    if (-not $isUsed -and $stageDir) {
        try {
            $relative = Get-RelativePathSafe $MediaRoot $file.FullName
            $stagePath = Join-Path $stageDir $relative
            New-Item -ItemType Directory -Path (Split-Path -Parent $stagePath) -Force | Out-Null
            if (Test-Path -LiteralPath $stagePath) { throw "Destination already exists: $stagePath" }
            Copy-Item -LiteralPath $file.FullName -Destination $stagePath
            $action = 'copied-to-unused-review'
        } catch { $action = 'stage-failed'; $probeError = ($probeError + ' ' + $_.Exception.Message).Trim() }
    } elseif (-not $isUsed) { $action = 'candidate-unused-review-only' }
    else { $action = 'referenced' }

    if ($Remux -and $status -eq 'ok') {
        try {
            $relative = Get-RelativePathSafe $MediaRoot $file.FullName
            $originalPath = Join-Path (Join-Path $remuxDir '_originals') $relative
            $remuxPath = Join-Path $remuxDir $relative
            $parent = Split-Path -Parent $remuxPath
            New-Item -ItemType Directory -Path $parent -Force | Out-Null
            New-Item -ItemType Directory -Path (Split-Path -Parent $originalPath) -Force | Out-Null
            $remuxName = [IO.Path]::GetFileNameWithoutExtension($remuxPath) + '.remuxed' + [IO.Path]::GetExtension($remuxPath)
            $remuxPath = Join-Path $parent $remuxName
            if ((Test-Path -LiteralPath $originalPath) -or (Test-Path -LiteralPath $remuxPath)) { throw 'Remux review destination already exists.' }
            Copy-Item -LiteralPath $file.FullName -Destination $originalPath
            $remuxText = & $ffmpeg.Source -nostdin -v error -xerror -i $file.FullName -map 0 -c copy $remuxPath 2>&1
            $remuxExit = $LASTEXITCODE
            if ($remuxExit -ne 0 -or -not (Test-Path -LiteralPath $remuxPath)) {
                Remove-Item -LiteralPath $remuxPath -Force -ErrorAction SilentlyContinue
                $action += '; remux-failed'
                $decodeError = ((@($remuxText | ForEach-Object { [string]$_ }) -join "`n").Trim())
            } else {
                $verifyProbe = & $ffprobe.Source -v error -show_streams -of json $remuxPath 2>&1
                $verifyProbeExit = $LASTEXITCODE
                $verifyDecode = & $ffmpeg.Source -nostdin -v error -xerror -i $remuxPath -map '0:v?' -map '0:a?' -f null NUL 2>&1
                $verifyDecodeExit = $LASTEXITCODE
                if ($verifyProbeExit -ne 0 -or $verifyDecodeExit -ne 0) { $action += '; remux-output-check-failed'; $decodeError = 'The remux output did not pass a fresh probe/decode check.' }
                else { $action += '; remux-review-created-and-checked' }
            }
        } catch { $action += '; remux-failed'; $probeError = ($probeError + ' ' + $_.Exception.Message).Trim() }
    } elseif ($Remux -and $status -eq 'decode-error') {
        $action += '; remux-skipped-decode-error'
        $decodeError = ($decodeError + ' Decode errors indicate damaged/unsupported content; remux cannot repair decoded media corruption.').Trim()
    } elseif ($Remux -and $status -ne 'ok') { $action += '; remux-skipped-check-failed' }

    $results.Add([pscustomobject]@{
        file = $file.FullName; bytes = $file.Length; referencedByManifest = $isUsed
        check = $status; action = $action; unusedReviewCopy = $stagePath
        remuxReviewFile = $remuxPath; preservedOriginalCopy = $originalPath
        probeError = $probeError; decodeError = $decodeError
    })
}
Write-Progress -Activity 'Checking media with ffprobe and ffmpeg' -Completed
$results | Export-Csv -LiteralPath $reportPath -NoTypeInformation -Encoding UTF8

Write-Host "Checked $($files.Count) file(s). Report: $reportPath"
Write-Host "Manifest: $Manifest"
Write-Host "Referenced paths recognized: $pathPropertyCount; unique paths: $($usedPaths.Count); complete scan: $complete; warnings: $($warnings.Count); errors: $($errors.Count)"
if ($stageDir) { Write-Host "Unused review copies: $stageDir" } elseif ($StageUnused) { Write-Host 'No unused files were copied.' }
if ($remuxDir) { Write-Host "Remux review outputs and preserved originals: $remuxDir" }
$bad = @($results | Where-Object { $_.check -ne 'ok' }).Count
Write-Host "Integrity failures/check errors: $bad"
if ($bad -gt 0) { Write-Host 'Files with decode errors are not repaired by remux; see the report.' }
exit 0
