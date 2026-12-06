$ErrorActionPreference = "Stop"
$url = "https://raw.githubusercontent.com/erorus/shatari-data/master/vendor-items.forever.json"
$target = Join-Path $PSScriptRoot "..\public\vendor-items.json"
Invoke-WebRequest -Uri $url -OutFile $target
Write-Output "Updated $target from $url"
