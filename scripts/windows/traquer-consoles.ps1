<#
.SYNOPSIS
  Trouve d'où viennent les fenêtres de console (CMD) qui clignotent.

.DESCRIPTION
  Pendant la durée choisie, le script note chaque fenêtre de console qui
  s'affiche, même quelques millisecondes : l'heure, le programme qui la porte
  et toute la lignée de ses parents, avec leurs lignes de commande. Il note
  aussi chaque programme lancé par Locaryn ou un morph.

  Usage : lancez le script, puis démarrez Locaryn (ou laissez les morphs
  démarrer) pendant qu'il tourne. Le rapport est écrit dans %TEMP% et
  affiché à la fin.

    powershell -ExecutionPolicy Bypass -File traquer-consoles.ps1
    powershell -ExecutionPolicy Bypass -File traquer-consoles.ps1 -Secondes 300

  Lancé en administrateur, il voit aussi les processus qui ne vivent que
  quelques millisecondes (trace des démarrages du noyau). Sans les droits
  d'administrateur, il ne voit que les processus qui vivent assez longtemps pour
  être relevés.

  Le script ne modifie rien : il observe et écrit un fichier texte.
#>
param(
    [int]$Secondes = 120
)

$ErrorActionPreference = 'Stop'

Add-Type -TypeDefinition @'
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;

public static class TraqueConsoles
{
    delegate void WinEventProc(IntPtr hook, uint evt, IntPtr hwnd, int idObject, int idChild, uint thread, uint time);

    [DllImport("user32.dll")]
    static extern IntPtr SetWinEventHook(uint min, uint max, IntPtr module, WinEventProc proc, uint pid, uint thread, uint flags);
    [DllImport("user32.dll")]
    static extern bool UnhookWinEvent(IntPtr hook);
    [DllImport("user32.dll")]
    static extern int GetMessage(out MSG msg, IntPtr hwnd, uint min, uint max);
    [DllImport("user32.dll")]
    static extern bool PostThreadMessage(uint thread, uint msg, IntPtr w, IntPtr l);
    [DllImport("kernel32.dll")]
    static extern uint GetCurrentThreadId();
    [DllImport("user32.dll", CharSet = CharSet.Unicode)]
    static extern int GetClassName(IntPtr hwnd, StringBuilder name, int max);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)]
    static extern int GetWindowText(IntPtr hwnd, StringBuilder text, int max);
    [DllImport("user32.dll")]
    static extern uint GetWindowThreadProcessId(IntPtr hwnd, out uint pid);

    [StructLayout(LayoutKind.Sequential)]
    struct MSG { public IntPtr hwnd; public uint message; public IntPtr w; public IntPtr l; public uint time; public int x; public int y; }

    const uint EVENT_OBJECT_CREATE = 0x8000;
    const uint EVENT_OBJECT_SHOW = 0x8002;
    const uint WINEVENT_OUTOFCONTEXT = 0x0000;
    const uint WINEVENT_SKIPOWNPROCESS = 0x0002;
    const uint WM_QUIT = 0x0012;

    static readonly string[] Classes = { "ConsoleWindowClass", "CASCADIA_HOSTING_WINDOW_CLASS", "PseudoConsoleWindow" };
    static readonly object Verrou = new object();
    static readonly List<string> Vues = new List<string>();
    static readonly HashSet<long> Deja = new HashSet<long>();
    static WinEventProc Rappel;
    static Thread Fil;
    static uint IdFil;

    public static void Demarrer()
    {
        Rappel = Noter;
        var pret = new ManualResetEvent(false);
        Fil = new Thread(delegate ()
        {
            IdFil = GetCurrentThreadId();
            IntPtr crochet = SetWinEventHook(EVENT_OBJECT_CREATE, EVENT_OBJECT_SHOW, IntPtr.Zero, Rappel, 0, 0,
                WINEVENT_OUTOFCONTEXT | WINEVENT_SKIPOWNPROCESS);
            pret.Set();
            MSG msg;
            while (GetMessage(out msg, IntPtr.Zero, 0, 0) > 0) { }
            UnhookWinEvent(crochet);
        });
        Fil.IsBackground = true;
        Fil.Start();
        pret.WaitOne();
    }

    public static void Arreter()
    {
        PostThreadMessage(IdFil, WM_QUIT, IntPtr.Zero, IntPtr.Zero);
        Fil.Join(2000);
    }

    // Une ligne par fenêtre : heure|hwnd|pid|classe|titre
    public static string[] Releves()
    {
        lock (Verrou) { return Vues.ToArray(); }
    }

    static void Noter(IntPtr hook, uint evt, IntPtr hwnd, int idObject, int idChild, uint thread, uint time)
    {
        if (idObject != 0 || hwnd == IntPtr.Zero) return;
        var classe = new StringBuilder(256);
        GetClassName(hwnd, classe, classe.Capacity);
        string c = classe.ToString();
        if (Array.IndexOf(Classes, c) < 0) return;
        uint pid;
        GetWindowThreadProcessId(hwnd, out pid);
        var titre = new StringBuilder(512);
        GetWindowText(hwnd, titre, titre.Capacity);
        lock (Verrou)
        {
            if (!Deja.Add(hwnd.ToInt64())) return;
            Vues.Add(DateTime.Now.ToString("HH:mm:ss.fff") + "|" + hwnd.ToInt64() + "|" + pid + "|" + c + "|" + titre.ToString());
        }
    }
}
'@

# ── Ce qu'on sait de chaque processus vu : nom, parent, ligne de commande ──
$connus = @{}
function Noter-Processus($id, $nom, $parent, $ligne) {
    if (-not $id) { return }
    $id = [int]$id
    if ($connus.ContainsKey($id)) {
        $p = $connus[$id]
        if (-not $p.Ligne -and $ligne) { $p.Ligne = $ligne }
        return
    }
    $connus[$id] = [pscustomobject]@{ Id = $id; Nom = $nom; Parent = [int]$parent; Ligne = $ligne }
}
function Relever-Processus {
    foreach ($p in Get-CimInstance Win32_Process -Property ProcessId, Name, ParentProcessId, CommandLine) {
        Noter-Processus $p.ProcessId $p.Name $p.ParentProcessId $p.CommandLine
    }
}
function Lignee($id) {
    $lignes = @()
    $vus = @{}
    while ($id -and $connus.ContainsKey([int]$id) -and -not $vus.ContainsKey([int]$id) -and $lignes.Count -lt 12) {
        $vus[[int]$id] = $true
        $p = $connus[[int]$id]
        $ligne = if ($p.Ligne) { $p.Ligne } else { '(ligne de commande inconnue)' }
        $lignes += ('{0} ({1}) : {2}' -f $p.Nom, $p.Id, $ligne)
        $id = $p.Parent
    }
    if ($id -and -not $connus.ContainsKey([int]$id)) { $lignes += "parent $id : déjà terminé, inconnu" }
    return $lignes
}

# ── Démarrages de processus : trace du noyau en administrateur, sinon relevé WMI ──
$admin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole(
    [Security.Principal.WindowsBuiltInRole]::Administrator)
$source = 'LocarynTraqueConsoles'
if ($admin) {
    Register-CimIndicationEvent -ClassName Win32_ProcessStartTrace -SourceIdentifier $source | Out-Null
} else {
    Register-CimIndicationEvent -SourceIdentifier $source -Query `
        "SELECT * FROM __InstanceCreationEvent WITHIN 0.5 WHERE TargetInstance ISA 'Win32_Process'" | Out-Null
}

Relever-Processus
[TraqueConsoles]::Demarrer()
$fin = (Get-Date).AddSeconds($Secondes)
$mode = if ($admin) { 'administrateur : tous les démarrages sont vus' } else { 'sans administrateur : les processus très brefs peuvent échapper au relevé' }
Write-Host "Écoute pendant $Secondes s ($mode)."
Write-Host 'Démarrez Locaryn maintenant. Ctrl+C pour arrêter plus tôt.'

$demarrages = New-Object System.Collections.Generic.List[object]
try {
    while ((Get-Date) -lt $fin) {
        foreach ($e in @(Get-Event -SourceIdentifier $source -ErrorAction SilentlyContinue)) {
            $n = $e.SourceEventArgs.NewEvent
            if ($admin) {
                Noter-Processus $n.ProcessID $n.ProcessName $n.ParentProcessID $null
                $demarrages.Add([pscustomobject]@{ Heure = $e.TimeGenerated; Id = [int]$n.ProcessID })
            } else {
                $t = $n.TargetInstance
                Noter-Processus $t.ProcessId $t.Name $t.ParentProcessId $t.CommandLine
                $demarrages.Add([pscustomobject]@{ Heure = $e.TimeGenerated; Id = [int]$t.ProcessId })
            }
            Remove-Event -EventIdentifier $e.EventIdentifier
        }
        # Les lignes de commande des processus encore vivants.
        Relever-Processus
        Start-Sleep -Milliseconds 300
    }
} finally {
    [TraqueConsoles]::Arreter()
    Unregister-Event -SourceIdentifier $source -ErrorAction SilentlyContinue
}

# ── Rapport ──
$rapport = New-Object System.Collections.Generic.List[string]
$rapport.Add("Traque des consoles : $(Get-Date -Format 'yyyy-MM-dd HH:mm:ss'), $Secondes s, $mode")
$rapport.Add('')
$fenetres = [TraqueConsoles]::Releves()
$rapport.Add("== Fenêtres de console apparues : $($fenetres.Count)")
foreach ($f in $fenetres) {
    $champs = $f.Split('|')
    $rapport.Add('')
    $rapport.Add("[$($champs[0])] $($champs[3]) « $($champs[4]) » (processus $($champs[2]))")
    # Une console appartient à conhost/OpenConsole/Terminal : le programme qui
    # l'a réclamée est son parent, ou l'enfant qui vit dedans.
    foreach ($l in (Lignee $champs[2])) { $rapport.Add("    $l") }
    foreach ($p in $connus.Values | Where-Object { $_.Parent -eq [int]$champs[2] }) {
        $rapport.Add("    enfant : $($p.Nom) ($($p.Id)) : $($p.Ligne)")
    }
}

function Vient-De-Locaryn($id) {
    foreach ($l in (Lignee $id)) {
        if ($l -match '(?i)locaryn|\\\.locaryn\\|morph') { return $true }
    }
    return $false
}
$rapport.Add('')
$rapport.Add('== Programmes lancés par Locaryn ou un morph')
foreach ($d in $demarrages) {
    if (Vient-De-Locaryn $d.Id) {
        $p = $connus[$d.Id]
        $rapport.Add(('[{0:HH:mm:ss.fff}] {1} ({2}) : {3}' -f $d.Heure, $p.Nom, $p.Id, $p.Ligne))
        $parent = $connus[[int]$p.Parent]
        if ($parent) { $rapport.Add("    lancé par $($parent.Nom) ($($parent.Id))") }
    }
}

$fichier = Join-Path $env:TEMP ("locaryn-consoles-{0:yyyyMMdd-HHmmss}.txt" -f (Get-Date))
$rapport | Set-Content -Path $fichier -Encoding UTF8
$rapport | ForEach-Object { Write-Host $_ }
Write-Host ''
Write-Host "Rapport écrit dans $fichier"
