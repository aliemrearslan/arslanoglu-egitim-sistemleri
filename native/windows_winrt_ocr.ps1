param(
    [Parameter(Mandatory=$true)][string]$ImagePath
)

$ErrorActionPreference = "Stop"

try {
    Add-Type -AssemblyName System.Runtime.WindowsRuntime
    $null = [Windows.Storage.StorageFile, Windows.Storage, ContentType=WindowsRuntime]
    $null = [Windows.Graphics.Imaging.BitmapDecoder, Windows.Graphics.Imaging, ContentType=WindowsRuntime]
    $null = [Windows.Graphics.Imaging.SoftwareBitmap, Windows.Graphics.Imaging, ContentType=WindowsRuntime]
    $null = [Windows.Media.Ocr.OcrEngine, Windows.Foundation, ContentType=WindowsRuntime]
    $null = [Windows.Globalization.Language, Windows.Globalization, ContentType=WindowsRuntime]

    $asTaskGeneric = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
        $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1'
    })[0]

    function Await-WinRT($WinRtTask, $ResultType) {
        $asTask = $asTaskGeneric.MakeGenericMethod($ResultType)
        $netTask = $asTask.Invoke($null, @($WinRtTask))
        $netTask.Wait(-1) | Out-Null
        return $netTask.Result
    }

    $fullPath = (Resolve-Path $ImagePath).Path
    $storageFile = Await-WinRT ([Windows.Storage.StorageFile]::GetFileFromPathAsync($fullPath)) ([Windows.Storage.StorageFile])
    $stream = Await-WinRT ($storageFile.OpenAsync([Windows.Storage.FileAccessMode]::Read)) ([Windows.Storage.Streams.IRandomAccessStream])
    $decoder = Await-WinRT ([Windows.Graphics.Imaging.BitmapDecoder]::CreateAsync($stream)) ([Windows.Graphics.Imaging.BitmapDecoder])
    $bitmap = Await-WinRT ($decoder.GetSoftwareBitmapAsync()) ([Windows.Graphics.Imaging.SoftwareBitmap])

    $trLang = New-Object Windows.Globalization.Language("tr-TR")
    $engine = [Windows.Media.Ocr.OcrEngine]::TryCreateFromLanguage($trLang)
    if ($null -eq $engine) {
        $engine = [Windows.Media.Ocr.OcrEngine]::TryCreateFromUserProfileLanguages()
    }
    if ($null -eq $engine) {
        throw "Windows OCR language pack not installed."
    }

    $ocrResult = Await-WinRT ($engine.RecognizeAsync($bitmap)) ([Windows.Media.Ocr.OcrResult])
    $lines = @()
    foreach ($line in $ocrResult.Lines) {
        $x0 = 999999.0; $y0 = 999999.0; $x1 = 0.0; $y1 = 0.0
        foreach ($word in $line.Words) {
            $r = $word.BoundingRect
            if ($r.X -lt $x0) { $x0 = $r.X }
            if ($r.Y -lt $y0) { $y0 = $r.Y }
            if (($r.X + $r.Width) -gt $x1) { $x1 = $r.X + $r.Width }
            if (($r.Y + $r.Height) -gt $y1) { $y1 = $r.Y + $r.Height }
        }
        $txt = $line.Text.Trim()
        if ($txt.Length -gt 0 -and $x1 -gt $x0) {
            $lines += @{
                text = $txt
                confidence = 0.95
                bbox = @([math]::Round($x0, 1), [math]::Round($y0, 1), [math]::Round($x1, 1), [math]::Round($y1, 1))
            }
        }
    }

    $out = @{
        ok = $true
        engine = "windows-winrt-ocr"
        width = [int]$bitmap.PixelWidth
        height = [int]$bitmap.PixelHeight
        lines = $lines
        error = $null
    }
    [Console]::OutputEncoding = [System.Text.Encoding]::UTF8
    Write-Output ($out | ConvertTo-Json -Depth 5 -Compress)
} catch {
    $errOut = @{
        ok = $false
        engine = "windows-winrt-ocr"
        width = 0
        height = 0
        lines = @()
        error = $_.Exception.Message
    }
    [Console]::OutputEncoding = [System.Text.Encoding]::UTF8
    Write-Output ($errOut | ConvertTo-Json -Depth 4 -Compress)
    exit 1
}
