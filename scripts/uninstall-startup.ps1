$startupShortcut = Join-Path ([Environment]::GetFolderPath('Startup')) 'Élevage.opti.lnk'
if (Test-Path $startupShortcut) {
    Remove-Item $startupShortcut -Force
    Write-Host "Raccourci de démarrage supprimé : $startupShortcut"
} else {
    Write-Host "Aucun raccourci de démarrage trouvé."
}
