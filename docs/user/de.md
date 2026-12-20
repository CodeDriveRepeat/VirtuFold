# VirtuFold-Benutzerhandbuch

[English](en.md) · [Français](fr.md) · [Español](es.md) · [Italiano](it.md) · [Deutsch](de.md)

**Umbenennung in VirtuFold, 2026-12-20:** Dieses Handbuch beschreibt den Quellcode-Kandidaten 0.3.2-beta.1. Es wurde keine VirtuFold-Version veröffentlicht. Der private Entwurf Veyra 0.3.1-beta.1 und seine geprüften Artefakte behalten ihre ursprünglichen Namen und Bytes. Die Qualifizierung bleibt **NO-GO für die Veröffentlichung**. Pfade und Kennungen verwenden jetzt VirtuFold/virtufold; alte Veyra-Daten werden nicht migriert. Frühere Bildschirmabbildungen behalten den alten Namen. Siehe [Dokumentationsstatus](../README.md).

Geprüft am 2026-12-20. VirtuFold verwaltet **echte** virtuelle Maschinen, Netzwerke und Datenträger. Linux verwendet systemweites libvirt mit QEMU/KVM; Windows-/macOS-Kandidaten enthalten direktes QEMU. Bestätigte Aktionen können echte Gastdaten verändern oder löschen.

Die Abbildungen zeigen die echte Oberfläche mit fiktiven Dokumentationsdaten, keine persönlichen Rechner und keinen Qualifizierungsnachweis. Bedienelemente bleiben englisch beschriftet; dieses Handbuch lokalisiert nicht die Oberfläche.

## Installation und Start

Kandidaten nur in einer freigegebenen Prüfumgebung verwenden. Sicherheitswarnungen des Betriebssystems nicht umgehen. Native Prüfung, Signierung und Notarisierung stehen aus. Downloads mit `SHA256SUMS` derselben Version vergleichen; eine Prüfsumme bestätigt keine Signiereridentität.

Der Linux-Build erzeugt `virtufold_0.3.2~beta1_amd64.deb` (Debian-Version `0.3.2~beta1`). Dies ist ein Kandidatenname, kein verfügbarer Download.

```sh
sudo apt install ./virtufold_0.3.2~beta1_amd64.deb
```

Danach **VirtuFold** im Anwendungsmenü starten. Der Befehl bedeutet nicht, dass das Paket bereits veröffentlicht oder für Ihr System qualifiziert ist.

### Windows

`VirtuFold-0.3.2-beta.1-Windows-x64.exe` installiert benutzerspezifisch unter `%LOCALAPPDATA%\Programs\VirtuFold`, ohne systemweite Administratorinstallation. **VirtuFold** über Start öffnen. Node und QEMU sind enthalten; libvirt nicht installieren. **Open VirtuFold when I sign in** ist standardmäßig abgewählt. Nur auf Wunsch aktivieren; später über die Windows-Autostartverwaltung deaktivieren.

### macOS

Für Intel `VirtuFold-0.3.2-beta.1-macOS-x86_64.pkg`, für Apple Silicon `VirtuFold-0.3.2-beta.1-macOS-arm64.pkg` wählen. Das Paket installiert **VirtuFold.app** mit Node und QEMU unter `/Applications`; über Programme starten. Einen gewünschten Login-Start über die Anmeldeobjekte des Betriebssystems hinzufügen und dort wieder entfernen. Signatur, Notarisierung und native Installation bleiben ungeprüft.

### Windows-/macOS-Ablauf und Grenzen

**Virtual Machines → Install from ISO** öffnen. Namen, absoluten ISO-Pfad, CPU, Arbeitsspeicher und Systemdatenträgergröße eingeben. **Offline** oder **Internet (NAT)** unter **Virtual network** und einen verfügbaren **Accelerator** ausdrücklich auswählen. Die Anwendung prüft, ob sich WHPX auf Windows x64 beziehungsweise HVF auf kompatiblen Intel-Macs initialisieren lässt; **TCG** ist Softwareemulation und besonders bei x86-Gästen auf ARM-Macs langsam. Es gibt keinen automatischen Ersatz: ein nicht verfügbarer Beschleuniger verhindert Erstellung oder Start.

Die erstellte VM starten. Ein natives QEMU-Fenster öffnet sich automatisch; es gibt dort keinen separaten **Open console**-Schritt. Gast installieren, herunterfahren, ISO auswerfen und vom Datenträger starten. Angeboten wird nur das Linux-BIOS-Gastprofil; Windows 11, UEFI/Secure Boot und TPM sind nicht qualifiziert.

Dateien liegen unter `~/VMs/VirtuFold`, auf Windows unter `%USERPROFILE%\VMs\VirtuFold`. Das Entfernen einer ausgeschalteten VM löscht Profil, Systemdatenträger und private ISO-Kopie; die ursprüngliche ISO bleibt erhalten. **Offline** stellt keinen Netzwerkadapter bereit. **Internet (NAT)** ermöglicht ausgehende Verbindungen über QEMUs Benutzernetzwerk, aber kein gemeinsames Netz zwischen VMs und keine Auswahl einer Host-Netzwerkkarte. Eigene Netze, separate Datenträger und temporäre Arbeitsbereiche benötigen Linux.

**Reset VM** führt nach Bestätigung einen sofortigen Reset aus; ungesicherte Daten können verloren gehen. **Shut down** fordert ein geordnetes Herunterfahren an und benötigt Gastunterstützung. Ein separater Supervisor hält direkte QEMU-Gäste beim Neustart des Managers am Leben; der Manager verbindet sich neu und liest den Zustand. Eigentumsstatus **Unknown** blockiert widersprüchliche Aktionen. Fehler/Protokolle sichern und untersuchen, keine unbekannten Sperrdateien entfernen. Native Wiederherstellung bleibt zu qualifizieren. ISO-Importe blockieren keine Energieaktionen anderer VMs.

### Linux aus dem Quellstand starten

Erforderlich sind Node **22.24.0**, `qemu-system-x86`, `qemu-utils`, `libvirt-daemon-system`, `libvirt-clients`, `python3-libvirt`, `iproute2`, `virt-viewer`, `xdg-utils` und `dnsmasq-base`. KVM muss verfügbar sein. Das normale Benutzerkonto benötigt Zugriff auf `qemu:///system`, einen aktiven Verzeichnis-Pool `default` und für einen verbundenen Gast ein aktives Netz. Administratoren sollen nötige Berechtigungen konfigurieren. Keine Host-Sicherheitskontrollen deaktivieren und den Browserdienst niemals als root ausführen.

In `apps/desktop` bei installiertem nvm `nvm use` ausführen, danach:

```sh
npm ci
npm run build
npm start
```

[VirtuFold lokal](http://127.0.0.1:1422) öffnen. Auch `npm run dev` baut und startet diesen echten Dienst. Dienst während der Arbeit laufen lassen; das Schließen des Browsers fährt Gäste nicht herunter. Den lokalen Dienst nicht ins Internet freigeben.

### Startsymbol und optionaler Login-Start

`npm run install-launcher` erzeugt unter Linux einen Menüeintrag, bei Windows-/macOS-Quellinstallationen Desktop-Befehlsdateien. Diese Entwicklungsstarter benötigen Node und den unveränderten Checkout-Pfad; sie sind von Paket-Startern zu unterscheiden.

Mit `npm run install-launcher -- --autostart` aktivieren, mit `npm run install-launcher -- --disable-autostart` deaktivieren. Beim Linux-Paket `/opt/virtufold/node /opt/virtufold/scripts/launcher.mjs --autostart` beziehungsweise `--disable-autostart` verwenden. Das startet bei der Benutzeranmeldung, nicht vor dem Login. Nur eine Dienstinstanz kann Port 1422 belegen.

## Ressourcen finden

![Übersicht mit fiktiven Labordaten](images/overview.png)

**Lab Overview** zeigt Host-Ressourcen; **Refresh host** liest ihren aktuellen Zustand. In **Virtual Machines** nach Namen/Netz suchen und nach Zustand filtern. Eine angezeigte libvirt-VM gehört nicht automatisch einschließlich aller Dateien VirtuFold. Für Installation und Entfernen die persistenten VirtuFold-Steuerelemente verwenden.

## Netzwerk und Subnetz unter Linux erstellen

![Netzwerkformular](images/networks.png)

1. Unter **Virtual Networks** **VNet name** und privaten **VNet address space (CIDR)**, etwa `192.168.180.0/24`, eingeben und **Create VNet** wählen. Überschneidungen mit LAN, VPN und anderen virtuellen Netzen vermeiden.
2. Unter **Subnets** **Parent VNet**, eindeutigen **Subnet name** und enthaltenes **Subnet (CIDR)** wählen.
3. **Internal · guests and host only** erlaubt Gast-/Host-Kommunikation ohne ausgehende Weiterleitung; es schützt den Host nicht vor Gästen. **Internet · NAT** erlaubt ausgehende Verbindungen, veröffentlicht Gastdienste jedoch nicht automatisch.
4. Bei NAT folgt **Host routing table** den Host-Routen. **Outbound NIC** beschränkt Weiterleitung auf diese Schnittstelle; deren Trennung kann Verbindungen unterbrechen.
5. **Create subnet** wählen, zugeordnetes Netz und Zustand prüfen und dieses Netz beim Erstellen der VM auswählen.

Jedes Subnetz erhält ein separates libvirt-Netz mit Host-Gateway und DHCP. Routen zwischen Subnetzen werden nicht automatisch eingerichtet. Angeschlossene VMs verhindern das Entfernen. Zuerst Kind-Subnetze, dann das leere VNet entfernen. **Resume removal** setzt eine unterbrochene Entfernung fort; **Recovery required** verlangt eine Identitätsprüfung vor dem Löschen.

## Persistente VM aus ISO unter Linux installieren

![VM-Installationsformular](images/vms.png)

1. Kompatible Linux-x86-64-ISO vom Herausgeber beziehen und Download prüfen. Der Ablauf verwendet BIOS und VirtIO-Netzwerk; UEFI, TPM und Windows 11 werden hier nicht qualifiziert.
2. **Virtual Machines → Install from ISO** öffnen, eindeutigen **VM name** und absoluten **Installer ISO**-Pfad eingeben.
3. **Virtual network** ausdrücklich auswählen; es gibt kein Standardnetz. CPU, Arbeitsspeicher in MiB und Datenträgergröße in GiB festlegen, mit Reserven für den Host. **Serial port (optional)** normalerweise leer lassen; dies ist eine erweiterte Einstellung für einen lokalen Protokollsammler.
4. **Create persistent VM** erstellt Systemdatenträger und private Installationskopie im Standard-Pool. Die ursprüngliche ISO bleibt unverändert.
5. **Start VM**, dann **Open console** wählen. Installation im separaten Betrachter abschließen und den neuen virtuellen Datenträger, kein Host-Gerät, auswählen.
6. Gast herunterfahren. Bei **shut off** **Eject ISO**, danach **Start VM** wählen, um vom installierten Datenträger zu starten.
7. **Reboot VM** oder **Shut down** benötigen Gastunterstützung. Abschluss mit **Refresh VMs** oder **Refresh host** prüfen und ausreichend warten.

Persistente Definitionen und Datenträger bleiben nach Browserschließung erhalten. Das Entfernen einer ausgeschalteten VirtuFold-VM löscht ihren Systemdatenträger und die private ISO-Kopie, nicht die ursprüngliche ISO oder separate Datenträger. Wichtige Daten vorher sichern. Verwaltete Datenträger nicht als Basisdateien anderer Images verwenden oder gleichzeitig mit anderen Werkzeugen bearbeiten.

## Separate Datenträger unter Linux

![Persistente Datenträgerverwaltung](images/disks.png)

1. Unter **Disks** **Capacity (GiB)** eingeben und **Create data disk** wählen. QCOW2 ist dünn bereitgestellt: virtuelle Kapazität und tatsächlicher Platzbedarf unterscheiden sich; Host-Speicher kann später trotzdem voll werden.
2. Ziel-VM herunterfahren, unter **Target VM** auswählen und **Attach disk** verwenden.
3. Gast starten und neuen Datenträger in dessen Datenträgerverwaltung suchen. Partitionieren, Formatieren und Einhängen geschehen nicht automatisch. Vor dem Formatieren den richtigen Datenträger prüfen.
4. Vor **Detach disk** herunterfahren. Trennen erhält Daten; Löschen nicht.
5. **Delete disk** nur für einen unbenötigten, nicht verbundenen eigenen Datenträger verwenden und dauerhaftes Löschen bestätigen. Datenträger überleben VM-Entfernung und benötigen separate Bereinigung.

**Default storage pool** und **Guest attachments** zeigen Volumes und Zuordnungen. **Images** zeigt ISO-Volumes und CD-Verbindungen, keinen Downloadkatalog. Snapshots, Größenänderung, Klonen sowie Backup/Wiederherstellung sind keine aktuellen UI-Abläufe.

## Temporärer Linux-Testbereich

Erweiterte Testkontrollen erzeugen echte Ressourcen. Temporäre Netze sind L2-Bridges ohne DHCP/Gateway, temporäre Datenträger QCOW2 mit 64 MiB. Temporäre Linux-VMs starten bereitgestellten Kernel/initrd mit kleinem festem Profil und ausgewähltem eigenen Netz/Datenträger. Dies ist keine ISO-Installation.

Eigentum wird für die Dienstsitzung geführt. Vor Dienstneustart zuerst temporäre VMs, dann Datenträger und Netze entfernen. VM-Entfernung stoppt sie zwangsweise und entfernt die Definition; das ist kein geordnetes Herunterfahren. Keine wichtigen Daten darin speichern. Normalerweise den persistenten Installationsablauf verwenden.

## Darstellung und Barrierefreiheit

![Darstellungseinstellungen](images/settings.png)

**Dark**, **Light** oder **High contrast** über den oberen Themenknopf oder **Settings** wählen. Die Auswahl wird lokal im Browser gespeichert. Tab navigiert zwischen Steuerelementen; Browserzoom vergrößert Text. Themenwahl und Escape geben den Fokus an den Knopf zurück. Begrenzte Tastatur-/Orca-Prüfungen sind kein vollständiger Konformitätsnachweis und bestätigen keine hörbare Ausgabe oder Braille.

## Fehlerbehebung

| Symptom | Prüfung |
|---|---|
| Seite nicht erreichbar | Dienst starten, Port 1422 verwenden und Terminalfehler lesen. |
| Port belegt | Vorhandenen Dienst öffnen oder eigenen vorherigen Prozess beenden; keine fremden Prozesse stoppen. |
| Inventar-/Berechtigungsfehler | libvirt, KVM, Standard-Pool und Zugriffsrechte prüfen; Sicherheit nicht umgehen. |
| VM startet nicht | Arbeitsspeicher, freien Speicher, Image-Kompatibilität und Fehlermeldung prüfen. |
| ISO abgelehnt | Absoluten lesbaren Pfad zu einer echten regulären ISO-Datei verwenden. |
| Installer startet erneut | Herunterfahren, ISO auswerfen, neu starten. |
| Konsole fehlt | `virt-viewer` installieren und Desktop-Sitzung prüfen. |
| Kein Gast-Internet | DHCP-Adresse, Route/DNS, NAT und ausgehende Schnittstelle prüfen; Internal leitet nicht nach außen weiter. |
| Gastdatenträger fehlt | Verbindung zur richtigen ausgeschalteten VM prüfen, nach Gaststart Datenträger suchen. |
| Entfernen/Trennen verweigert | Herunterfahren und zuerst Referenzen auflösen; Fehler sichern. |
| Veralteter Zustand | Aktualisieren und auf geordnete Gastaktionen warten. |

Fehlerberichte sollen VirtuFold-Version, Host-Betriebssystem, Aktion und Fehlermeldung enthalten. Private Namen, Pfade und Gastinformationen aus geteilten Protokollen/Abbildungen entfernen. Reale Linux-Tests decken Installation, Datenträgerstart/I/O, Netzwerk, Manager-/Gastneustart und Herunterfahren ab, nicht Produktionsreife oder jeden Gast. Ressourcen nie nur nach Namenspräfix bereinigen und unbekannte Eigentumssperren nicht löschen; für Wiederherstellung genaue Identitäten bewahren.
