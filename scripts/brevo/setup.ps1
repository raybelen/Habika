param([switch]$Preview)
$ErrorActionPreference = 'Stop'
$project = 'dgbsokypioqtobvenpvr'
$cli = Join-Path $PSScriptRoot '..\..\node_modules\.bin\supabase.cmd'
$previous = @($env:BREVO_SMTP_LOGIN, $env:BREVO_SENDER_EMAIL, $env:BREVO_SMTP_KEY)
$allowed = @(
    'auth.email.smtp.enabled', 'auth.email.smtp.host', 'auth.email.smtp.port',
    'auth.email.smtp.user', 'auth.email.smtp.pass', 'auth.email.smtp.admin_email',
    'auth.email.smtp.sender_name', 'auth.rate_limit.email_sent'
)
function Get-HabikaChanges {
    $result = & $cli config diff --workdir $PSScriptRoot "--remote=$project" --output-format json
    if ($LASTEXITCODE -ne 0) { throw 'Could not compare the Supabase configuration.' }
    $diff = $result | ConvertFrom-Json
    if ($diff.target.project_ref -ne $project) { throw 'Unexpected Supabase project.' }
    foreach ($change in $diff.changes) {
        if ($change.declared) {
            $path = $change.path -join '.'
            if ($path -notin $allowed) { throw "Unexpected configuration change: $path" }
            $path
        }
    }
}

try {
    if ($Preview) {
        $env:BREVO_SMTP_LOGIN = 'placeholder@example.invalid'
        $env:BREVO_SENDER_EMAIL = 'sender@example.invalid'
        $env:BREVO_SMTP_KEY = 'placeholder'
    } else {
        Write-Host 'Habika | Supabase Auth email via Brevo'
        Write-Host 'Open Brevo Settings > SMTP & API > SMTP. Copy Login, not the key or the server name.'
        Write-Host 'All three inputs are hidden. Press Enter after each one.'
        function Read-HabikaValue([string]$Label) {
            $inputValue = Read-Host $Label -AsSecureString
            try {
                return [System.Net.NetworkCredential]::new('', $inputValue).Password.Trim()
            } finally {
                $inputValue.Dispose()
            }
        }
        $emailPattern = '^[^@\s]+@[^@\s]+\.[^@\s]+$'
        do {
            $login = Read-HabikaValue '1/3 SMTP Login (email-shaped value on the Brevo SMTP tab)'
            $valid = $login -match $emailPattern -and $login -notmatch '^(xsmtpsib|xkeysib)-'
            if (!$valid) { Write-Warning 'Copy the Login email address from the SMTP tab.' }
        } until ($valid)
        $env:BREVO_SMTP_LOGIN = $login
        do {
            $sender = Read-HabikaValue '2/3 Verified sender email'
            $valid = $sender -match $emailPattern -and $sender -notmatch '^(xsmtpsib|xkeysib)-'
            if (!$valid) { Write-Warning 'Enter an email address verified in Brevo.' }
        } until ($valid)
        $env:BREVO_SENDER_EMAIL = $sender
        do {
            $key = Read-HabikaValue '3/3 Fresh SMTP key (hidden)'
            $valid = $key.Length -ge 15 -and $key -notmatch '^xkeysib-|\s|@'
            if (!$valid) { Write-Warning 'Use the SMTP key generated on the SMTP tab.' }
        } until ($valid)
        $env:BREVO_SMTP_KEY = $key
        Remove-Variable key
    }
    $validation = & $cli config validate --workdir $PSScriptRoot --resolve-env --output-format json
    if ($LASTEXITCODE -ne 0) { throw 'Invalid SMTP configuration.' }
    $changes = @(Get-HabikaChanges)
    Write-Host "Habika changes (SMTP key hidden): $($changes -join ', ')"
    if ($Preview) { Write-Host 'Preview only. No settings changed.'; return }
    $result = & $cli config push --workdir $PSScriptRoot "--remote=$project" --yes --output-format json
    if ($LASTEXITCODE -ne 0) { throw 'Supabase did not confirm the SMTP update. Check the Auth SMTP dashboard.' }
    $remaining = @(Get-HabikaChanges)
    if ($remaining.Count) { throw "Settings still differ: $($remaining -join ', ')" }
    Write-Host 'Supabase settings verified. Test email delivery in Habika next.' -ForegroundColor Green
} finally {
    $env:BREVO_SMTP_LOGIN, $env:BREVO_SENDER_EMAIL, $env:BREVO_SMTP_KEY = $previous
    Remove-Variable result, validation -ErrorAction SilentlyContinue
}
