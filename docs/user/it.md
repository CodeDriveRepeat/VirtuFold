# Manuale utente di VirtuFold

[English](en.md) · [Français](fr.md) · [Español](es.md) · [Italiano](it.md) · [Deutsch](de.md)

**Nuovo nome VirtuFold, 2026-12-20:** questo manuale descrive il candidato sorgente 0.3.2-beta.1. Nessuna versione VirtuFold è stata pubblicata. La bozza privata Veyra 0.3.1-beta.1 e gli artefatti verificati conservano nomi e byte originali. La qualificazione resta **NO-GO per la pubblicazione**. Percorsi e identificatori usano ora VirtuFold/virtufold; i dati precedenti di Veyra non vengono migrati. Le schermate precedenti conservano il vecchio nome. Consultare lo [stato della documentazione](../README.md).

Verificato il 2026-12-20. VirtuFold gestisce macchine virtuali, reti e dischi **reali**. Linux usa libvirt di sistema e QEMU/KVM; i pacchetti Windows/macOS includono QEMU diretto. Le conferme possono autorizzare modifiche o cancellazioni dei dati degli ospiti.

Le schermate mostrano l'interfaccia reale con dati fittizi di documentazione, non computer personali né prove di qualificazione. I nomi dei controlli restano in inglese: questo manuale non traduce l'interfaccia.

## Installazione e avvio

Usare i candidati soltanto nell'ambiente di verifica approvato. Non aggirare gli avvisi di sicurezza del sistema. La verifica nativa, le firme e la notarizzazione restano aperte. Confrontare i download con il file `SHA256SUMS` della stessa versione; un checksum non certifica l'identità del firmatario.

La compilazione Linux produce `virtufold_0.3.2~beta1_amd64.deb` (Version Debian `0.3.2~beta1`). È il nome di un candidato, non di un download disponibile.

```sh
sudo apt install ./virtufold_0.3.2~beta1_amd64.deb
```

Avviare **VirtuFold** dal menu delle applicazioni. Il comando di installazione non prova che il pacchetto sia pubblicato o qualificato per il proprio sistema.

### Windows

Il candidato `VirtuFold-0.3.2-beta.1-Windows-x64.exe` installa per l'utente in `%LOCALAPPDATA%\Programs\VirtuFold`. Non richiede un'installazione amministrativa per tutto il sistema. Avviare **VirtuFold** da Start. Node e QEMU sono inclusi; non installare libvirt. L'opzione **Open VirtuFold when I sign in** è inizialmente disattivata. Attivarla solo se desiderato; per disabilitarla usare i controlli di avvio di Windows.

### macOS

Scegliere `VirtuFold-0.3.2-beta.1-macOS-x86_64.pkg` per Intel oppure `VirtuFold-0.3.2-beta.1-macOS-arm64.pkg` per Apple Silicon. Il pacchetto installa **VirtuFold.app** in `/Applications`, con Node e QEMU. Avviare da Applicazioni. Per l'avvio al login usare volontariamente gli Elementi login del sistema; rimuovere la voce per disattivarlo. Firma, notarizzazione e installazione nativa non sono qualificate.

### Funzioni Windows/macOS e limiti

Aprire **Virtual Machines → Install from ISO**. Indicare nome, percorso assoluto dell'ISO, CPU, memoria e capacità del disco. Scegliere esplicitamente **Offline** oppure **Internet (NAT)** in **Virtual network** e un **Accelerator** disponibile. L'app verifica se WHPX su Windows x64 e HVF sui Mac Intel compatibili possono essere inizializzati; **TCG** è emulazione software, particolarmente lenta su Mac ARM con ospiti x86. Non esiste un ripiego automatico: un acceleratore non disponibile impedisce la creazione o l'avvio.

Dopo la creazione, avviare la VM. Si apre una finestra QEMU nativa; non è previsto un pulsante separato **Open console**. Installare l'ospite, spegnerlo, espellere l'ISO e riavviare dal disco. È disponibile soltanto il profilo Linux BIOS; Windows 11, UEFI/Secure Boot e TPM non sono qualificati.

I file sono in `~/VMs/VirtuFold`, oppure `%USERPROFILE%\VMs\VirtuFold` su Windows. La rimozione di una VM spenta elimina profilo, disco di sistema e copia privata dell'ISO; conserva l'ISO originale. **Offline** non aggiunge una scheda di rete. **Internet (NAT)** consente traffico in uscita tramite QEMU, senza una rete condivisa fra VM o selezione della scheda fisica. Reti personalizzate, dischi dati separati e spazi temporanei richiedono Linux.

**Reset VM** esegue un reset immediato dopo conferma e può perdere dati non salvati. **Shut down** richiede lo spegnimento ordinato, che dipende dall'ospite. Un supervisore separato mantiene gli ospiti QEMU durante il riavvio del gestore; il gestore si riconnette e legge lo stato. Lo stato di proprietà **Unknown** blocca operazioni incompatibili: conservare l'errore e controllare i log, senza cancellare i lock manualmente. Il recupero nativo resta da qualificare. Un'importazione ISO non blocca le operazioni di accensione e spegnimento delle altre VM.

### Preparazione dalle sorgenti su Linux

Servono Node **22.24.0**, `qemu-system-x86`, `qemu-utils`, `libvirt-daemon-system`, `libvirt-clients`, `python3-libvirt`, `iproute2`, `virt-viewer`, `xdg-utils` e `dnsmasq-base`. Occorrono KVM disponibile, accesso del normale utente a `qemu:///system`, pool di directory `default` attivo e rete attiva per un ospite connesso. Chiedere all'amministratore di configurare l'accesso necessario; non disattivare le protezioni dell'host e non eseguire il servizio come root.

Da `apps/desktop`, usare `nvm use` se nvm è installato, quindi:

```sh
npm ci
npm run build
npm start
```

Aprire [VirtuFold locale](http://127.0.0.1:1422). `npm run dev` compila e avvia lo stesso servizio reale. Tenere il servizio in esecuzione; chiudere il browser non spegne gli ospiti. Non esporre il servizio a Internet.

### Icona e avvio facoltativo al login

`npm run install-launcher` crea un'icona nel menu Linux; per le sorgenti Windows/macOS crea file di comando sul desktop. Questi launcher di sviluppo richiedono Node e la stessa posizione del checkout; sono diversi dai launcher dei pacchetti.

Attivare con `npm run install-launcher -- --autostart`, disattivare con `npm run install-launcher -- --disable-autostart`. Nel pacchetto Linux usare `/opt/virtufold/node /opt/virtufold/scripts/launcher.mjs --autostart` o `--disable-autostart`. Si tratta di avvio al login dell'utente, non prima del login. Una sola istanza può usare la porta 1422.

## Individuare le risorse

![Panoramica con dati di laboratorio fittizi](images/overview.png)

**Lab Overview** mostra le risorse; **Refresh host** ne rilegge lo stato. In **Virtual Machines** cercare per nome/rete e filtrare per stato. La presenza di una VM libvirt non significa che VirtuFold possieda tutti i suoi file. Usare i controlli persistenti di VirtuFold per installazione e rimozione.

## Creare rete e subnet su Linux

![Modulo delle reti](images/networks.png)

1. In **Virtual Networks**, compilare **VNet name** e **VNet address space (CIDR)**, per esempio `192.168.180.0/24`, quindi **Create VNet**. Evitare sovrapposizioni con LAN, VPN e altre reti virtuali.
2. In **Subnets**, scegliere **Parent VNet**, **Subnet name** univoco e **Subnet (CIDR)** contenuta nell'intervallo del padre.
3. **Internal · guests and host only** consente comunicazioni tra ospiti e host senza inoltro verso l'esterno; non protegge l'host dagli ospiti. **Internet · NAT** abilita l'uscita, senza pubblicare automaticamente i servizi degli ospiti.
4. Per NAT, **Host routing table** segue le rotte dell'host; **Outbound NIC** limita l'inoltro a quella scheda. Una disconnessione può interrompere la connettività.
5. Selezionare **Create subnet**, verificare rete effettiva e stato, quindi scegliere quella rete nella creazione della VM.

Ogni subnet ha una rete libvirt separata con gateway dell'host e DHCP. Non vengono configurate automaticamente rotte fra subnet. Le VM collegate impediscono la rimozione. Rimuovere prima le subnet figlie e poi la VNet vuota. **Resume removal** riprende una rimozione interrotta; **Recovery required** richiede verifica dell'identità prima di cancellare.

## Installare una VM persistente da ISO su Linux

![Modulo di installazione della VM](images/vms.png)

1. Procurarsi un'ISO Linux x86-64 compatibile dal produttore e verificarne il download. Il flusso usa BIOS e rete VirtIO; non qualifica UEFI, TPM o Windows 11.
2. In **Virtual Machines → Install from ISO**, inserire **VM name** univoco e percorso assoluto di **Installer ISO**.
3. Scegliere esplicitamente **Virtual network**, senza valore predefinito. Impostare CPU, memoria in MiB e disco in GiB lasciando risorse all'host. Lasciare vuoto **Serial port (optional)** nell'uso normale: è un'impostazione avanzata per un collettore localhost.
4. **Create persistent VM** crea disco e copia privata dell'ISO nel pool predefinito, senza modificare l'originale.
5. **Start VM**, poi **Open console**: completare l'installazione nel visualizzatore separato, scegliendo il nuovo disco virtuale e non un dispositivo dell'host.
6. Spegnere l'ospite. Nello stato **shut off**, usare **Eject ISO** e poi **Start VM** per l'avvio dal disco.
7. **Reboot VM** e **Shut down** dipendono dal supporto dell'ospite. Attendere e controllare con **Refresh VMs** o **Refresh host**.

Definizioni e dischi persistenti sopravvivono alla chiusura del browser. Rimuovere una VM spenta elimina disco di sistema e copia privata dell'ISO, non l'ISO originale o i dischi dati separati. Eseguire un backup prima della rimozione. Non usare dischi gestiti come immagini di base di altri dischi e non gestirli contemporaneamente con altri strumenti.

## Dischi dati su Linux

![Controlli dei dischi dati persistenti](images/disks.png)

1. In **Disks**, scegliere **Capacity (GiB)** e **Create data disk**. QCOW2 è sparso: capacità virtuale e spazio realmente occupato differiscono; il disco dell'host può comunque riempirsi.
2. Spegnere la VM VirtuFold destinazione; selezionarla in **Target VM** e usare **Attach disk**.
3. Avviare l'ospite e individuare il disco nella sua utilità. Partizionamento, formattazione e montaggio non sono automatici: verificare il disco corretto prima di formattare.
4. Spegnere prima di **Detach disk**. Scollegare conserva i dati; cancellare no.
5. **Delete disk** elimina definitivamente soltanto un disco posseduto non collegato e non necessario. I dischi dati sopravvivono alla rimozione della VM e richiedono pulizia separata.

**Default storage pool** e **Guest attachments** mostrano volumi e associazioni. **Images** elenca ISO e collegamenti CD, non è un catalogo di download. Snapshot, ridimensionamento, clonazione e backup/ripristino non sono flussi disponibili nell'interfaccia.

## Spazio temporaneo di test su Linux

I controlli avanzati creano risorse reali, non simulazioni. Le reti temporanee sono bridge L2 senza DHCP o gateway; i dischi sono QCOW2 da 64 MiB. Le VM temporanee avviano kernel/initrd forniti dall'utente con un piccolo profilo fisso e rete/disco posseduti. Non sono un'installazione da ISO.

La proprietà è tracciata per la sessione del servizio. Rimuovere prima le VM temporanee, poi dischi e reti, prima di riavviare il servizio. La rimozione arresta forzatamente la VM e ne elimina la definizione; non è uno spegnimento ordinato. Non conservarvi dati importanti. Usare normalmente il flusso persistente.

## Aspetto e accessibilità

![Impostazioni dell'aspetto](images/settings.png)

Scegliere **Dark**, **Light** o **High contrast** dal pulsante superiore o da **Settings**. La scelta è salvata localmente nel browser. Usare Tab per spostarsi fra i controlli e lo zoom del browser per ingrandire. Selezione del tema ed Escape restituiscono il focus al pulsante. Le prove limitate di tastiera/Orca non equivalgono a conformità completa o verifica di parlato udibile/Braille.

## Risoluzione dei problemi

| Sintomo | Controllo |
|---|---|
| Pagina non disponibile | Avviare il servizio e aprire la porta 1422; leggere gli errori nel terminale. |
| Porta occupata | Usare il servizio esistente o fermare il proprio processo precedente, senza terminare processi altrui. |
| Errore inventario/permessi | Verificare libvirt, KVM, pool predefinito e autorizzazioni; non aggirare le protezioni. |
| VM non avviata | Controllare memoria, spazio libero, compatibilità dell'immagine e messaggio visualizzato. |
| ISO rifiutata | Usare un percorso assoluto leggibile verso un vero file ISO regolare. |
| Ritorno all'installatore | Spegnere, espellere l'ISO e riavviare. |
| Console assente | Installare `virt-viewer` e verificare la sessione desktop. |
| Internet assente | Verificare DHCP, rotta/DNS, NAT e scheda di uscita; Internal non inoltra all'esterno. |
| Disco assente | Controllare il collegamento alla VM giusta e cercare il disco nell'ospite dopo l'avvio. |
| Rimozione/scollegamento rifiutati | Spegnere e risolvere prima i riferimenti; conservare l'errore. |
| Stato non aggiornato | Aggiornare e attendere il completamento delle operazioni ordinate dell'ospite. |

Per segnalare un problema indicare versione, sistema host, azione ed errore, eliminando nomi, percorsi e dati privati dai log e dalle schermate. Le prove Linux reali coprono installazione, avvio da disco, I/O, rete, riavvio del gestore e dell'ospite e spegnimento; non attestano produzione o compatibilità con ogni ospite. Non pulire risorse per prefisso del nome e non cancellare lock di proprietà sconosciuta: conservare l'identità esatta per il recupero.
