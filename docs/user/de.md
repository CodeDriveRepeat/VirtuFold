# VirtuFold-Benutzerhandbuch

[English](en.md) · [Français](fr.md) · [Español](es.md) · [Italiano](it.md) · [Deutsch](de.md)

VirtuFold bietet einen Cloud-artigen Workflow für VMs: erstellen oder importieren, konfigurieren, starten und verbinden, sichern und wiederherstellen sowie automatisieren. Netzwerke, Datenträger und Betriebssystemabbilder unterstützen diese VMs. Umfassendere verwaltete Cloud-Dienste gehören zum separaten Projekt [Hearthplane](https://github.com/CodeDriveRepeat/Hearthplane). Siehe [VM-Workflow](vm-workflow.md) und [Produktumfang](../product-scope.md) (auf Englisch).

Die Schaltflächennamen entsprechen der englischen Oberfläche. Manche Optionen hängen vom Computer und der installierten Laufzeit ab.

Unter Linux für die hier gezeigten Hardware- und Netzwerkansichten **VirtuFold (QEMU)** wählen. Der normale **VirtuFold**-Starter behält vorhandene libvirt-VMs.

Die Bilder zeigen Beispielressourcen in der englischen Oberfläche. Die verfügbaren Bedienelemente können je nach Host abweichen.

Version **0.3.8-beta.3** enthält das lokale Terminal, OpenTofu und die automatische Einrichtung des Ubuntu-LTS-Labors. **VM overview → Host capacity** zeigt die verfügbaren Ressourcen für Bereitstellungen. Unter **Settings → Minimum host reserve** gelten standardmäßig **2048 MiB RAM, 0 logische CPUs und 5 GiB Speicherplatz**. Passen Sie diese Werte vor der Bereitstellung an Ihren Host an.

## 1. VirtuFold öffnen

VirtuFold im Windows-Startmenü, Linux-Anwendungsmenü oder macOS-Ordner Programme öffnen. **VM overview** zeigt Ressourcen. **Refresh host** aktualisiert die Ansicht.

![VirtuFold öffnen](images/workflows/lab-overview.png)

Vor weiteren VMs: [Host-Kapazität und Mindestreserve](host-reserve.md) prüfen (englische Anleitung).

## 2. ISO auswählen oder herunterladen

**Images → Find latest releases** öffnen, Betriebssystem und **Download** wählen. Auf **Use ISO** warten. Bei der VM-Erstellung sind auch **Browse** und **Use existing ISO** verfügbar. Der Windows-Beispielpfad nutzt Downloads.

![ISO auswählen oder herunterladen](images/workflows/images.png)

## 3. VM erstellen

**Virtual Machines → Create** öffnen. Unter **Basics** Name, Gastprofil, CPU und Arbeitsspeicher angeben. Einen verfügbaren Beschleuniger ausdrücklich wählen; **TCG** ist langsamer.

![VM erstellen](images/workflows/create-basics.png)

## 4. Firmware auswählen

Für Windows 11 Secure Boot und TPM 2.0 aktiviert lassen. Bei gesperrtem Profil die Voraussetzungen im Hinweis prüfen. Mit 4 CPUs, 8192 MiB RAM und 64 GiB Datenträger beginnen.

![Firmware auswählen](images/workflows/create-firmware.png)

## 5. Datenträger auswählen

**System disk (GiB)** und einen zum Gast passenden Controller festlegen. Den vorgeschlagenen Controller beibehalten, sofern kein anderer Gasttreiber verfügbar ist.

![Datenträger auswählen](images/workflows/create-disks.png)

## 6. VM-Netzwerk auswählen

**Offline**, **Internet (NAT)** oder ein gemeinsames Subnetz wählen. Bei Bedarf weitere NICs hinzufügen. VMs im selben Netz müssen dasselbe Subnetz auswählen.

![VM-Netzwerk auswählen](images/workflows/create-networking.png)

## 7. Hardware auswählen

Anzeige und verfügbare Hardware wählen. TPM für Windows 11 aktiviert lassen. Unterstützte Einstellungen lassen sich später bei ausgeschalteter VM ändern.

![Hardware auswählen](images/workflows/create-hardware.png)

## 8. Installationsmedium auswählen

Unter **Installation** die ISO oder ein heruntergeladenes Abbild wählen. Unter **Review + create** prüfen und **Create and start installation** wählen. **Create without starting** erstellt die VM ohne Start.

![Installationsmedium auswählen](images/workflows/create-installation.png)

## 9. Prüfen und installieren

Name, Datenträger, Netzwerk und ISO prüfen, dann **Create and start installation**. Die Installation in der Konsole abschließen. Nur den neuen virtuellen Datenträger verwenden.

![Prüfen und installieren](images/workflows/create-review.png)

## 10. Import: Quelle auswählen

**Virtual Machines → Import** öffnen. Unter **Source** den absoluten **Source file on host** auf dem Computer mit VirtuFold und einen **Imported VM name** eingeben. Die Quell-VM vollständig herunterfahren und bis zum Abschluss ausgeschaltet lassen. Pausieren oder Speichern des Zustands reicht nicht aus.

![Import: Quelle auswählen](images/workflows/import-source.png)

## 11. Import: Ziel konfigurieren

**Next → Destination** wählen. Eine `.vbox` liefert CPU, Arbeitsspeicher, BIOS und IDE/SATA-Controller. Beim reinen Festplattenimport CPU, Speicher, Firmware und einen vom Gast unterstützten Controller wählen. Bei direktem QEMU einen verfügbaren **Accelerator** wählen; die importierte VM beginnt ohne Netzwerk. Bei libvirt **Virtual network** wählen; reine Festplattenimporte unterstützen BIOS mit SATA/VirtIO, IDE erfordert direktes QEMU.

![Import: Ziel konfigurieren](images/workflows/import-destination.png)

## 12. Import: prüfen und kopieren

**Next → Review + import** wählen. Einstellungen prüfen, das Ausschalten der Quelle bestätigen und **Import a copy** wählen. VirtuFold während der Konvertierung geöffnet lassen. Das Original bleibt erhalten; die Kopie öffnet sich unter **Overview**. **Configuration** prüfen, Netzwerk einrichten und starten. Bei einem Fehler die Meldung lesen und die Einstellungen korrigieren; gültige Formulareingaben bleiben verfügbar.

Unterstützt werden VirtualBox `.vbox` oder eigenständige `.vdi`, Hyper-V `.vhd`/`.vhdx` und eigenständige monolithische VMware `.vmdk`. Eine `.vbox` benötigt BIOS, genau eine eigenständige VDI mit relativem Pfad innerhalb ihres VM-Ordners, IDE/SATA und kein TPM. Vollständige `.vmx`-, `.vmcx`-, OVA/OVF-Konfigurationen, gespeicherte Zustände, Snapshot-/Checkpoint-Ketten, geteilte VMDK und verschlüsselte Container werden nicht unterstützt. Zuerst in der Quellanwendung konsolidieren oder entschlüsseln.

Snapshot-Verlauf, TPM, Firmwarevariablen, Secure Boot, Hardwarekennungen und Quellnetzwerk werden nicht migriert. Festplattenimporte mit direktem QEMU können neue UEFI-Variablen ohne TPM verwenden. Wiederherstellungsschlüssel und unabhängige Sicherungen aufbewahren: Treiberänderungen oder eine Startreparatur können nötig sein.

![Import: prüfen und kopieren](images/workflows/import-review.png)

## 13. VM anzeigen und steuern

VM öffnen und **Connect** wählen. Auf den Bildschirm klicken, um Tastatur und Maus zu senden. **Open console** oder **Open desktop** öffnet den separaten Betrachter. Firmware, Installation und Anmeldung benötigen kein Gastnetzwerk.

Bei schwarzem Bildschirm **Wake display** wählen. Bleibt der Bildschirm nach einem Neustart oder einer Anzeigeänderung schwarz, **Reconnect console** wählen.

Bei ungenauer Mausposition in einer bestehenden Linux-libvirt-VM die VM herunterfahren, **Connect → Update console input (requires shutdown)** wählen und die VM wieder starten.

![VM anzeigen und steuern](images/workflows/connect.png)

## 14. Von einem anderen Computer anzeigen

VirtuFold auf dem Host geöffnet lassen. SSH aktivieren: **Enable remote viewing** im Windows-Installer, **Remote Login** unter macOS oder einen SSH-Server unter Linux einrichten. Auf dem anderen Computer den Befehl aus **Connect from another computer** mit Hostkonto und Adresse ausführen und geöffnet lassen. **Generate viewing link** wählen und den privaten Link im anderen Browser öffnen. Er gilt 15 Minuten. **Revoke viewing links** trennt freigegebene Betrachter. Links nicht öffentlich teilen.

![Von einem anderen Computer anzeigen](images/workflows/remote-viewing.png)

## 15. Installiertes System starten

Gast herunterfahren. **Installation media → Eject ISO**, dann **Start VM** wählen. **Continue setup** setzt eine Installation fort. Zum Einlegen **Mount ISO** oder **Mount installer copy** verwenden, je nach Angebot.

![Installiertes System starten](images/workflows/installation-media.png)

## 16. CPU, Arbeitsspeicher oder Geräte ändern

VM herunterfahren, dann **Configuration → Edit hardware** oder **Edit CPU and memory** öffnen. Ändern, speichern und neu starten. Datenträger, Firmwarevariablen und TPM-Zustand gemeinsam sichern; TPM niemals als Startreparatur löschen.

![CPU, Arbeitsspeicher oder Geräte ändern](images/workflows/hardware.png)

## 17. Snapshot erstellen

Den Gast vollständig herunterfahren und **Snapshots** in seiner VM-Ansicht öffnen. **Snapshot name** mit 1–100 Zeichen eingeben, etwa „Vor Systemupdate“, und **Create snapshot** wählen. Auf **Snapshot created.** und den Eintrag in der Tabelle warten; **Refresh snapshots** lädt die Liste nach einem Fehler erneut. VirtuFold während aller Vorgänge geöffnet lassen.

Snapshots erfassen den ausgeschalteten Zustand ohne RAM. Direktes QEMU kopiert alle VM-eigenen Dateien einschließlich Einstellungen, Festplatten, Firmwarevariablen und TPM. Unabhängige Festplatten und Netzwerkschnittstellen zuerst trennen; sie werden separat verwaltet. Libvirt benötigt derzeit genau eine verwaltete BIOS-Festplatte ohne TPM/NVRAM. Snapshots belegen lokalen Speicher und ersetzen keine Sicherung außerhalb des Hosts.

![Snapshot erstellen](images/workflows/snapshots-create.png)

![Snapshots](images/workflows/snapshots-list.png)

## 18. Snapshot wiederherstellen

Bei ausgeschalteter VM **Restore** am gewünschten Punkt wählen und bestätigen. Spätere Änderungen gehen verloren: VM-eigene Festplatten, Einstellungen, Firmware und TPM werden gemeinsam ersetzt. Auf **Snapshot restored. Review the VM configuration before starting.** warten, **Configuration** prüfen und starten. TPM niemals zur Startreparatur löschen oder neu erzeugen.

Bei einem Fehler die VM ausgeschaltet lassen, die Meldung lesen und **Refresh snapshots** verwenden. Vor Wiederherstellungsversuchen vorhandene Dateien und unabhängige Sicherungen bewahren.

![Snapshot wiederherstellen](images/workflows/snapshots-restore.png)

## 19. Snapshot löschen

VM herunterfahren, **Delete** am nicht mehr benötigten Punkt wählen und das endgültige Löschen bestätigen. Auf **Snapshot deleted. Your current VM is retained.** warten. Die aktuelle VM bleibt erhalten; der gelöschte Punkt kann nicht mehr wiederhergestellt werden.

![Snapshot löschen](images/workflows/snapshots-delete.png)

## 20. Virtuelles Netzwerk erstellen

**Virtual Networks → Create** öffnen. Name und privaten Bereich wie `10.40.0.0/16` eingeben, dann **Create VNet**. Bereiche von LAN und VPN vermeiden.

![Virtuelles Netzwerk erstellen](images/workflows/create-vnet.png)

## 21. Subnetz erstellen

**Subnets → Create** öffnen. Übergeordnetes VNet, Name und enthaltenen Bereich wie `10.40.1.0/24` wählen. **Internet · shared NAT / DHCP** ermöglicht ausgehenden Zugriff; **Isolated** erstellt ein privates Netz. Isolierte direkte QEMU-Netze benötigen statische Gastadressen. **Create subnet** wählen.

![Subnetz erstellen](images/workflows/create-subnet.png)

## 22. Netzwerkschnittstelle hinzufügen

Falls verfügbar **Network interfaces** öffnen, Name, Modell und Netzwerk angeben, dann **Create network interface**. Einer ausgeschalteten VM zuweisen. Vor Änderung oder Löschung trennen. VM-eigene NICs unter **Configuration** bearbeiten.

![Netzwerkschnittstelle hinzufügen](images/workflows/network-interfaces.png)

## 23. Datenträger hinzufügen

**Disks → Create** öffnen, Kapazität und **Create data disk** wählen. Datenträger öffnen, ausgeschaltete **Target VM** und **Attach disk** wählen. Gast starten und den neuen Datenträger dort initialisieren. Trennen erhält Daten; **Delete disk** löscht einen getrennten Datenträger endgültig.

![Datenträger hinzufügen](images/workflows/create-data-disk.png)

## 24. VM starten, stoppen oder entfernen

VM öffnen. **Start VM**, **Shut down** oder **Reboot VM** verwenden. **Reset VM** wirkt sofort und kann ungespeicherte Arbeit verlieren. Zum Entfernen herunterfahren und **Remove VM** wählen. VM-eigene Datenträger, Firmware und TPM werden gelöscht; unabhängige Datenträger und die ursprüngliche ISO bleiben.

Das Entfernen einer direkten QEMU-VM löscht auch deren lokale Snapshots. Bei libvirt können Snapshot-Verweise das Entfernen des Speichers blockieren; vor einem erneuten Versuch nur nicht mehr benötigte Wiederherstellungspunkte löschen.

![VM starten, stoppen oder entfernen](images/workflows/vm-overview.png)

## 25. Darstellung ändern

Unter **Settings** **Dark**, **Light** oder **High contrast** wählen oder die Designschaltfläche oben verwenden.

![Darstellung ändern](images/workflows/appearance.png)

## 26. Terminal und OpenTofu verwenden

OpenTofu ist im Installationspaket enthalten und im VirtuFold-Terminal verfügbar; eine separate Installation ist nicht erforderlich. Das **Terminalsymbol** in der Kopfzeile (**Open terminal**), eine **Sample configuration** und **Start terminal** wählen. Dies ist eine echte Host-Shell unter Ihrem Benutzerkonto mit Zugriff auf Dateien und Programme. Jedes Beispiel wird in einen neuen dauerhaften Arbeitsordner kopiert; vorhandene Labore werden nicht überschrieben.

Für eine VM eine `terraform.tfvars` mit absolutem `iso_path` und verfügbarem `accelerator` erstellen. `tofu init`, `tofu validate` und `tofu plan -out=lab.plan` ausführen, den Plan prüfen und `tofu apply lab.plan` starten. **Refresh resources** aktualisiert das Portal; während der Verbindung geschieht dies auch regelmäßig. Die erstellte BIOS-VM im Portal starten und ihr Betriebssystem installieren.

Arbeitsordner, Zustand und Sperrdatei für spätere Pläne behalten. Definitionsänderungen erfordern Ersatz; das VM-Beispiel verwendet `prevent_destroy`. Zum Entfernen eines entbehrlichen Labors die VM herunterfahren, diesen Schutz ausdrücklich entfernen, einen Zerstörungsplan prüfen und anwenden. VM-eigene Daten werden endgültig gelöscht. Das Schließen der Shell kann Befehle unterbrechen; vor einem erneuten Versuch Inventar und Zustand prüfen. Das Terminal ist nur für den Eigentümer verfügbar, nicht über Gast-Anzeigelinks.

Siehe [Befehle, unterstützte Ressourcen und Wiederherstellungsgrenzen](examples/README.md) sowie ausführbare Beispiele für [Netzwerk](examples/network-only/main.tf) und [VM/Netzwerk](examples/network-vm/main.tf).

![Terminal und OpenTofu verwenden](images/workflows/terminal.png)

## 27. Ein vollständiges Labor mit zwei VMs bereitstellen

Unter Linux **VirtuFold (QEMU)** verwenden; Windows/macOS nutzen das direkte QEMU-Backend. Im Terminal **Two VMs: OS setup and checks (direct QEMU)** wählen. In `terraform.tfvars` `ssh_public_key` (nur den öffentlichen Schlüssel) und einen verfügbaren `accelerator` eintragen, dann init, validate, plan und apply ausführen.

Das Beispiel lädt ein Ubuntu-Abbild mit festgelegter Prüfsumme, erstellt `web` und `worker` und richtet Betriebssystem, Benutzer und statische Laboradressen mit cloud-init ein. Die Bereitschaftsprüfung verlangt authentifiziertes SSH und HTTP; Worker prüft die Verbindung zu Web im isolierten Labornetz. Jede VM erhält zusätzlich eine eigene ausgehende NAT-Verbindung. Bei Fehlern bleiben VM und Zustand zur Untersuchung erhalten. `tofu output lab` zeigt Bereitschaft und lokale SSH-Endpunkte.

Einen Zerstörungsplan prüfen und anwenden; diese VMs werden vor dem Löschen geordnet heruntergefahren. Konfiguration, Zustand und Sperrdatei behalten. Siehe [vollständige Anleitung und Wiederherstellung](examples/README.md#fully-automated-two-vm-lab) und [ausführbares Beispiel](examples/two-vm-lab/main.tf). Automatische Gasteinrichtung erfordert derzeit direktes QEMU; unter libvirt bleibt das ISO-Beispiel verfügbar.

Neue Arbeitsordner für das Beispiel mit zwei VMs ermitteln die neueste unterstützte Ubuntu-LTS-Version und speichern die datierte Abbildadresse und Prüfsumme in `ubuntu-lts.auto.tfvars.json`. Apply lädt und prüft das Abbild automatisch. Bestehende Arbeitsordner behalten ihre festgelegte Version; erneutes Verbinden ersetzt keine Gäste. Ermittlung und erster Download benötigen Internetzugriff.

![OpenTofu two-VM lab](images/workflows/automated-lab.png)
