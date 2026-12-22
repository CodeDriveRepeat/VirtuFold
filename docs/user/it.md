# Guida utente di VirtuFold

[English](en.md) · [Français](fr.md) · [Español](es.md) · [Italiano](it.md) · [Deutsch](de.md)

I nomi dei pulsanti corrispondono all’interfaccia inglese. Alcune opzioni dipendono dal computer e dal runtime installato.

Su Linux, scegliere **VirtuFold (QEMU)** per le schermate hardware e rete mostrate qui. Il normale avvio **VirtuFold** mantiene le VM libvirt esistenti.

## 1. Aprire VirtuFold

Aprire VirtuFold da Start di Windows, dal menu applicazioni Linux o da Applicazioni su macOS. **Lab Overview** mostra le risorse. **Refresh host** aggiorna la vista.

![Aprire VirtuFold](images/workflows/lab-overview.png)

## 2. Scegliere o scaricare una ISO

Aprire **Images → Find latest releases**, scegliere un sistema e **Download**. Attendere **Use ISO**. Durante la creazione si può usare **Browse** o **Use existing ISO**. Su Windows il percorso di esempio usa Downloads.

![Scegliere o scaricare una ISO](images/workflows/images.png)

## 3. Creare una VM

Aprire **Virtual Machines → Create**. In **Basics**, inserire nome, profilo, CPU e memoria. Scegliere esplicitamente un acceleratore disponibile; **TCG** è più lento.

![Creare una VM](images/workflows/create-basics.png)

## 4. Scegliere il firmware

Per Windows 11 mantenere Secure Boot e TPM 2.0 attivi. Se il profilo non è disponibile, seguire il messaggio dei prerequisiti. Iniziare con 4 CPU, 8192 MiB di RAM e disco da 64 GiB.

![Scegliere il firmware](images/workflows/create-firmware.png)

## 5. Scegliere i dischi

Impostare **System disk (GiB)** e un controller compatibile con il guest. Mantenere quello proposto salvo disponibilità del driver per un altro.

![Scegliere i dischi](images/workflows/create-disks.png)

## 6. Scegliere la rete della VM

Scegliere **Offline**, **Internet (NAT)** o una sottorete condivisa. Aggiungere NIC se necessario. Le VM sulla stessa rete devono scegliere la stessa sottorete.

![Scegliere la rete della VM](images/workflows/create-networking.png)

## 7. Scegliere l’hardware

Scegliere schermo e hardware disponibile. Mantenere TPM per Windows 11. Le impostazioni supportate possono cambiare a VM spenta.

![Scegliere l’hardware](images/workflows/create-hardware.png)

## 8. Scegliere il supporto d’installazione

In **Installation**, scegliere la ISO o un’immagine scaricata. In **Review + create**, verificare e selezionare **Create and start installation**. **Create without starting** prepara la VM senza avviarla.

![Scegliere il supporto d’installazione](images/workflows/create-installation.png)

## 9. Verificare e installare

Controllare nome, disco, rete e ISO, quindi **Create and start installation**. Completare l’installazione nella console, solo sul nuovo disco virtuale.

![Verificare e installare](images/workflows/create-review.png)

## 10. Visualizzare e controllare una VM

Aprire la VM e **Connect**. Fare clic sullo schermo per inviare tastiera e mouse. **Open console** o **Open desktop** apre il visualizzatore separato. Firmware, installazione e accesso non richiedono rete guest.

Se lo schermo connesso è nero, selezionare **Wake display**. Se rimane nero dopo un riavvio o un cambio dello schermo, selezionare **Reconnect console**.

Se il mouse è impreciso in una VM libvirt Linux esistente, spegnerla, scegliere **Connect → Update console input (requires shutdown)** e riavviarla.

![Visualizzare e controllare una VM](images/workflows/connect.png)

## 11. Visualizzare da un altro computer

Lasciare VirtuFold aperto sull’host. Attivare SSH: **Enable remote viewing** nell’installer Windows, **Remote Login** su macOS o un server SSH su Linux. Sull’altro computer eseguire il comando di **Connect from another computer** con account e indirizzo dell’host e lasciarlo aperto. Usare **Generate viewing link** e aprire il collegamento privato nel browser remoto. Dura 15 minuti. **Revoke viewing links** disconnette le sessioni condivise. Non pubblicare i collegamenti.

![Visualizzare da un altro computer](images/workflows/remote-viewing.png)

## 12. Avviare il sistema installato

Spegnere il guest. Aprire **Installation media → Eject ISO**, poi **Start VM**. **Continue setup** riprende un’installazione incompleta. Per reinserire il supporto usare **Mount ISO** o **Mount installer copy**, secondo disponibilità.

![Avviare il sistema installato](images/workflows/installation-media.png)

## 13. Modificare CPU, memoria o dispositivi

Spegnere la VM, poi **Configuration → Edit hardware** o **Edit CPU and memory**. Modificare, salvare e riavviare. Salvare insieme dischi, variabili firmware e stato TPM; non cancellare il TPM per riparare l’avvio.

![Modificare CPU, memoria o dispositivi](images/workflows/hardware.png)

## 14. Creare una rete virtuale

Aprire **Virtual Networks → Create**. Inserire nome e intervallo privato, ad esempio `10.40.0.0/16`. Selezionare **Create VNet**. Evitare gli intervalli LAN e VPN.

![Creare una rete virtuale](images/workflows/create-vnet.png)

## 15. Creare una sottorete

Aprire **Subnets → Create**. Scegliere VNet padre, nome e intervallo incluso, come `10.40.1.0/24`. **Internet · shared NAT / DHCP** permette accesso in uscita; **Isolated** crea una rete privata. Le reti isolate QEMU dirette richiedono indirizzi statici. Selezionare **Create subnet**.

![Creare una sottorete](images/workflows/create-subnet.png)

## 16. Aggiungere una scheda di rete

Se disponibile, aprire **Network interfaces**, indicare nome, modello e rete, poi **Create network interface**. Collegarla a una VM spenta. Scollegarla prima di modificarla o eliminarla. Usare **Configuration** per le NIC proprie della VM.

![Aggiungere una scheda di rete](images/workflows/network-interfaces.png)

## 17. Aggiungere un disco dati

Aprire **Disks → Create**, scegliere capacità e **Create data disk**. Aprire il disco, scegliere una **Target VM** spenta e **Attach disk**. Avviare e inizializzare il disco nel guest. Scollegare conserva i dati; **Delete disk** elimina definitivamente un disco scollegato.

![Aggiungere un disco dati](images/workflows/create-data-disk.png)

## 18. Avviare, spegnere o rimuovere una VM

Aprire la VM. Usare **Start VM**, **Shut down** o **Reboot VM**. **Reset VM** è immediato e può perdere lavoro non salvato. Per rimuovere, spegnere e **Remove VM**. Vengono eliminati dischi propri, firmware e TPM; dischi indipendenti e ISO originale restano.

![Avviare, spegnere o rimuovere una VM](images/workflows/vm-overview.png)

## 19. Cambiare aspetto

In **Settings** scegliere **Dark**, **Light** o **High contrast**, oppure usare il pulsante del tema in alto.

![Cambiare aspetto](images/workflows/appearance.png)
