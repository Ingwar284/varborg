# Builds the VÅR BORG dynamic token ring sprite sheet from the etched ring
# picture (assets/token-ring/ring-source.png): a black-ink ring on white.
#
#   powershell -ExecutionPolicy Bypass -File tools/build-token-ring.ps1
#
# Out: assets/token-ring/etched-ring.png and etched-ring.json.
#
# Foundry's ring shader works in a square frame where 1 is the frame's
# edge. Its token pictures expect the circle inside the ring at 0.667
# (module/rules/token-art.mjs). The picture is scaled so the ring's inner
# line sits there. In the ring frame the paper between the ring's lines is
# opaque white, so the ring colour (bone by default) shows through it and
# the ink stays black; outside the ring only the ink shows. The background
# frame is a mid-grey disc that Foundry tints with the background colour.

$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
$source = Join-Path $root "assets/token-ring/ring-source.png"
$outPng = Join-Path $root "assets/token-ring/etched-ring.png"
$outJson = Join-Path $root "assets/token-ring/etched-ring.json"

Add-Type -ReferencedAssemblies System.Drawing -TypeDefinition @"
using System;
using System.Drawing;
using System.Drawing.Imaging;
using System.Runtime.InteropServices;

public static class VbRing {
  static byte[] Read(Bitmap b, out int stride) {
    var d = b.LockBits(new Rectangle(0, 0, b.Width, b.Height), ImageLockMode.ReadOnly, PixelFormat.Format32bppArgb);
    stride = d.Stride;
    var px = new byte[stride * b.Height];
    Marshal.Copy(d.Scan0, px, 0, px.Length);
    b.UnlockBits(d);
    return px;
  }

  // Darkness (0-1) of a pixel: ink is dark, paper or clear is light.
  static double Dark(byte[] px, int i) {
    double a = px[i + 3] / 255.0;
    double lum = (0.299 * px[i + 2] + 0.587 * px[i + 1] + 0.114 * px[i]) / 255.0;
    return a * (1 - lum);
  }

  // The inner and outer radius of the ring's ink, as seen along many rays from the centre.
  public static double[] Measure(string path) {
    using (var b = new Bitmap(path)) {
      int stride; var px = Read(b, out stride);
      double cx = b.Width / 2.0, cy = b.Height / 2.0;
      int rays = 360; double inner = 0, outer = 0;
      for (int k = 0; k < rays; k++) {
        double t = 2 * Math.PI * k / rays, first = -1, last = -1;
        for (double r = 0; r < Math.Min(cx, cy); r += 0.5) {
          int x = (int)(cx + r * Math.Cos(t)), y = (int)(cy + r * Math.Sin(t));
          if (Dark(px, y * stride + x * 4) > 0.5) { if (first < 0) first = r; last = r; }
        }
        inner += first; outer += last;
      }
      return new double[] { inner / rays, outer / rays, cx, cy };
    }
  }

  public static void Build(string src, string outPath, int frame, double innerTarget, double inner, double outer) {
    using (var b = new Bitmap(src)) {
      double scale = (innerTarget * frame / 2.0) / inner;
      var scaled = new Bitmap(frame, frame, PixelFormat.Format32bppArgb);
      using (var g = Graphics.FromImage(scaled)) {
        g.Clear(Color.White);
        g.InterpolationMode = System.Drawing.Drawing2D.InterpolationMode.HighQualityBicubic;
        g.PixelOffsetMode = System.Drawing.Drawing2D.PixelOffsetMode.HighQuality;
        double w = b.Width * scale, h = b.Height * scale;
        g.DrawImage(b, (float)(frame / 2.0 - w / 2), (float)(frame / 2.0 - h / 2), (float)w, (float)h);
      }
      int stride; var px = Read(scaled, out stride);
      double rIn = inner * scale, rOut = outer * scale, c = frame / 2.0;

      var sheet = new Bitmap(frame * 2, frame, PixelFormat.Format32bppArgb);
      var d = sheet.LockBits(new Rectangle(0, 0, sheet.Width, sheet.Height), ImageLockMode.WriteOnly, PixelFormat.Format32bppArgb);
      var o = new byte[d.Stride * sheet.Height];
      for (int y = 0; y < frame; y++) {
        for (int x = 0; x < frame; x++) {
          double r = Math.Sqrt((x + 0.5 - c) * (x + 0.5 - c) + (y + 0.5 - c) * (y + 0.5 - c));
          int i = y * stride + x * 4;
          double dark = Dark(px, i);
          // Background (left half): a mid-grey disc reaching under the ring's inner line.
          double bkg = Math.Max(0, Math.Min(1, (rIn + 3) - r));
          int j = y * d.Stride + x * 4;
          o[j] = o[j + 1] = o[j + 2] = 128; o[j + 3] = (byte)Math.Round(255 * bkg);
          // Ring (right half): opaque paper inside the band, ink everywhere.
          double band = Math.Max(0, Math.Min(1, Math.Min(r - (rIn - 0.5), (rOut + 0.5) - r) + 0.5));
          double alpha = Math.Max(dark, band);
          byte ink = (byte)Math.Round(255 * (1 - dark));
          int k = y * d.Stride + (x + frame) * 4;
          if (alpha > 0) { o[k] = o[k + 1] = o[k + 2] = band > 0 ? ink : (byte)0; }
          o[k + 3] = (byte)Math.Round(255 * alpha);
        }
      }
      Marshal.Copy(o, 0, d.Scan0, o.Length);
      sheet.UnlockBits(d);
      sheet.Save(outPath, ImageFormat.Png);
      scaled.Dispose(); sheet.Dispose();
    }
  }
}
"@

$frame = 1024
$innerTarget = 0.667
$m = [VbRing]::Measure($source)
$inner = $m[0]; $outer = $m[1]
$outerTarget = $innerTarget * $outer / $inner
"Ring in the picture: inner {0:N1} px, outer {1:N1} px; in Foundry's frame 0.667 to {2:N4}" -f $inner, $outer, $outerTarget
[VbRing]::Build($source, $outPng, $frame, $innerTarget, $inner, $outer)

# Every ring size uses the same frames; the GPU scales them.
$frames = [ordered]@{}
foreach ($size in @(@("gargantuan", 3), @("large-huge", 2), @("med", 1), @("tiny", 0.5))) {
  $name = "token-ring-$($size[0])"
  $frames["$name-bkg"] = [ordered]@{ frame = @{ x = 0; y = 0; w = $frame; h = $frame }; rotated = $false; trimmed = $false;
    spriteSourceSize = @{ x = 0; y = 0; w = $frame; h = $frame }; sourceSize = @{ w = $frame; h = $frame }; anchor = @{ x = 0.5; y = 0.5 } }
  $frames[$name] = [ordered]@{ frame = @{ x = $frame; y = 0; w = $frame; h = $frame }; rotated = $false; trimmed = $false;
    spriteSourceSize = @{ x = 0; y = 0; w = $frame; h = $frame }; sourceSize = @{ w = $frame; h = $frame }; anchor = @{ x = 0.5; y = 0.5 };
    gridTarget = $size[1]; ringThickness = [math]::Round($outerTarget - $innerTarget, 4);
    ringColor = "#ece4d2"; backgroundColor = "#ece4d2" }
}
$sheet = [ordered]@{
  config = @{ defaultColorBand = @{ startRadius = $innerTarget; endRadius = [math]::Round($outerTarget, 4) } }
  frames = $frames
  meta = @{ app = "tools/build-token-ring.ps1"; version = "1.0"; image = "etched-ring.png"; format = "RGBA8888"; size = @{ w = $frame * 2; h = $frame }; scale = "1" }
}
[IO.File]::WriteAllText($outJson, ($sheet | ConvertTo-Json -Depth 6), (New-Object Text.UTF8Encoding $false))
"Written $outPng and $outJson"
