function Assert-SigningEndpoint([string]$Endpoint) {
  $uri = $null
  if (![Uri]::TryCreate($Endpoint, [UriKind]::Absolute, [ref]$uri) -or $uri.Scheme -ne 'https' -or $uri.Host -notmatch '^[a-z0-9-]+\.codesigning\.azure\.net$' -or !$uri.IsDefaultPort -or $uri.AbsolutePath -ne '/' -or $uri.Query -or $uri.Fragment -or $uri.UserInfo) {
    throw 'Use the HTTPS regional endpoint from the Microsoft Artifact Signing account'
  }
}

function Assert-PublisherSignature($Signature, [string]$ExpectedPublisher) {
  if (!$ExpectedPublisher) { throw 'WINDOWS_PUBLISHER_SUBJECT is required' }
  if ($Signature.Status -ne 'Valid') { throw 'Installer Authenticode signature is not trusted' }
  if ($Signature.SignerCertificate.Subject -cne $ExpectedPublisher) { throw 'Installer publisher differs from configured identity' }
  if (!$Signature.TimeStamperCertificate) { throw 'Installer has no verified timestamp' }
}

if ($MyInvocation.InvocationName -ne '.') {
  $ErrorActionPreference = 'Stop'
  $stage = (Resolve-Path $args[0]).Path
  $inputRecord = Get-Content "$stage/input.json" -Raw | ConvertFrom-Json
  $installer = Join-Path "$stage/payload" $inputRecord.installer
  $signature = Get-AuthenticodeSignature -LiteralPath $installer
  Assert-PublisherSignature $signature $env:WINDOWS_PUBLISHER_SUBJECT
  $tools = @(Get-ChildItem "${env:ProgramFiles(x86)}/Windows Kits/10/bin/*/x64/signtool.exe" | Sort-Object FullName)
  if (!$tools.Count) { throw 'Windows SDK SignTool is required' }
  $signtool = $tools[-1].FullName
  & $signtool verify /pa /all /v $installer
  if ($LASTEXITCODE -ne 0) { throw 'SignTool chain/timestamp verification failed' }
  $report = @{kind='authenticode';sourceRevision=$inputRecord.sourceRevision;inputSha256=$inputRecord.inputSha256;sha256=(Get-FileHash $installer -Algorithm SHA256).Hash.ToLowerInvariant();publisher=$env:WINDOWS_PUBLISHER_SUBJECT;certificateThumbprint=$signature.SignerCertificate.Thumbprint;timestampPublisher=$signature.TimeStamperCertificate.Subject;timestampVerified=$true}
  $report | ConvertTo-Json | Set-Content "$stage/signing.json" -Encoding utf8
}
