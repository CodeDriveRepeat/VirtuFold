# Guide utilisateur de VirtuFold

[English](en.md) · [Français](fr.md) · [Español](es.md) · [Italiano](it.md) · [Deutsch](de.md)

**Nouveau nom VirtuFold, 2026-12-20 :** ce manuel décrit le candidat source 0.3.2-beta.1. Aucune version VirtuFold n’est publiée. Le brouillon privé Veyra 0.3.1-beta.1 et ses artefacts vérifiés conservent leurs noms et leurs octets. La qualification reste **NO-GO pour la publication**. Les chemins et identifiants utilisent désormais VirtuFold/virtufold ; aucune migration des anciennes données Veyra n’est effectuée. Les captures antérieures conservent l’ancien nom. Voir l’[état de la documentation](../README.md).

VirtuFold permet de gérer des machines virtuelles, des réseaux et des disques locaux. Il s'adresse à toute personne souhaitant créer un laboratoire ou apprendre à administrer une infrastructure. Le moteur Linux commande de vraies ressources QEMU/KVM par libvirt système ; les paquets bêta Windows/macOS utilisent directement QEMU inclus. Lisez les confirmations : certaines actions modifient ou suppriment les données des machines invitées.

Les captures montrent l'interface réelle avec des données fictives de documentation. Les noms des boutons restent en anglais dans cette version.

## Installation et lancement

Linux utilise KVM et libvirt système. Le prototype Windows/macOS utilise QEMU x86-64 avec sélection explicite de l’accélération. Ce sont des candidats bêta dont la vérification sur chaque plateforme et la signature restent à réaliser ; cela ne signifie pas qu’un téléchargement publié ou une qualification de production existe.

Lorsque le paquet Debian/Ubuntu prévu sera disponible :

La compilation Linux produit `virtufold_0.3.2~beta1_amd64.deb` (Version Debian `0.3.2~beta1`). Ce nom désigne un candidat, pas un téléchargement disponible.

```sh
sudo apt install ./virtufold_0.3.2~beta1_amd64.deb
```

Ce nom désigne un artefact bêta prévu, sans garantir sa publication ni sa qualification sur votre système. Consultez les instructions et la somme de contrôle de la version. Après installation, ouvrez **VirtuFold** dans le menu des applications.

### Paquet candidat Windows

Lancez l’installateur candidat **VirtuFold-0.3.2-beta.1-Windows-x64.exe** fourni par le projet. Il installe l’application pour votre compte dans `%LOCALAPPDATA%\Programs\VirtuFold`, sans installation administrateur pour tout le système. Ouvrez **VirtuFold** depuis Démarrer. Node et QEMU sont inclus ; n’installez pas libvirt. L’option **Open VirtuFold when I sign in** est décochée par défaut. Cochez-la seulement si souhaité ; désactivez ensuite cette entrée avec les contrôles de démarrage Windows.

### Paquet candidat macOS

Ouvrez **VirtuFold-0.3.2-beta.1-macOS-x86_64.pkg / VirtuFold-0.3.2-beta.1-macOS-arm64.pkg**, adapté à votre architecture. Il installe **VirtuFold.app** dans `/Applications`. Lancez-la depuis Applications. Node et QEMU sont inclus. Signature, notarisation et vérification native restent en attente ; ne contournez pas un avertissement de sécurité pour une version non fiable. Pour un lancement à la connexion, ajoutez VirtuFold dans les éléments d’ouverture du système ; retirez cet élément pour désactiver l’option.

### Utilisation et limites Windows/macOS

Dans **Virtual Machines → Install from ISO**, saisissez nom et chemin absolu de l’ISO, choisissez CPU, mémoire et disque, puis **Offline** ou **Internet (NAT)** dans **Virtual network**. Créez et démarrez la VM. Une fenêtre QEMU native s’ouvre automatiquement, sans commande **Open console** séparée. Installez l’invité, arrêtez-le, éjectez l’ISO et redémarrez depuis le disque. Les fichiers sont dans `~/VMs/VirtuFold` (`%USERPROFILE%\VMs\VirtuFold` sous Windows). La suppression d’une VM arrêtée retire profil, disque système et copie privée du support ; l’ISO source reste intacte.

Choisissez explicitement un **Accelerator** disponible. Le prototype teste WHPX sous Windows x64 et HVF sur Mac Intel ; **TCG** est une émulation logicielle qui peut être lente, surtout sur Mac ARM. Une accélération indisponible bloque la création ou le démarrage, sans remplacement automatique. Les parcours natifs Windows/macOS restent à qualifier. Seul le profil invité Linux BIOS est proposé ; firmware, Secure Boot et TPM pour Windows 11 restent à qualifier.

**Offline** ne fournit aucun adaptateur réseau. **Internet (NAT)** autorise les connexions sortantes via le réseau utilisateur QEMU, sans réseau partagé entre VM ni choix d'interface physique. Réseaux/sous-réseaux personnalisés, disques secondaires et espaces temporaires nécessitent Linux libvirt. **Reset VM** réinitialise immédiatement la VM, avec confirmation car le travail non enregistré peut être perdu. **Shut down** demande un arrêt normal.

Un superviseur distinct maintient chaque invité QEMU pendant le redémarrage du gestionnaire. Le gestionnaire se reconnecte et relit l'état. Un propriétaire **Unknown** bloque les actions incompatibles ; vérifiez l'hôte et les journaux au lieu de supprimer les verrous. La qualification native après panne reste en attente. Pendant un import ISO, les commandes d'alimentation des autres VM restent disponibles.

### Installation depuis les sources (Linux)

Pour utiliser les sources, installez Node 22.24.0 et les dépendances Linux : `qemu-system-x86`, `qemu-utils`, `libvirt-daemon-system`, `libvirt-clients`, `python3-libvirt`, `iproute2`, `virt-viewer`, `xdg-utils` et `dnsmasq-base`. Activez la virtualisation matérielle dans le micrologiciel si nécessaire. Votre compte habituel doit pouvoir accéder à `qemu:///system`. Le pool de stockage répertoire `default` doit fonctionner et un réseau doit être actif. Demandez à l'administrateur de configurer ces accès. Ne lancez pas le service web en tant que root.

Depuis `apps/desktop`, exécutez `nvm use` si nvm est installé (Node 22.24.0), puis :

```sh
npm ci
npm run build
npm start
```

Ouvrez [VirtuFold localement](http://127.0.0.1:1422). Laissez le service fonctionner pendant l'utilisation. Fermer le navigateur n'arrête pas les machines virtuelles. N'exposez pas ce service local sur Internet.

### Icône et ouverture de session

Depuis les sources, `npm run install-launcher` crée une entrée dans le menu Linux. Les lanceurs de développement Windows/macOS sont des fichiers de commande sur le bureau. Node et les sources doivent rester aux mêmes emplacements. Ces lanceurs des sources sont distincts des lanceurs des paquets décrits ci-dessus.

Activez le démarrage à la connexion avec `npm run install-launcher -- --autostart`, ou désactivez-le avec `npm run install-launcher -- --disable-autostart`. Avec le paquet Linux, utilisez `/opt/virtufold/node /opt/virtufold/scripts/launcher.mjs --autostart` ou `--disable-autostart`. Cette option démarre le service à votre ouverture de session, pas avant la connexion. Un seul service peut utiliser le port 1422.

## Consulter les ressources

![Vue générale avec données fictives](images/overview.png)

**Lab Overview** présente les ressources de l'hôte. **Refresh host** actualise leur état. Dans **Virtual Machines**, recherchez un nom ou un réseau et filtrez par état. Les machines libvirt existantes peuvent apparaître avec celles créées par VirtuFold : leur présence ne signifie pas que VirtuFold possède tous leurs fichiers. Utilisez les commandes persistantes VirtuFold pour installer et supprimer ses machines.

## Réseaux et sous-réseaux (Linux)

![Formulaire de réseau](images/networks.png)

1. Ouvrez **Virtual Networks**. Indiquez **VNet name** et une plage privée **VNet address space (CIDR)**, par exemple `192.168.180.0/24`, puis **Create VNet**. Évitez les réseaux physiques, VPN et autres plages virtuelles.
2. Ouvrez **Subnets**. Choisissez **Parent VNet**, un **Subnet name** unique et un **Subnet (CIDR)** contenu dans ce VNet.
3. Choisissez **Internal · guests and host only** pour communiquer avec les invités et l'hôte sans transmission vers l'extérieur, ou **Internet · NAT** pour les connexions sortantes. Internal n'isole pas les invités de l'hôte. NAT ne publie pas automatiquement leurs services.
4. Pour NAT, **Host routing table** suit les routes de l'hôte. **Outbound NIC** limite la sortie à cette interface ; sa déconnexion peut couper l'accès.
5. Cliquez sur **Create subnet** et vérifiez parent, plage, réseau de connexion et état. Choisissez ce réseau lors de la création de la VM.

Chaque sous-réseau possède un réseau libvirt distinct, une passerelle sur l'hôte et DHCP. Les routes entre sous-réseaux ne sont pas créées automatiquement. Les VM connectées empêchent la suppression. Retirez les sous-réseaux avant le VNet vide. **Resume removal** reprend une suppression interrompue ; **Recovery required** impose de vérifier l'identité avant toute suppression.

## Installer une machine persistante depuis une ISO (Linux)

![Formulaire d'installation](images/vms.png)

1. Téléchargez et vérifiez une ISO Linux x86-64 compatible auprès de son éditeur. Le parcours actuel utilise BIOS et un réseau VirtIO. UEFI, TPM et l'installation de Windows 11 ne sont pas qualifiés ici.
2. Dans **Virtual Machines → Install from ISO**, indiquez **VM name** et le chemin local absolu **Installer ISO**.
3. Choisissez explicitement **Virtual network** ; aucun réseau n’est présélectionné. Choisissez le nombre de processeurs, la mémoire en MiB et le disque système en GiB. Gardez des ressources pour l'hôte. Laissez **Serial port (optional)** vide normalement ; ce paramètre avancé sert à un collecteur local.
4. Cliquez sur **Create persistent VM**. VirtuFold crée un disque système et une copie privée de l'ISO dans le pool par défaut. L'ISO source reste intacte.
5. Cliquez sur **Start VM**, puis **Open console**. Terminez l'installation dans la fenêtre du visualiseur. Sélectionnez le nouveau disque virtuel, jamais un périphérique de l'hôte.
6. Arrêtez l'invité. À l'état **shut off**, cliquez sur **Eject ISO**, puis **Start VM** pour démarrer sur le disque installé.
7. Utilisez **Reboot VM** ou **Shut down** selon le besoin. Les demandes d'arrêt normal dépendent de l'invité et peuvent prendre du temps. Vérifiez leur fin avec **Refresh VMs** ou **Refresh host**.

Les définitions persistantes et les disques survivent à la fermeture du navigateur. Supprimer une machine VirtuFold arrêtée supprime son disque système et sa copie de l'ISO. L'ISO source et les disques de données séparés sont conservés. Sauvegardez les données importantes avant suppression. N'utilisez pas un disque géré par VirtuFold comme image de base d'autres disques et ne le gérez pas simultanément avec un autre outil.

## Disques de données (Linux)

![Commandes des disques](images/disks.png)

1. Dans **Disks**, indiquez **Capacity (GiB)** et cliquez sur **Create data disk**. QCOW2 utilise une allocation progressive : capacité virtuelle et espace occupé diffèrent. Le stockage de l'hôte peut néanmoins se remplir plus tard.
2. Arrêtez la machine VirtuFold cible. Choisissez **Target VM**, puis **Attach disk**.
3. Démarrez l'invité. Recherchez le nouveau disque dans son outil de stockage, puis partitionnez, formatez et montez-le si nécessaire. VirtuFold ne réalise pas ces étapes dans l'invité. Vérifiez le disque choisi avant formatage.
4. Pour détacher le disque, arrêtez d'abord l'invité et cliquez sur **Detach disk**. Le détachement conserve les données.
5. **Delete disk** supprime définitivement un disque détenu et non attaché. Confirmez seulement s'il est inutile. Les disques de données survivent à la suppression de la VM et nécessitent un nettoyage séparé.

**Default storage pool** et **Guest attachments** montrent les volumes et leurs associations. **Images** affiche les volumes ISO et les lecteurs CD attachés ; ce n'est pas un catalogue de téléchargement. Les instantanés, le redimensionnement, le clonage et la sauvegarde/restauration n'ont pas de parcours actuel dans l'interface.

## Espace temporaire de test (Linux)

Les commandes avancées temporaires créent de vraies ressources. Les réseaux temporaires sont des ponts L2 isolés sans DHCP ni passerelle. Les disques font 64 MiB au format QCOW2. Les machines Linux temporaires démarrent avec un noyau/initrd fourni, un petit profil fixe et un réseau/disque temporaire sélectionné. Ce parcours sert aux tests jetables, pas à l'installation par ISO.

La propriété est suivie pendant la session du service. Supprimez d'abord les VM temporaires, puis leurs disques et réseaux avant de redémarrer le service. Supprimer une VM temporaire force son arrêt et retire sa définition ; ce n'est pas un arrêt normal. N'y conservez pas de données importantes. Pour un usage habituel, choisissez l'installation persistante.

## Apparence et accessibilité

![Réglages d'apparence](images/settings.png)

Choisissez **Dark**, **Light** ou **High contrast** avec le bouton de thème ou **Settings**. Le navigateur conserve ce choix localement. Utilisez Tab pour parcourir les commandes et le zoom du navigateur pour agrandir le texte. Les traductions du guide ne signifient pas que l'interface est traduite ou entièrement qualifiée avec les lecteurs d'écran.

## Dépannage

| Problème | Vérification |
| --- | --- |
| Page inaccessible | Lancez le service, utilisez le port 1422 et lisez les erreurs du terminal. |
| Port occupé | Ouvrez le service existant ou arrêtez votre ancienne instance. |
| Erreur d'inventaire ou d'accès | Vérifiez libvirt système, KVM, permissions et pool par défaut ; ne contournez pas les protections. |
| VM impossible à démarrer | Vérifiez mémoire, espace libre, compatibilité et message d'erreur. |
| ISO refusée | Utilisez le chemin absolu d'un vrai fichier ISO lisible. |
| Retour à l'installateur | Arrêtez, éjectez l'ISO, puis redémarrez. |
| Console absente | Vérifiez `virt-viewer` et la session graphique de l'hôte. |
| Pas d'Internet invité | Vérifiez adresse DHCP, routes/DNS, NAT et interface de sortie. Internal ne transmet pas vers l'extérieur. |
| Disque absent | Confirmez l'attachement à la bonne VM arrêtée puis inspectez les disques dans l'invité. |
| Suppression/détachement refusé | Arrêtez la VM et retirez les références ; conservez le message. |
| État ancien | Actualisez et attendez la fin de l'opération dans l'invité. |

Pour signaler un problème, indiquez version de VirtuFold, système hôte, action et erreur. Retirez noms privés, chemins et données des invités des captures partagées. Les tests Linux couvrent installation, démarrage sur disque, redémarrage invité, persistance et réseau ; ils ne garantissent pas une qualification de production ni tous les systèmes invités.
