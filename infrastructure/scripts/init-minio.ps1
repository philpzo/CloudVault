# ==============================================================================
# CloudVault — Manual Private MinIO Bucket & Least-Privilege App User Init (PowerShell)
# ==============================================================================
$ErrorActionPreference = "Stop"

$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$RootDir = Resolve-Path (Join-Path $ScriptDir "..\..")
$EnvFile = Join-Path $RootDir ".env"
$PolicyFile = Join-Path $RootDir "infrastructure\minio\cloudvault-app-policy.json"

if (Test-Path $EnvFile) {
    Get-Content $EnvFile | ForEach-Object {
        $line = $_.Trim()
        if ($line -and -not $line.StartsWith("#") -and $line.Contains("=")) {
            $parts = $line.Split("=", 2)
            $key = $parts[0].Trim()
            $val = $parts[1].Trim()
            if (-not [Environment]::GetEnvironmentVariable($key)) {
                [Environment]::SetEnvironmentVariable($key, $val, "Process")
            }
        }
    }
}

$MinioUser = $env:MINIO_ROOT_USER
$MinioPass = $env:MINIO_ROOT_PASSWORD
$AppAccessKey = $env:MINIO_APP_ACCESS_KEY
$AppSecretKey = $env:MINIO_APP_SECRET_KEY
$BucketName = if ($env:MINIO_BUCKET_NAME) { $env:MINIO_BUCKET_NAME } else { "cloudvault-private" }

if (-not $MinioUser -or -not $MinioPass) {
    throw "MINIO_ROOT_USER and MINIO_ROOT_PASSWORD must be configured in .env or environment variables."
}
if (-not $AppAccessKey -or -not $AppSecretKey) {
    throw "MINIO_APP_ACCESS_KEY and MINIO_APP_SECRET_KEY must be configured in .env or environment variables."
}

$cmd = "mc alias set cloudvault http://minio:9000 '$MinioUser' '$MinioPass' && mc mb --ignore-existing cloudvault/'$BucketName' && mc anonymous set none cloudvault/'$BucketName' && mc version enable cloudvault/'$BucketName' && mc admin user add cloudvault '$AppAccessKey' '$AppSecretKey' && mc admin policy create cloudvault cloudvault-app-policy /tmp/cloudvault-app-policy.json && mc admin policy attach cloudvault cloudvault-app-policy --user '$AppAccessKey'"

docker run --rm `
    --network cloudvault_network `
    -v "${PolicyFile}:/tmp/cloudvault-app-policy.json:ro" `
    --entrypoint /bin/sh `
    minio/mc:RELEASE.2025-02-15T10-36-16Z `
    -c $cmd

Write-Host "Verified private MinIO bucket ($BucketName) and app user ($AppAccessKey)"
