param(
  [string]$OutputDirectory
)

$ErrorActionPreference = 'Stop'
$repoRoot = (Resolve-Path (Join-Path $PSScriptRoot '../..')).Path
if (!$OutputDirectory) {
  $OutputDirectory = Join-Path $repoRoot 'dist/Sokoban'
}
$stage = Join-Path $repoRoot ('.work/neutralino-windows-' + [guid]::NewGuid().ToString('N'))
$resources = Join-Path $stage 'resources'
New-Item -ItemType Directory -Force $resources, (Join-Path $resources 'icons'), (Join-Path $resources 'js') | Out-Null

Copy-Item (Join-Path $PSScriptRoot 'index.html') (Join-Path $resources 'index.html')
Copy-Item (Join-Path $PSScriptRoot 'main.js') (Join-Path $resources 'main.js')
Copy-Item (Join-Path $repoRoot 'fonts') $resources -Recurse
Copy-Item (Join-Path $repoRoot 'main.js') (Join-Path $resources 'web-main.js')
New-Item -ItemType Directory -Force (Join-Path $resources 'level-data') | Out-Null
Copy-Item (Join-Path $repoRoot 'level-data/*.sok') (Join-Path $resources 'level-data')
foreach ($file in @('main.css')) {
  Copy-Item (Join-Path $repoRoot $file) $resources
}
foreach ($directory in @('images', 'libs', 'sok')) {
  Copy-Item (Join-Path $repoRoot $directory) $resources -Recurse
}
New-Item -ItemType Directory -Force (Join-Path $resources 'audio') | Out-Null
Copy-Item (Join-Path $repoRoot 'audio/*.wav') (Join-Path $resources 'audio')
Copy-Item (Join-Path $repoRoot 'images/appIcon.png') (Join-Path $resources 'icons/appIcon.png')
Copy-Item (Join-Path $PSScriptRoot 'neutralino.config.json') (Join-Path $stage 'neutralino.config.json')

Push-Location $stage
try {
  npm install --no-save --package-lock=false @neutralinojs/lib@6.11.0
  if ($LASTEXITCODE -ne 0) { throw 'Neutralino client installation failed.' }
  Copy-Item 'node_modules/@neutralinojs/lib/dist/neutralino.js' 'resources/js/neutralino.js'
  npx -y @neutralinojs/neu@11.8.0 update
  if ($LASTEXITCODE -ne 0) { throw 'Neutralino runtime update failed.' }
  npx -y @neutralinojs/neu@11.8.0 build --clean --release --config-file neutralino.config.json
  if ($LASTEXITCODE -ne 0) { throw 'Neutralino release build failed.' }

  $binary = Join-Path $stage 'dist/sokoban/sokoban-win_x64.exe'
  $archive = Join-Path $stage 'dist/sokoban/resources.neu'
  foreach ($file in @($binary, $archive)) {
    if (!(Test-Path $file)) { throw "Missing build artifact: $file" }
  }
  New-Item -ItemType Directory -Force $OutputDirectory | Out-Null
  Copy-Item $binary (Join-Path $OutputDirectory 'Sokoban.exe') -Force
  Copy-Item $archive (Join-Path $OutputDirectory 'resources.neu') -Force
  $levelData = Join-Path $OutputDirectory 'level-data'
  New-Item -ItemType Directory -Force $levelData | Out-Null
  Copy-Item (Join-Path $repoRoot 'level-data/*.sok') $levelData -Force
} finally {
  Pop-Location
}

Write-Output "Built: $OutputDirectory"
Write-Output "Stage and evidence: $stage"
