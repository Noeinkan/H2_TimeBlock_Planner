$bytes = [System.IO.File]::ReadAllBytes('C:\Users\andre\Downloads\H2_TimeBlock_Planner\deploy\rotate-prod-admin.sh')
$lines = [System.Text.Encoding]::ASCII.GetString($bytes) -split "`n"
foreach ($l in $lines) {
  if ($l.EndsWith("`r")) { Write-Host 'CRLF' $l }
  else { Write-Host 'LF  ' $l }
}