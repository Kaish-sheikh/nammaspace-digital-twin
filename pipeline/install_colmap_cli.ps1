# Optional: Download standalone COLMAP 4.2.1 Windows CUDA GUI/CLI binary
# (Note: pycolmap is already installed in pipeline\.venv for in-process constrained SfM)
$ErrorActionPreference = "Stop"
$dest = "$env:LOCALAPPDATA\Programs\colmap"
New-Item -ItemType Directory -Force -Path $dest | Out-Null
$zip = "$dest\colmap-cuda.zip"
Write-Host "Downloading COLMAP 4.2.1 CUDA to $zip..."
curl.exe -L --fail -o $zip "https://github.com/colmap/colmap/releases/download/4.2.1/colmap-x64-windows-cuda.zip"
Expand-Archive -Path $zip -DestinationPath $dest -Force
Remove-Item $zip
Write-Host "Installed COLMAP to $dest"
