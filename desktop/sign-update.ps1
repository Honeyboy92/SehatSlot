param([Parameter(Mandatory=$true)][string]$Exe)
$ErrorActionPreference='Stop'
$path=(Resolve-Path -LiteralPath $Exe).Path
$version=[Reflection.AssemblyName]::GetAssemblyName($path).Version.ToString(3)
if([IO.Path]::GetFileName($path) -ne "SehatSlot-Windows-$version.exe"){throw 'Unexpected release filename'}
$p=New-Object System.Security.Cryptography.CspParameters(24)
$p.KeyContainerName='SehatSlot.Desktop.Updates.v1'
$p.Flags=[Security.Cryptography.CspProviderFlags]::UseExistingKey
$rsa=[Security.Cryptography.RSACryptoServiceProvider]::new($p)
try {
    if($rsa.ToXmlString($false) -ne (Get-Content "$PSScriptRoot/update-public.xml" -Raw).Trim()){throw 'Wrong update key'}
    $bytes=[IO.File]::ReadAllBytes($path)
    $signature=$rsa.SignData($bytes,'SHA256')
    if(!$rsa.VerifyData($bytes,'SHA256',$signature)){throw 'Signature check failed'}
    [IO.File]::WriteAllBytes("$path.sig",$signature)
} finally {$rsa.Dispose()}
