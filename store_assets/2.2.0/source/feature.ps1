# Run with PowerShell 7 on Windows. Render previews without changing published images.
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing
function Draw-Label($g,$str,$family,$size,$style,$color,$x,$y) {
 $font = [Drawing.Font]::new($family,[float]$size,[Drawing.FontStyle]$style,[Drawing.GraphicsUnit]::Pixel)
 $paint = [Drawing.SolidBrush]::new([Drawing.ColorTranslator]::FromHtml($color))
 $g.DrawString($str,$font,$paint,[Drawing.PointF]::new($x,$y),[Drawing.StringFormat]::GenericTypographic)
 $paint.Dispose(); $font.Dispose()
}
function New-PanelGraphics($bmp){
 $g=[Drawing.Graphics]::FromImage($bmp)
 $g.InterpolationMode='HighQualityBicubic'
 $g.PixelOffsetMode='HighQuality'
 $g.TextRenderingHint='AntiAliasGridFit'
 $g.SmoothingMode='AntiAlias'
 return $g
}

$base = Join-Path $PSScriptRoot '../../../dist/2.2.0/feature-preview'
$master=[Drawing.Image]::FromFile((Join-Path $PSScriptRoot 'sunrise.png'))
foreach ($locale in @('zh-CN','en-US')) {
 [void][IO.Directory]::CreateDirectory((Join-Path $base $locale))
 $photo=[Drawing.Bitmap]::new(1024,500,[Drawing.Imaging.PixelFormat]::Format24bppRgb)
 $g=New-PanelGraphics $photo
 $opt=[Drawing.Imaging.ImageAttributes]::new()
 $opt.SetWrapMode([Drawing.Drawing2D.WrapMode]::TileFlipXY)
 $g.DrawImage($master,[Drawing.Rectangle]::new(0,0,1024,500),0,0,$master.Width,$master.Height,[Drawing.GraphicsUnit]::Pixel,$opt)
 $opt.Dispose()
 Draw-Label $g 'TimeFlow' 'Segoe UI' 92 Bold '#182743' 96 103
 if($locale -eq 'zh-CN'){ Draw-Label $g '安排今天，专注当下' 'Microsoft YaHei UI' 33 Bold '#243551' 100 233 }
 else { Draw-Label $g 'Plan your day. Find your focus.' 'Segoe UI' 28 Bold '#243551' 100 230 }
 $photo.Save("$base/$locale/feature-1024x500.png",[Drawing.Imaging.ImageFormat]::Png)
 $g.Dispose(); $photo.Dispose()
}
$master.Dispose()
