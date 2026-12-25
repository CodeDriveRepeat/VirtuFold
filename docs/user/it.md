# Guida utente di VirtuFold

[English](en.md) · [Français](fr.md) · [Español](es.md) · [Italiano](it.md) · [Deutsch](de.md)

VirtuFold offre un flusso di lavoro in stile cloud per le VM: creare o importare, configurare, avviare e connettersi, proteggere e ripristinare, quindi automatizzare. Reti, dischi e immagini del sistema operativo sono risorse per queste VM. I servizi cloud gestiti più ampi appartengono al progetto separato [Hearthplane](https://github.com/CodeDriveRepeat/Hearthplane). Vedi il [flusso VM](vm-workflow.md) e l’[ambito del prodotto](../product-scope.md) (in inglese).

I nomi dei pulsanti corrispondono all’interfaccia inglese. Alcune opzioni dipendono dal computer e dal runtime installato.

Su Linux, scegliere **VirtuFold (QEMU)** per le schermate hardware e rete mostrate qui. Il normale avvio **VirtuFold** mantiene le VM libvirt esistenti.

Le immagini mostrano risorse di esempio nell’interfaccia inglese. I controlli disponibili possono variare secondo l’host.

La versione **0.3.8-beta.3** include il terminale locale, OpenTofu e la configurazione automatica del laboratorio Ubuntu LTS. **VM overview → Host capacity** mostra le risorse disponibili per la distribuzione. In **Settings → Minimum host reserve**, i valori predefiniti sono **2048 MiB di RAM, 0 CPU logiche e 5 GiB di disco**. Adattarli al proprio host prima della distribuzione.

## 1. Aprire VirtuFold

Aprire VirtuFold da Start di Windows, dal menu applicazioni Linux o da Applicazioni su macOS. **VM overview** mostra le risorse. **Refresh host** aggiorna la vista.

![Aprire VirtuFold](images/workflows/lab-overview.png)

Consulta [la capacità e la riserva minima dell’host](host-reserve.md) prima di creare altre VM (guida in inglese).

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

## 10. Importazione: scegliere l’origine

Aprire **Virtual Machines → Import**. In **Source**, inserire il percorso assoluto **Source file on host** sul computer che esegue VirtuFold e un **Imported VM name**. Spegnere completamente la VM originale e mantenerla spenta fino al termine. Sospensione e stato salvato non sono sufficienti.

![Importazione: scegliere l’origine](images/workflows/import-source.png)

## 11. Importazione: configurare la destinazione

Scegliere **Next → Destination**. Un `.vbox` fornisce CPU, memoria, BIOS e controller IDE/SATA. Per un solo disco, scegliere CPU, memoria, firmware e controller compatibili con il guest. Con QEMU diretto, scegliere un **Accelerator** disponibile; la VM importata parte senza rete. Con libvirt, scegliere **Virtual network**; i soli dischi supportano BIOS con SATA/VirtIO e IDE richiede QEMU diretto.

![Importazione: configurare la destinazione](images/workflows/import-destination.png)

## 12. Importazione: controllare e copiare

Scegliere **Next → Review + import**. Verificare le impostazioni, confermare lo spegnimento dell’origine e scegliere **Import a copy**. Lasciare VirtuFold aperto durante la conversione. L’originale rimane; la copia si apre in **Overview**. Controllare **Configuration**, configurare la rete e avviare. In caso di errore, leggere il messaggio e correggere le impostazioni; i dati validi del modulo restano disponibili.

Origini supportate: VirtualBox `.vbox` o `.vdi` indipendente, Hyper-V `.vhd`/`.vhdx` e VMware `.vmdk` monolitico autonomo. Un `.vbox` richiede BIOS, un solo VDI indipendente con percorso relativo nella sua cartella, IDE/SATA e nessun TPM. Non sono supportati configurazioni `.vmx`, `.vmcx`, OVA/OVF, stati salvati, catene di snapshot/checkpoint, VMDK divisi o contenitori cifrati. Consolidare o decifrare prima nell’applicazione originale.

Cronologia snapshot, TPM, variabili firmware, Secure Boot, identificativi hardware e rete originali non vengono migrati. I dischi importati con QEMU diretto possono usare nuove variabili UEFI senza TPM. Conservare chiavi di recupero e backup indipendenti: potrebbero servire nuovi driver o una riparazione dell’avvio.

![Importazione: controllare e copiare](images/workflows/import-review.png)

## 13. Visualizzare e controllare una VM

Aprire la VM e **Connect**. Fare clic sullo schermo per inviare tastiera e mouse. **Open console** o **Open desktop** apre il visualizzatore separato. Firmware, installazione e accesso non richiedono rete guest.

Se lo schermo connesso è nero, selezionare **Wake display**. Se rimane nero dopo un riavvio o un cambio dello schermo, selezionare **Reconnect console**.

Se il mouse è impreciso in una VM libvirt Linux esistente, spegnerla, scegliere **Connect → Update console input (requires shutdown)** e riavviarla.

![Visualizzare e controllare una VM](images/workflows/connect.png)

## 14. Visualizzare da un altro computer

Lasciare VirtuFold aperto sull’host. Attivare SSH: **Enable remote viewing** nell’installer Windows, **Remote Login** su macOS o un server SSH su Linux. Sull’altro computer eseguire il comando di **Connect from another computer** con account e indirizzo dell’host e lasciarlo aperto. Usare **Generate viewing link** e aprire il collegamento privato nel browser remoto. Dura 15 minuti. **Revoke viewing links** disconnette le sessioni condivise. Non pubblicare i collegamenti.

![Visualizzare da un altro computer](images/workflows/remote-viewing.png)

## 15. Avviare il sistema installato

Spegnere il guest. Aprire **Installation media → Eject ISO**, poi **Start VM**. **Continue setup** riprende un’installazione incompleta. Per reinserire il supporto usare **Mount ISO** o **Mount installer copy**, secondo disponibilità.

![Avviare il sistema installato](images/workflows/installation-media.png)

## 16. Modificare CPU, memoria o dispositivi

Spegnere la VM, poi **Configuration → Edit hardware** o **Edit CPU and memory**. Modificare, salvare e riavviare. Salvare insieme dischi, variabili firmware e stato TPM; non cancellare il TPM per riparare l’avvio.

![Modificare CPU, memoria o dispositivi](images/workflows/hardware.png)

## 17. Creare uno snapshot

Spegnere completamente il guest e aprire **Snapshots** nella relativa scheda VM. Inserire **Snapshot name** (1–100 caratteri), ad esempio «Prima dell’aggiornamento», e scegliere **Create snapshot**. Attendere **Snapshot created.** e il punto nella tabella; **Refresh snapshots** ricarica l’elenco dopo un errore. Lasciare VirtuFold aperto durante tutte le operazioni.

Gli snapshot acquisiscono lo stato spento, senza RAM. QEMU diretto copia tutti i file propri della VM, inclusi impostazioni, dischi, variabili firmware e TPM. Scollegare prima dischi e interfacce di rete indipendenti, gestiti separatamente. Libvirt richiede attualmente un solo disco BIOS gestito senza TPM/NVRAM. Gli snapshot occupano spazio locale e non sostituiscono un backup esterno all’host.

![Creare uno snapshot](images/workflows/snapshots-create.png)

![Snapshots](images/workflows/snapshots-list.png)

## 18. Ripristinare uno snapshot

Con la VM spenta, scegliere **Restore** accanto al punto desiderato e confermare. Le modifiche successive vengono perse: dischi, impostazioni, firmware e TPM propri vengono sostituiti insieme. Attendere **Snapshot restored. Review the VM configuration before starting.**, controllare **Configuration** e avviare. Non eliminare o rigenerare mai il TPM per riparare l’avvio.

Se un’operazione fallisce, mantenere la VM spenta, leggere l’errore e usare **Refresh snapshots**. Conservare i file esistenti e i backup indipendenti prima di tentare il recupero.

![Ripristinare uno snapshot](images/workflows/snapshots-restore.png)

## 19. Eliminare uno snapshot

Spegnere la VM, scegliere **Delete** accanto al punto non più necessario e confermare l’eliminazione definitiva. Attendere **Snapshot deleted. Your current VM is retained.** La VM attuale resta; il punto eliminato non può più essere ripristinato.

![Eliminare uno snapshot](images/workflows/snapshots-delete.png)

## 20. Creare una rete virtuale

Aprire **Virtual Networks → Create**. Inserire nome e intervallo privato, ad esempio `10.40.0.0/16`. Selezionare **Create VNet**. Evitare gli intervalli LAN e VPN.

![Creare una rete virtuale](images/workflows/create-vnet.png)

## 21. Creare una sottorete

Aprire **Subnets → Create**. Scegliere VNet padre, nome e intervallo incluso, come `10.40.1.0/24`. **Internet · shared NAT / DHCP** permette accesso in uscita; **Isolated** crea una rete privata. Le reti isolate QEMU dirette richiedono indirizzi statici. Selezionare **Create subnet**.

![Creare una sottorete](images/workflows/create-subnet.png)

## 22. Aggiungere una scheda di rete

Se disponibile, aprire **Network interfaces**, indicare nome, modello e rete, poi **Create network interface**. Collegarla a una VM spenta. Scollegarla prima di modificarla o eliminarla. Usare **Configuration** per le NIC proprie della VM.

![Aggiungere una scheda di rete](images/workflows/network-interfaces.png)

## 23. Aggiungere un disco dati

Aprire **Disks → Create**, scegliere capacità e **Create data disk**. Aprire il disco, scegliere una **Target VM** spenta e **Attach disk**. Avviare e inizializzare il disco nel guest. Scollegare conserva i dati; **Delete disk** elimina definitivamente un disco scollegato.

![Aggiungere un disco dati](images/workflows/create-data-disk.png)

## 24. Avviare, spegnere o rimuovere una VM

Aprire la VM. Usare **Start VM**, **Shut down** o **Reboot VM**. **Reset VM** è immediato e può perdere lavoro non salvato. Per rimuovere, spegnere e **Remove VM**. Vengono eliminati dischi propri, firmware e TPM; dischi indipendenti e ISO originale restano.

Eliminare una VM QEMU diretta elimina anche i suoi snapshot locali. Con libvirt, i riferimenti agli snapshot possono bloccare la rimozione dello storage; eliminare solo i punti non più necessari prima di riprovare.

![Avviare, spegnere o rimuovere una VM](images/workflows/vm-overview.png)

## 25. Cambiare aspetto

In **Settings** scegliere **Dark**, **Light** o **High contrast**, oppure usare il pulsante del tema in alto.

![Cambiare aspetto](images/workflows/appearance.png)

## 26. Usare il terminale e OpenTofu

OpenTofu è incluso nel programma di installazione e disponibile nel terminale VirtuFold; non serve un’installazione separata. Scegliere l’**icona del terminale** nell’intestazione (**Open terminal**), una **Sample configuration**, poi **Start terminal**. È una vera shell dell’host, eseguita con il proprio account e con accesso a file e programmi. Ogni esempio viene copiato in un nuovo spazio persistente senza sovrascrivere un laboratorio esistente.

Per una VM, creare `terraform.tfvars` con `iso_path` assoluto e un `accelerator` disponibile. Eseguire `tofu init`, `tofu validate`, `tofu plan -out=lab.plan`, controllare il piano e usare `tofu apply lab.plan`. **Refresh resources** aggiorna il portale, aggiornato anche periodicamente durante la connessione. Avviare la VM BIOS creata dal portale e installare il sistema.

Conservare spazio di lavoro, stato e file di blocco per i piani successivi. Le modifiche alla definizione richiedono la sostituzione; l’esempio VM usa `prevent_destroy`. Per rimuovere un laboratorio usa e getta, spegnere la VM, rimuovere esplicitamente la protezione, controllare un piano di distruzione e applicarlo. I dati propri della VM vengono eliminati definitivamente. Chiudere la shell può interrompere i comandi; controllare inventario e stato prima di riprovare. Il terminale è riservato al proprietario e non è accessibile tramite link di visualizzazione guest.

Consultare [comandi, risorse supportate e limiti di recupero](examples/README.md) ed esempi eseguibili di [rete](examples/network-only/main.tf) e [VM/rete](examples/network-vm/main.tf).

![Usare il terminale e OpenTofu](images/workflows/terminal.png)

## 27. Distribuire un laboratorio completo con due VM

Su Linux usare **VirtuFold (QEMU)**; su Windows/macOS usare il backend QEMU diretto. Nel terminale scegliere **Two VMs: OS setup and checks (direct QEMU)**. Creare `terraform.tfvars` con `ssh_public_key` (solo la chiave pubblica) e un `accelerator` disponibile, quindi eseguire init, validate, plan e apply.

L’esempio scarica un’immagine Ubuntu con checksum fissato, crea `web` e `worker` e configura sistema operativo, utenti e indirizzi statici con cloud-init. I controlli richiedono SSH autenticato e HTTP; Worker verifica la connessione a Web sulla sottorete isolata. Ogni VM dispone anche di una propria connessione NAT in uscita. Un errore conserva VM e stato per l’ispezione. `tofu output lab` mostra disponibilità ed endpoint SSH locali.

Esaminare e applicare un piano di distruzione; queste VM vengono arrestate correttamente prima della cancellazione. Conservare configurazione, stato e file di blocco. Consultare le [istruzioni e il ripristino](examples/README.md#fully-automated-two-vm-lab) e la [configurazione eseguibile](examples/two-vm-lab/main.tf). La configurazione automatica richiede attualmente QEMU diretto; l’esempio ISO resta disponibile con libvirt.

I nuovi spazi di lavoro con due VM rilevano l’ultima Ubuntu LTS supportata e salvano URL datato e checksum in `ubuntu-lts.auto.tfvars.json`. Apply scarica e verifica automaticamente l’immagine. Gli spazi esistenti mantengono la versione fissata; riconnettersi non sostituisce i sistemi guest. Rilevamento e primo download richiedono Internet.

![OpenTofu two-VM lab](images/workflows/automated-lab.png)
