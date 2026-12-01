# Windows OCR (Windows.Media.Ocr) over PNG or JPEG files, for scripts/media-text-check.mjs (docs/adr/0041: no word inside any medium).
# Prints one line per file: "<file name>\t<line count>\t<word count>\t<text, lines joined by ' | '>".
#   powershell -NoProfile -ExecutionPolicy Bypass -File scripts/ocr-windows.ps1 <language tag> <file> [<file> ...]
# The language pack must be installed (Settings > Language; en-US and tr on the studio's machine). Exit 2 when the engine is missing.
param([string]$Lang = 'en-US', [Parameter(ValueFromRemainingArguments = $true)][string[]]$Files)
Add-Type -AssemblyName System.Runtime.WindowsRuntime
[void][Windows.Storage.StorageFile, Windows.Storage, ContentType = WindowsRuntime]
[void][Windows.Graphics.Imaging.BitmapDecoder, Windows.Graphics.Imaging, ContentType = WindowsRuntime]
[void][Windows.Media.Ocr.OcrEngine, Windows.Media.Ocr, ContentType = WindowsRuntime]
[void][Windows.Globalization.Language, Windows.Globalization, ContentType = WindowsRuntime]
$asTaskGeneric = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1' })[0]
function Await($task, $type) {
  $asTask = $asTaskGeneric.MakeGenericMethod($type)
  $net = $asTask.Invoke($null, @($task))
  $net.Wait(-1) | Out-Null
  $net.Result
}
$engine = [Windows.Media.Ocr.OcrEngine]::TryCreateFromLanguage([Windows.Globalization.Language]::new($Lang))
if ($null -eq $engine) { Write-Error "no OCR engine for $Lang (install the language pack)"; exit 2 }
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
foreach ($path in $Files) {
  $full = (Resolve-Path $path).Path
  $file = Await ([Windows.Storage.StorageFile]::GetFileFromPathAsync($full)) ([Windows.Storage.StorageFile])
  $stream = Await ($file.OpenAsync([Windows.Storage.FileAccessMode]::Read)) ([Windows.Storage.Streams.IRandomAccessStream])
  $decoder = Await ([Windows.Graphics.Imaging.BitmapDecoder]::CreateAsync($stream)) ([Windows.Graphics.Imaging.BitmapDecoder])
  $bitmap = Await ($decoder.GetSoftwareBitmapAsync()) ([Windows.Graphics.Imaging.SoftwareBitmap])
  $result = Await ($engine.RecognizeAsync($bitmap)) ([Windows.Media.Ocr.OcrResult])
  $lines = @($result.Lines)
  $words = 0
  foreach ($l in $lines) { $words += @($l.Words).Count }
  $text = ($lines | ForEach-Object { $_.Text }) -join ' | '
  "{0}`t{1}`t{2}`t{3}" -f (Split-Path $full -Leaf), $lines.Count, $words, $text
  $stream.Dispose()
}
