# VirtuFold-Benutzerhandbuch

[English](en.md) · [Français](fr.md) · [Español](es.md) · [Italiano](it.md) · [Deutsch](de.md)

Die Schaltflächennamen entsprechen der englischen Oberfläche. Manche Optionen hängen vom Computer und der installierten Laufzeit ab.

Unter Linux für die hier gezeigten Hardware- und Netzwerkansichten **VirtuFold (QEMU)** wählen. Der normale **VirtuFold**-Starter behält vorhandene libvirt-VMs.

## 1. VirtuFold öffnen

VirtuFold im Windows-Startmenü, Linux-Anwendungsmenü oder macOS-Ordner Programme öffnen. **Lab Overview** zeigt Ressourcen. **Refresh host** aktualisiert die Ansicht.

![VirtuFold öffnen](images/workflows/lab-overview.png)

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

## 10. VM anzeigen und steuern

VM öffnen und **Connect** wählen. Auf den Bildschirm klicken, um Tastatur und Maus zu senden. **Open console** oder **Open desktop** öffnet den separaten Betrachter. Firmware, Installation und Anmeldung benötigen kein Gastnetzwerk.

Bei schwarzem Bildschirm **Wake display** wählen. Bleibt der Bildschirm nach einem Neustart oder einer Anzeigeänderung schwarz, **Reconnect console** wählen.

Bei ungenauer Mausposition in einer bestehenden Linux-libvirt-VM die VM herunterfahren, **Connect → Update console input (requires shutdown)** wählen und die VM wieder starten.

![VM anzeigen und steuern](images/workflows/connect.png)

## 11. Von einem anderen Computer anzeigen

VirtuFold auf dem Host geöffnet lassen. SSH aktivieren: **Enable remote viewing** im Windows-Installer, **Remote Login** unter macOS oder einen SSH-Server unter Linux einrichten. Auf dem anderen Computer den Befehl aus **Connect from another computer** mit Hostkonto und Adresse ausführen und geöffnet lassen. **Generate viewing link** wählen und den privaten Link im anderen Browser öffnen. Er gilt 15 Minuten. **Revoke viewing links** trennt freigegebene Betrachter. Links nicht öffentlich teilen.

![Von einem anderen Computer anzeigen](images/workflows/remote-viewing.png)

## 12. Installiertes System starten

Gast herunterfahren. **Installation media → Eject ISO**, dann **Start VM** wählen. **Continue setup** setzt eine Installation fort. Zum Einlegen **Mount ISO** oder **Mount installer copy** verwenden, je nach Angebot.

![Installiertes System starten](images/workflows/installation-media.png)

## 13. CPU, Arbeitsspeicher oder Geräte ändern

VM herunterfahren, dann **Configuration → Edit hardware** oder **Edit CPU and memory** öffnen. Ändern, speichern und neu starten. Datenträger, Firmwarevariablen und TPM-Zustand gemeinsam sichern; TPM niemals als Startreparatur löschen.

![CPU, Arbeitsspeicher oder Geräte ändern](images/workflows/hardware.png)

## 14. Virtuelles Netzwerk erstellen

**Virtual Networks → Create** öffnen. Name und privaten Bereich wie `10.40.0.0/16` eingeben, dann **Create VNet**. Bereiche von LAN und VPN vermeiden.

![Virtuelles Netzwerk erstellen](images/workflows/create-vnet.png)

## 15. Subnetz erstellen

**Subnets → Create** öffnen. Übergeordnetes VNet, Name und enthaltenen Bereich wie `10.40.1.0/24` wählen. **Internet · shared NAT / DHCP** ermöglicht ausgehenden Zugriff; **Isolated** erstellt ein privates Netz. Isolierte direkte QEMU-Netze benötigen statische Gastadressen. **Create subnet** wählen.

![Subnetz erstellen](images/workflows/create-subnet.png)

## 16. Netzwerkschnittstelle hinzufügen

Falls verfügbar **Network interfaces** öffnen, Name, Modell und Netzwerk angeben, dann **Create network interface**. Einer ausgeschalteten VM zuweisen. Vor Änderung oder Löschung trennen. VM-eigene NICs unter **Configuration** bearbeiten.

![Netzwerkschnittstelle hinzufügen](images/workflows/network-interfaces.png)

## 17. Datenträger hinzufügen

**Disks → Create** öffnen, Kapazität und **Create data disk** wählen. Datenträger öffnen, ausgeschaltete **Target VM** und **Attach disk** wählen. Gast starten und den neuen Datenträger dort initialisieren. Trennen erhält Daten; **Delete disk** löscht einen getrennten Datenträger endgültig.

![Datenträger hinzufügen](images/workflows/create-data-disk.png)

## 18. VM starten, stoppen oder entfernen

VM öffnen. **Start VM**, **Shut down** oder **Reboot VM** verwenden. **Reset VM** wirkt sofort und kann ungespeicherte Arbeit verlieren. Zum Entfernen herunterfahren und **Remove VM** wählen. VM-eigene Datenträger, Firmware und TPM werden gelöscht; unabhängige Datenträger und die ursprüngliche ISO bleiben.

![VM starten, stoppen oder entfernen](images/workflows/vm-overview.png)

## 19. Darstellung ändern

Unter **Settings** **Dark**, **Light** oder **High contrast** wählen oder die Designschaltfläche oben verwenden.

![Darstellung ändern](images/workflows/appearance.png)
