param()
$ErrorActionPreference = 'Stop'
$source = 'https://raw.githubusercontent.com/erorus/shatari-data/master/vendor-items.forever.json'
$target = Join-Path $PSScriptRoot '..\dist\vendor-items.json'
$temp = "$target.tmp"
try {
  Invoke-WebRequest -Uri $source -OutFile $temp -TimeoutSec 30
  $catalog = Get-Content $temp -Raw | ConvertFrom-Json
  $count = @($catalog.PSObject.Properties).Count
  if ($count -lt 100) { throw "Catalog only has $count items; update cancelled." }
  Move-Item -LiteralPath $temp -Destination $target -Force
  Write-Output "Updated $count WoW Forever vendor items from Project Shatari / Wowhead."
} finally {
  if (Test-Path -LiteralPath $temp) { Remove-Item -LiteralPath $temp }
}
