param(
    [Parameter(Mandatory = $true)]
    [System.Net.IPAddress]$IpAddress,
    [ValidateRange(1, 65535)]
    [int]$CertificatePort = 5502
)

$ErrorActionPreference = "Stop"
$keytool = (Get-Command keytool -ErrorAction Stop).Source
$nodeCommand = Get-Command node -ErrorAction SilentlyContinue
$node = if ($nodeCommand) {
    $nodeCommand.Source
} else {
    Join-Path $env:ProgramFiles "nodejs\node.exe"
}
if (-not (Test-Path -LiteralPath $node -PathType Leaf)) {
    throw "Node.js was not found on PATH or at '$node'. Install Node.js or add its installation directory to PATH."
}
$certificateDirectory = Join-Path $env:LOCALAPPDATA "EmergencyResponderLocator\phone-test-https"
$rootStore = Join-Path $certificateDirectory "phone-test-root.p12"
$serverStore = Join-Path $certificateDirectory "phone-test-server.p12"
$rootCertificate = Join-Path $certificateDirectory "phone-test-root.cer"
$passwordFile = Join-Path $certificateDirectory "phone-test-password.txt"
$ipFile = Join-Path $certificateDirectory "phone-test-ip.txt"

New-Item -ItemType Directory -Path $certificateDirectory -Force | Out-Null
$existingIp = if (Test-Path $ipFile) { (Get-Content -Raw $ipFile).Trim() } else { "" }
$needsCertificate = -not (Test-Path $serverStore) -or
    -not (Test-Path $rootCertificate) -or
    -not (Test-Path $passwordFile) -or
    $existingIp -ne $IpAddress.ToString()

if ($needsCertificate) {
    foreach ($file in @(
        $rootStore,
        $serverStore,
        $rootCertificate,
        $passwordFile,
        $ipFile,
        (Join-Path $certificateDirectory "phone-test-server.csr"),
        (Join-Path $certificateDirectory "phone-test-server.cer")
    )) {
        if (Test-Path $file) { Remove-Item -LiteralPath $file -Force }
    }

    $randomBytes = New-Object byte[] 36
    [System.Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($randomBytes)
    $password = [Convert]::ToBase64String($randomBytes)
    [IO.File]::WriteAllText($passwordFile, $password)
    $env:PHONE_TEST_CERT_PASSWORD = $password
    $serverCsr = Join-Path $certificateDirectory "phone-test-server.csr"
    $serverCertificate = Join-Path $certificateDirectory "phone-test-server.cer"
    $san = "ip:$($IpAddress.ToString())"

    & $keytool -genkeypair -alias phone-test-root `
        -dname "CN=Emergency Responder Phone Test Root CA" `
        -keyalg RSA -keysize 3072 -validity 3650 `
        -ext "BC=ca:true" -ext "KU=keyCertSign,cRLSign" `
        -keystore $rootStore -storetype PKCS12 `
        -storepass:env PHONE_TEST_CERT_PASSWORD -keypass:env PHONE_TEST_CERT_PASSWORD
    if ($LASTEXITCODE -ne 0) { throw "Could not create the local test certificate authority." }

    & $keytool -exportcert -alias phone-test-root -keystore $rootStore `
        -storetype PKCS12 -storepass:env PHONE_TEST_CERT_PASSWORD -file $rootCertificate
    if ($LASTEXITCODE -ne 0) { throw "Could not export the phone trust certificate." }

    & $keytool -genkeypair -alias phone-test-server `
        -dname "CN=$($IpAddress.ToString())" `
        -keyalg RSA -keysize 2048 -validity 825 `
        -ext "BC=ca:false" -ext "KU=digitalSignature,keyEncipherment" `
        -ext "EKU=serverAuth" -ext "SAN=$san" `
        -keystore $serverStore -storetype PKCS12 `
        -storepass:env PHONE_TEST_CERT_PASSWORD -keypass:env PHONE_TEST_CERT_PASSWORD
    if ($LASTEXITCODE -ne 0) { throw "Could not create the local HTTPS server key." }

    & $keytool -certreq -alias phone-test-server -keystore $serverStore `
        -storetype PKCS12 -storepass:env PHONE_TEST_CERT_PASSWORD `
        -ext "SAN=$san" -file $serverCsr
    if ($LASTEXITCODE -ne 0) { throw "Could not create the local HTTPS certificate request." }

    & $keytool -gencert -alias phone-test-root -keystore $rootStore `
        -storetype PKCS12 -storepass:env PHONE_TEST_CERT_PASSWORD `
        -infile $serverCsr -outfile $serverCertificate -validity 825 `
        -ext "KU=digitalSignature,keyEncipherment" -ext "EKU=serverAuth" -ext "SAN=$san"
    if ($LASTEXITCODE -ne 0) { throw "Could not sign the local HTTPS server certificate." }

    & $keytool -importcert -alias phone-test-root -keystore $serverStore `
        -storetype PKCS12 -storepass:env PHONE_TEST_CERT_PASSWORD `
        -file $rootCertificate -noprompt
    if ($LASTEXITCODE -ne 0) { throw "Could not install the local certificate chain." }

    & $keytool -importcert -alias phone-test-server -keystore $serverStore `
        -storetype PKCS12 -storepass:env PHONE_TEST_CERT_PASSWORD `
        -file $serverCertificate -noprompt
    if ($LASTEXITCODE -ne 0) { throw "Could not finish the local HTTPS certificate chain." }

    Remove-Item -LiteralPath $rootStore, $serverCsr, $serverCertificate -Force
    [IO.File]::WriteAllText($ipFile, $IpAddress.ToString())
}

$env:PHONE_TEST_TLS_PFX = $serverStore
$env:PHONE_TEST_CA_CERT = $rootCertificate
$env:PHONE_TEST_TLS_PASSWORD = (Get-Content -Raw $passwordFile).Trim()
$env:PHONE_TEST_HTTPS_PORT = "5500"
$env:PHONE_TEST_CERT_PORT = $CertificatePort.ToString()
& $node (Join-Path $PSScriptRoot "phone-test-https-server.js")
