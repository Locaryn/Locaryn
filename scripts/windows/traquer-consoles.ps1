<#
.SYNOPSIS
  Trouve d'où viennent les fenêtres de console (CMD) qui clignotent.

.DESCRIPTION
  Pendant la durée choisie, le script note chaque fenêtre de console qui
  s'affiche vraiment (console classique ou Terminal Windows), le programme qui
  l'a réclamée et toute la lignée de ses parents. Il liste aussi les programmes
  lancés sous Locaryn ou un morph, avec leur parent.

    powershell -ExecutionPolicy Bypass -File traquer-consoles.ps1
    powershell -ExecutionPolicy Bypass -File traquer-consoles.ps1 -Secondes 300

  Lancez-le, puis servez-vous de Locaryn. Le rapport est affiché à la fin et
  écrit dans %TEMP% (ou dans -Sortie). Il ne contient que les noms des
  programmes et des scripts : les autres arguments sont remplacés par leur
  nombre, car ils portent parfois des clés ou des adresses. Avec -Complet, les
  lignes de commande sont entières : ne pas partager ce rapport-là.

  Les processus sont relevés toutes les 10 ms environ, sans droits
  d'administrateur : un programme qui vit moins longtemps que cela peut
  échapper au relevé, sa fenêtre non.

  Le script ne modifie rien : il observe et écrit un fichier texte.
#>
param(
    [int]$Secondes = 120,
    [string]$Sortie = '',
    # Fichier dont l'apparition arrête l'écoute avant la fin (essais automatiques).
    [string]$Arret = '',
    [switch]$Complet
)

$ErrorActionPreference = 'Stop'

Add-Type -TypeDefinition @'
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;

public class Processus
{
    public int Id;
    public int Parent;
    public string Nom;
    public string Ligne;
    public DateTime Vu;
    // Déjà là quand l'écoute a commencé.
    public bool Ancien;
}

public class Fenetre
{
    public DateTime Creee;
    public DateTime Montree;
    public DateTime Cachee;
    public long Poignee;
    public int Id;
    public string Classe;
    public string Titre;
}

public static class TraqueConsoles
{
    delegate void WinEventProc(IntPtr hook, uint evt, IntPtr hwnd, int idObject, int idChild, uint thread, uint time);

    [DllImport("user32.dll")] static extern IntPtr SetWinEventHook(uint min, uint max, IntPtr module, WinEventProc proc, uint pid, uint thread, uint flags);
    [DllImport("user32.dll")] static extern bool UnhookWinEvent(IntPtr hook);
    [DllImport("user32.dll")] static extern int GetMessage(out MSG msg, IntPtr hwnd, uint min, uint max);
    [DllImport("user32.dll")] static extern bool PostThreadMessage(uint thread, uint msg, IntPtr w, IntPtr l);
    [DllImport("kernel32.dll")] static extern uint GetCurrentThreadId();
    [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr hwnd);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetClassName(IntPtr hwnd, StringBuilder name, int max);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowText(IntPtr hwnd, StringBuilder text, int max);
    [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr hwnd, out uint pid);
    [DllImport("kernel32.dll", SetLastError = true)] static extern IntPtr CreateToolhelp32Snapshot(uint flags, uint pid);
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] static extern bool Process32FirstW(IntPtr snap, ref ENTREE e);
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] static extern bool Process32NextW(IntPtr snap, ref ENTREE e);
    [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr h);
    [DllImport("kernel32.dll")] static extern IntPtr OpenProcess(uint acces, bool herite, uint pid);
    [DllImport("ntdll.dll")] static extern int NtQueryInformationProcess(IntPtr h, int classe, IntPtr tampon, int taille, out int rendu);

    [StructLayout(LayoutKind.Sequential)]
    struct MSG { public IntPtr hwnd; public uint message; public IntPtr w; public IntPtr l; public uint time; public int x; public int y; }

    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
    struct ENTREE
    {
        public uint taille; public uint usage; public uint pid; public IntPtr tas; public uint module;
        public uint fils; public uint parent; public int priorite; public uint drapeaux;
        [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 260)] public string nom;
    }

    const uint OBJET_CREE = 0x8000, OBJET_MONTRE = 0x8002, OBJET_CACHE = 0x8003, OBJET_DETRUIT = 0x8001;
    const uint LIGNE_LISIBLE = 0x1000; // PROCESS_QUERY_LIMITED_INFORMATION
    const int LIGNE_DE_COMMANDE = 60;  // ProcessCommandLineInformation
    static readonly string[] Classes = { "ConsoleWindowClass", "CASCADIA_HOSTING_WINDOW_CLASS", "PseudoConsoleWindow" };

    static readonly object Verrou = new object();
    static readonly Dictionary<long, Fenetre> Ouvertes = new Dictionary<long, Fenetre>();
    static readonly List<Fenetre> Toutes = new List<Fenetre>();
    static readonly Dictionary<int, Processus> Vivants = new Dictionary<int, Processus>();
    static readonly List<Processus> Vus = new List<Processus>();
    static WinEventProc Rappel;
    static Thread FilFenetres, FilProcessus;
    static uint IdFil;
    static volatile bool Fini;

    public static void Demarrer()
    {
        Relever(true);
        Rappel = Noter;
        var pret = new ManualResetEvent(false);
        FilFenetres = new Thread(delegate ()
        {
            IdFil = GetCurrentThreadId();
            IntPtr crochet = SetWinEventHook(OBJET_CREE, OBJET_CACHE, IntPtr.Zero, Rappel, 0, 0, 0);
            pret.Set();
            MSG msg;
            while (GetMessage(out msg, IntPtr.Zero, 0, 0) > 0) { }
            UnhookWinEvent(crochet);
        });
        FilFenetres.IsBackground = true;
        FilFenetres.Start();
        pret.WaitOne();
        FilProcessus = new Thread(delegate () { while (!Fini) { Relever(false); Thread.Sleep(5); } });
        FilProcessus.IsBackground = true;
        FilProcessus.Priority = ThreadPriority.AboveNormal;
        FilProcessus.Start();
    }

    public static void Arreter()
    {
        Fini = true;
        FilProcessus.Join(2000);
        PostThreadMessage(IdFil, 0x0012, IntPtr.Zero, IntPtr.Zero);
        FilFenetres.Join(2000);
    }

    public static Fenetre[] Fenetres() { lock (Verrou) { return Toutes.ToArray(); } }
    public static Processus[] Connus() { lock (Verrou) { return Vus.ToArray(); } }

    static void Relever(bool ancien)
    {
        IntPtr photo = CreateToolhelp32Snapshot(2, 0);
        if (photo == new IntPtr(-1)) return;
        var presents = new HashSet<int>();
        try
        {
            var e = new ENTREE();
            e.taille = (uint)Marshal.SizeOf(typeof(ENTREE));
            for (bool ok = Process32FirstW(photo, ref e); ok; ok = Process32NextW(photo, ref e))
            {
                int id = (int)e.pid;
                presents.Add(id);
                Processus p;
                // Un numéro déjà vu sous un autre parent ou un autre nom a été
                // repris par un nouveau processus.
                if (Vivants.TryGetValue(id, out p) && p.Parent == (int)e.parent && p.Nom == e.nom) continue;
                p = new Processus { Id = id, Parent = (int)e.parent, Nom = e.nom, Vu = DateTime.Now, Ancien = ancien, Ligne = LigneDe(e.pid) };
                Vivants[id] = p;
                lock (Verrou) { Vus.Add(p); }
            }
        }
        finally { CloseHandle(photo); }
        var partis = new List<int>();
        foreach (int id in Vivants.Keys) if (!presents.Contains(id)) partis.Add(id);
        foreach (int id in partis) Vivants.Remove(id);
    }

    static string LigneDe(uint pid)
    {
        IntPtr h = OpenProcess(LIGNE_LISIBLE, false, pid);
        if (h == IntPtr.Zero) return null;
        IntPtr tampon = Marshal.AllocHGlobal(65600);
        try
        {
            int rendu;
            if (NtQueryInformationProcess(h, LIGNE_DE_COMMANDE, tampon, 65600, out rendu) != 0) return null;
            int octets = Marshal.ReadInt16(tampon) & 0xFFFF;
            IntPtr texte = Marshal.ReadIntPtr(tampon, IntPtr.Size);
            return texte == IntPtr.Zero ? null : Marshal.PtrToStringUni(texte, octets / 2);
        }
        finally { Marshal.FreeHGlobal(tampon); CloseHandle(h); }
    }

    static void Noter(IntPtr hook, uint evt, IntPtr hwnd, int idObject, int idChild, uint thread, uint time)
    {
        if (idObject != 0 || idChild != 0 || hwnd == IntPtr.Zero) return;
        long cle = hwnd.ToInt64();
        Fenetre f;
        if (evt == OBJET_CACHE || evt == OBJET_DETRUIT)
        {
            lock (Verrou)
            {
                if (!Ouvertes.TryGetValue(cle, out f)) return;
                if (f.Cachee == DateTime.MinValue) f.Cachee = DateTime.Now;
                if (evt == OBJET_DETRUIT) Ouvertes.Remove(cle);
            }
            return;
        }
        var classe = new StringBuilder(256);
        GetClassName(hwnd, classe, classe.Capacity);
        // Fenêtre déjà détruite quand l'événement arrive : on garde la trace de
        // celles qu'on avait vues naître.
        bool connue;
        lock (Verrou) { connue = Ouvertes.TryGetValue(cle, out f); }
        if (!connue)
        {
            string c = classe.ToString();
            if (Array.IndexOf(Classes, c) < 0) return;
            f = new Fenetre { Poignee = cle, Classe = c, Creee = DateTime.Now };
            lock (Verrou) { Ouvertes[cle] = f; Toutes.Add(f); }
        }
        uint pid;
        GetWindowThreadProcessId(hwnd, out pid);
        var titre = new StringBuilder(512);
        GetWindowText(hwnd, titre, titre.Capacity);
        lock (Verrou)
        {
            // L'appartenance de la fenêtre passe de conhost au programme qui
            // vit dedans : la dernière lue est la bonne.
            if (pid != 0) f.Id = (int)pid;
            if (titre.Length > 0) f.Titre = titre.ToString();
            if (evt == OBJET_MONTRE || IsWindowVisible(hwnd))
            {
                if (f.Montree == DateTime.MinValue) f.Montree = DateTime.Now;
            }
        }
    }
}
'@

# Le programme et ses scripts en clair, le reste compté : une ligne de commande
# porte parfois une clé, un jeton ou une adresse.
function Resume-Ligne($p) {
    if (-not $p.Ligne) { return '(ligne de commande inconnue)' }
    if ($Complet) {
        $entiere = $p.Ligne -replace '\s+', ' '
        return $entiere.Substring(0, [Math]::Min(400, $entiere.Length))
    }
    return Isoler-Programme $p.Ligne
}

function Isoler-Programme($ligne) {
    $morceaux = @([regex]::Matches($ligne, '"[^"]*"|\S+') | ForEach-Object { $_.Value })
    $gardes = @()
    $caches = 0
    for ($i = 0; $i -lt $morceaux.Count; $i++) {
        $m = $morceaux[$i]
        $nu = $m.Trim('"')
        if ($i -eq 0 -or $nu -match '^[^=:]{0,2}:?[^=:]*\.(exe|cmd|bat|js|mjs|cjs|py|ps1)$' -or $nu -match '^[-/][A-Za-z]{1,2}$') {
            $gardes += $m
        } else {
            $caches++
        }
    }
    $texte = $gardes -join ' '
    if ($caches) { $texte += " [+$caches arg.]" }
    return $texte
}

function Trouver-Processus($id, $avant) {
    # Un numéro sert plusieurs fois : le dernier apparu avant l'instant donné.
    $c = @($script:parId[[int]$id] | Where-Object { $_ -and $_.Vu -le $avant.AddMilliseconds(400) })
    if ($c.Count) { return $c[-1] }
    return $null
}

function Lister-Lignee($id, $avant) {
    $suite = @()
    while ($id -and $suite.Count -lt 14) {
        $p = Trouver-Processus $id $avant
        if (-not $p) { break }
        $suite += $p
        # Un parent né après son enfant : le numéro a été repris depuis.
        $avant = $p.Vu
        $id = $p.Parent
        if ($suite | Where-Object { $_.Id -eq $id }) { break }
    }
    return $suite
}

function Tester-Locaryn($lignee) {
    foreach ($p in $lignee) {
        # Le programme et son script, pas ses autres arguments : une commande
        # qui ne fait que citer Locaryn n'en vient pas.
        $programme = if ($p.Ligne) { Isoler-Programme $p.Ligne } else { '' }
        if ("$($p.Nom) $programme" -match 'locaryn|\\\.lochor\\|morph-') { return $true }
    }
    return $false
}

[TraqueConsoles]::Demarrer()
$debut = Get-Date
$fin = $debut.AddSeconds($Secondes)
Write-Host "Écoute pendant $Secondes s. Servez-vous de Locaryn maintenant."
try {
    while ((Get-Date) -lt $fin) {
        if ($Arret -and (Test-Path -LiteralPath $Arret)) { break }
        Start-Sleep -Milliseconds 200
    }
} finally {
    [TraqueConsoles]::Arreter()
}

$connus = [TraqueConsoles]::Connus()
$parId = @{}
foreach ($p in $connus) {
    if (-not $parId.ContainsKey($p.Id)) { $parId[$p.Id] = @() }
    $parId[$p.Id] += $p
}
$vide = [DateTime]::MinValue
$toutes = [TraqueConsoles]::Fenetres()
$visibles = @($toutes | Where-Object { $_.Montree -ne $vide -and $_.Classe -ne 'PseudoConsoleWindow' })

$rapport = New-Object System.Collections.Generic.List[string]
$rapport.Add("Traque des consoles : $($debut.ToString('yyyy-MM-dd HH:mm:ss')), $([int]((Get-Date) - $debut).TotalSeconds) s")
$rapport.Add('')
$rapport.Add("== Fenêtres de console affichées : $($visibles.Count)")
$deLocaryn = 0
foreach ($f in $visibles) {
    $duree = if ($f.Cachee -ne $vide) { "{0:n0} ms" -f ($f.Cachee - $f.Montree).TotalMilliseconds } else { 'encore ouverte' }
    $demandeur = $f.Id
    if ($f.Classe -eq 'CASCADIA_HOSTING_WINDOW_CLASS') {
        # Le Terminal Windows est lancé par le système, pas par le programme :
        # celui-ci se lit sur la pseudo-console ouverte juste avant.
        $pseudo = @($toutes | Where-Object { $_.Classe -eq 'PseudoConsoleWindow' -and [Math]::Abs(($_.Creee - $f.Creee).TotalSeconds) -lt 4 } |
            Sort-Object { [Math]::Abs(($_.Creee - $f.Creee).TotalSeconds) })
        if ($pseudo.Count) { $demandeur = $pseudo[0].Id }
    }
    $lignee = @(Lister-Lignee $demandeur $f.Montree)
    $origine = 'autre logiciel'
    if (Tester-Locaryn $lignee) { $origine = 'LOCARYN'; $deLocaryn++ }
    $rapport.Add('')
    $rapport.Add("[$($f.Montree.ToString('HH:mm:ss.fff'))] $origine, affichée $duree, $($f.Classe) (processus $demandeur)")
    foreach ($p in $lignee) { $rapport.Add("    $($p.Nom) ($($p.Id)) : $(Resume-Ligne $p)") }
}

$rapport.Add('')
$rapport.Add('== Programmes lancés sous Locaryn ou un morph')
foreach ($p in $connus | Where-Object { -not $_.Ancien }) {
    $lignee = @(Lister-Lignee $p.Id $p.Vu)
    if (-not (Tester-Locaryn $lignee)) { continue }
    $parent = if ($lignee.Count -gt 1) { "$($lignee[1].Nom) ($($lignee[1].Id))" } else { "$($p.Parent), déjà terminé" }
    $rapport.Add("[$($p.Vu.ToString('HH:mm:ss.fff'))] $($p.Nom) ($($p.Id)) sous $parent : $(Resume-Ligne $p)")
}

if (-not $Sortie) { $Sortie = Join-Path $env:TEMP "consoles-$($debut.ToString('yyyyMMdd-HHmmss')).txt" }
$rapport | Out-File -LiteralPath $Sortie -Encoding utf8
$rapport | ForEach-Object { Write-Host $_ }
Write-Host ''
Write-Host "Rapport : $Sortie"
# Pour un essai automatique : le nombre de fenêtres venues de Locaryn.
exit ([Math]::Min($deLocaryn, 250))
