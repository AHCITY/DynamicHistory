# Build both IDs from the same runtime. Neither package is signed.
param([string]$Destination = (Join-Path $PSScriptRoot "dist"))
$ErrorActionPreference = "Stop"
Add-Type -AssemblyName System.IO.Compression.FileSystem
$dir = [IO.Directory]::CreateDirectory($Destination)
$runtime = @("LICENSE","shared.js","matcher.js","matcher-worker.js","background.js","content.js",
    "options.html","options.js","history.js","popup.html","popup.js","ui.css",
    "icon16.png","icon32.png","icon48.png","icon128.png")
foreach ($prefix in @("DynamicHistory","DynamicHistory-AHCITY")) {
    $manifest = Get-Content -Raw -LiteralPath (Join-Path $PSScriptRoot manifest.json) | ConvertFrom-Json
    if ($prefix -eq "DynamicHistory-AHCITY") {
        $manifest.browser_specific_settings.gecko.id = "dynamichistory-ahcity@users.noreply.github.com"
        $manifest.name = "DynamicHistory - AHCITY Fork"
    }
    $file = Join-Path $dir.FullName "$prefix-$($manifest.version)-unsigned.xpi"
    $stream = [IO.File]::Create($file)
    try {
        $archive = [IO.Compression.ZipArchive]::new($stream,[IO.Compression.ZipArchiveMode]::Create)
        try {
            foreach ($item in $runtime) {
                [void][IO.Compression.ZipFileExtensions]::CreateEntryFromFile($archive,(Join-Path $PSScriptRoot $item),$item)
            }
            $writer = [IO.StreamWriter]::new($archive.CreateEntry("manifest.json").Open())
            try { $writer.Write(($manifest | ConvertTo-Json -Depth 12)) } finally { $writer.Dispose() }
        } finally { $archive.Dispose() }
    } finally { $stream.Dispose() }
    $file
}
