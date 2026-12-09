$ErrorActionPreference = 'Stop'
$repo = 'wilrd14/Calculadora-Tarifas'

Push-Location (Join-Path $PSScriptRoot '..')
try {
  $config = Get-Content 'src-tauri/tauri.conf.json' -Raw | ConvertFrom-Json
  $package = Get-Content 'package.json' -Raw | ConvertFrom-Json
  $cargo = Get-Content 'src-tauri/Cargo.toml' -Raw
  $cargoVersion = [regex]::Match($cargo, '(?m)^version\s*=\s*"([^"]+)"').Groups[1].Value
  $version = $config.version
  if ($version -ne $package.version -or $version -ne $cargoVersion) {
    throw 'Las versiones de npm, Cargo y Tauri deben coincidir.'
  }

  $keyPath = Join-Path $env:USERPROFILE '.tauri\calculadora-tarifas.key'
  if (!(Test-Path -LiteralPath $keyPath -PathType Leaf)) {
    throw 'No se encontró la clave local de firma de Cotizo.'
  }
  $publicKey = (Get-Content -LiteralPath "$keyPath.pub" -Raw).Trim()
  if ($publicKey -cne $config.plugins.updater.pubkey) {
    throw 'La clave pública local no coincide con la que usa el actualizador.'
  }

  node --test tests/client-quote-directory.test.mjs
  if ($LASTEXITCODE -ne 0) { throw 'Fallaron las pruebas de carpetas por cliente.' }

  node -e "const { spawnSync } = require('node:child_process'); const env = { ...process.env, TAURI_SIGNING_PRIVATE_KEY: process.argv[1], TAURI_SIGNING_PRIVATE_KEY_PASSWORD: process.env.TAURI_SIGNING_PRIVATE_KEY_PASSWORD ?? '' }; const build = spawnSync(process.execPath, ['node_modules/@tauri-apps/cli/tauri.js', 'build', '--ci', '--bundles', 'nsis'], { stdio: 'inherit', env }); process.exit(build.status ?? 1)" $keyPath
  if ($LASTEXITCODE -ne 0) { throw 'Falló la compilación o firma del instalador.' }

  $name = "Cotizo_${version}_x64-setup.exe"
  $installer = Get-Item -LiteralPath "src-tauri/target/release/bundle/nsis/$name"
  $signature = (Get-Content -LiteralPath "$($installer.FullName).sig" -Raw).Trim()
  $asset = @{ signature = $signature; url = "https://github.com/$repo/releases/download/v$version/$name" }
  $manifest = Join-Path $installer.DirectoryName 'latest.json'
  @{
    version = $version
    platforms = @{ 'windows-x86_64' = $asset; 'windows-x86_64-nsis' = $asset }
  } | ConvertTo-Json -Depth 5 | Set-Content -LiteralPath $manifest -Encoding utf8

  Get-Item -LiteralPath $installer.FullName, "$($installer.FullName).sig", $manifest | Select-Object -ExpandProperty FullName
} finally {
  Pop-Location
}
