# Guide utilisateur VirtuFold

[English](en.md) · [Français](fr.md) · [Español](es.md) · [Italiano](it.md) · [Deutsch](de.md)

VirtuFold propose un parcours de type portail cloud pour les VM : créer ou importer, configurer, démarrer et se connecter, protéger et restaurer, puis automatiser. Réseaux, disques et images système servent ces VM. Les services cloud gérés plus larges relèvent du projet distinct [Hearthplane](https://github.com/CodeDriveRepeat/Hearthplane). Voir le [parcours VM](vm-workflow.md) et le [périmètre du produit](../product-scope.md) (en anglais).

Les noms des boutons correspondent à l’interface anglaise. Certaines options dépendent de l’ordinateur et du runtime installé.

Sous Linux, choisissez **VirtuFold (QEMU)** pour les écrans de matériel et réseau présentés ici. Le lanceur **VirtuFold** habituel conserve vos VM libvirt existantes.

Les captures montrent des ressources d’exemple dans l’interface anglaise. Les commandes disponibles peuvent varier selon l’hôte.

La version **0.3.8-beta.3** inclut le terminal local, OpenTofu et la configuration automatique du laboratoire Ubuntu LTS. **VM overview → Host capacity** affiche les ressources disponibles pour le déploiement. Dans **Settings → Minimum host reserve**, les valeurs par défaut sont **2048 MiB de RAM, 0 processeur logique et 5 GiB de disque**. Adaptez-les à votre hôte avant le déploiement.

## 1. Ouvrir VirtuFold

Ouvrez VirtuFold depuis le menu Démarrer Windows, le menu des applications Linux ou Applications sur macOS. **VM overview** affiche vos ressources. **Refresh host** actualise l’affichage.

![Ouvrir VirtuFold](images/workflows/lab-overview.png)

Consultez [la capacité et la réserve minimale de l’hôte](host-reserve.md) avant de créer d’autres VM (guide en anglais).

## 2. Choisir ou télécharger une ISO

Ouvrez **Images → Find latest releases**, choisissez un système et **Download**. Attendez **Use ISO**. Vous pouvez aussi utiliser **Browse** ou **Use existing ISO** pendant la création. Sous Windows, le chemin proposé utilise votre dossier Downloads.

![Choisir ou télécharger une ISO](images/workflows/images.png)

## 3. Créer une VM

Ouvrez **Virtual Machines → Create**. Dans **Basics**, indiquez nom, profil invité, processeurs et mémoire. Choisissez explicitement un accélérateur disponible ; **TCG** est plus lent.

![Créer une VM](images/workflows/create-basics.png)

## 4. Choisir le firmware

Pour Windows 11, gardez Secure Boot et TPM 2.0 activés. Si le profil est indisponible, suivez le message de prérequis. Commencez avec 4 processeurs, 8192 MiB de RAM et un disque de 64 GiB.

![Choisir le firmware](images/workflows/create-firmware.png)

## 5. Choisir les disques

Réglez **System disk (GiB)** et un contrôleur compatible avec l’invité. Gardez le contrôleur proposé sauf si l’invité possède le pilote d’un autre.

![Choisir les disques](images/workflows/create-disks.png)

## 6. Choisir le réseau de la VM

Choisissez **Offline**, **Internet (NAT)** ou un sous-réseau partagé. Ajoutez des cartes réseau si nécessaire. Les VM devant communiquer doivent utiliser le même sous-réseau.

![Choisir le réseau de la VM](images/workflows/create-networking.png)

## 7. Choisir le matériel

Choisissez l’affichage et le matériel disponible. Gardez le TPM pour Windows 11. Les paramètres pris en charge peuvent être modifiés lorsque la VM est arrêtée.

![Choisir le matériel](images/workflows/create-hardware.png)

## 8. Choisir le support d’installation

Dans **Installation**, choisissez votre ISO ou une image téléchargée. Dans **Review + create**, vérifiez les paramètres puis **Create and start installation**. **Create without starting** permet de préparer la VM sans démarrer.

![Choisir le support d’installation](images/workflows/create-installation.png)

## 9. Vérifier et démarrer l’installation

Vérifiez nom, disque, réseau et ISO, puis **Create and start installation**. Terminez l’installation dans la console. Installez uniquement sur le nouveau disque virtuel.

![Vérifier et démarrer l’installation](images/workflows/create-review.png)

## 10. Importer : choisir la source

Ouvrez **Virtual Machines → Import**. Dans **Source**, indiquez le chemin absolu **Source file on host** sur l’ordinateur exécutant VirtuFold et un **Imported VM name**. Arrêtez complètement la VM source et laissez-la arrêtée jusqu’à la fin. Une suspension ou un état sauvegardé ne suffit pas.

![Importer : choisir la source](images/workflows/import-source.png)

## 11. Importer : configurer la destination

Choisissez **Next → Destination**. Un fichier `.vbox` fournit processeurs, mémoire, BIOS et contrôleur IDE/SATA. Pour un disque seul, choisissez processeurs, mémoire, firmware et contrôleur compatibles avec l’invité. Avec QEMU direct, choisissez un **Accelerator** disponible ; la VM importée est déconnectée du réseau. Avec libvirt, choisissez **Virtual network** ; les disques seuls utilisent BIOS et SATA/VirtIO, et IDE nécessite QEMU direct.

![Importer : configurer la destination](images/workflows/import-destination.png)

## 12. Importer : vérifier et copier

Choisissez **Next → Review + import**. Vérifiez les paramètres, confirmez l’arrêt de la source et sélectionnez **Import a copy**. Laissez VirtuFold ouvert pendant la conversion. L’original reste en place ; la copie s’ouvre dans **Overview**. Vérifiez **Configuration**, configurez le réseau puis démarrez. En cas d’échec, lisez l’erreur et corrigez la configuration ; les saisies valides restent disponibles.

Sources acceptées : VirtualBox `.vbox` ou `.vdi` autonome, Hyper-V `.vhd`/`.vhdx`, VMware `.vmdk` monolithique autonome. Un `.vbox` exige BIOS, un seul VDI autonome référencé par un chemin relatif dans son dossier, IDE/SATA et aucun TPM. Les configurations `.vmx`, `.vmcx`, OVA/OVF, états sauvegardés, chaînes de snapshots/checkpoints, VMDK répartis et conteneurs chiffrés ne sont pas pris en charge. Consolidez ou déchiffrez d’abord dans l’application source.

L’historique des snapshots, le TPM, les variables du firmware, Secure Boot, les identifiants matériels et le réseau source ne sont pas migrés. Les disques importés avec QEMU direct peuvent utiliser de nouvelles variables UEFI sans TPM. Gardez les clés de récupération et des sauvegardes indépendantes : des pilotes ou le démarrage peuvent nécessiter une réparation.

![Importer : vérifier et copier](images/workflows/import-review.png)

## 13. Afficher et contrôler une VM

Ouvrez la VM puis **Connect**. Cliquez sur l’écran pour envoyer clavier et souris. **Open console** ou **Open desktop** ouvre le visualiseur séparé. Le firmware, l’installation et la connexion restent accessibles sans réseau invité.

Si l’écran connecté reste noir, choisissez **Wake display**. S’il reste noir après un redémarrage ou un changement d’affichage, choisissez **Reconnect console**.

Si la souris est imprécise dans une VM libvirt Linux existante, arrêtez la VM, choisissez **Connect → Update console input (requires shutdown)**, puis redémarrez-la.

![Afficher et contrôler une VM](images/workflows/connect.png)

## 14. Afficher depuis un autre ordinateur

Laissez VirtuFold ouvert sur l’hôte. Activez SSH : **Enable remote viewing** dans l’installation Windows, **Remote Login** sur macOS, ou un serveur SSH sous Linux. Sur l’autre ordinateur, exécutez la commande de **Connect from another computer** avec le compte et l’adresse de l’hôte et laissez-la ouverte. Choisissez **Generate viewing link** puis ouvrez ce lien privé dans le navigateur distant. Il expire après 15 minutes. **Revoke viewing links** déconnecte les invités. Ne publiez pas ces liens.

![Afficher depuis un autre ordinateur](images/workflows/remote-viewing.png)

## 15. Démarrer le système installé

Arrêtez l’invité. Ouvrez **Installation media → Eject ISO**, puis **Start VM**. **Continue setup** reprend une installation inachevée. Pour remettre le support, utilisez **Mount ISO** ou **Mount installer copy**, selon l’option proposée.

![Démarrer le système installé](images/workflows/installation-media.png)

## 16. Modifier processeurs, mémoire ou périphériques

Arrêtez la VM, puis **Configuration → Edit hardware** ou **Edit CPU and memory**. Modifiez, enregistrez puis redémarrez. Sauvegardez ensemble disques, variables du firmware et état TPM ; ne supprimez jamais le TPM pour réparer un démarrage.

![Modifier processeurs, mémoire ou périphériques](images/workflows/hardware.png)

## 17. Créer un snapshot

Arrêtez complètement l’invité puis ouvrez **Snapshots** dans sa fiche VM. Saisissez **Snapshot name** (1 à 100 caractères), par exemple « Avant mise à jour », puis **Create snapshot**. Attendez **Snapshot created.** et le point de récupération dans le tableau ; **Refresh snapshots** recharge la liste après une erreur. Laissez VirtuFold ouvert pendant toute opération.

Les snapshots capturent l’état arrêté, sans RAM. QEMU direct copie tous les fichiers appartenant à la VM, dont paramètres, disques, variables du firmware et TPM. Détachez d’abord les disques et interfaces réseau indépendants, gérés séparément. Libvirt exige actuellement un seul disque BIOS géré, sans TPM/NVRAM. Les snapshots occupent du stockage local et ne remplacent pas une sauvegarde hors hôte.

![Créer un snapshot](images/workflows/snapshots-create.png)

![Snapshots](images/workflows/snapshots-list.png)

## 18. Restaurer un snapshot

VM arrêtée, choisissez **Restore** sur le point voulu et confirmez. Les changements ultérieurs sont perdus : disques, paramètres, firmware et TPM appartenant à la VM sont remplacés ensemble. Attendez **Snapshot restored. Review the VM configuration before starting.**, vérifiez **Configuration** puis démarrez. Ne supprimez ni ne régénérez jamais le TPM pour réparer le démarrage.

En cas d’échec, laissez la VM arrêtée, lisez l’erreur et utilisez **Refresh snapshots**. Préservez les fichiers existants et les sauvegardes indépendantes avant toute récupération.

![Restaurer un snapshot](images/workflows/snapshots-restore.png)

## 19. Supprimer un snapshot

Arrêtez la VM, choisissez **Delete** sur le point inutile et confirmez la suppression définitive. Attendez **Snapshot deleted. Your current VM is retained.** La VM actuelle est conservée ; le point supprimé ne peut plus être restauré.

![Supprimer un snapshot](images/workflows/snapshots-delete.png)

## 20. Créer un réseau virtuel

Ouvrez **Virtual Networks → Create**. Saisissez un nom et une plage privée, par exemple `10.40.0.0/16`. Cliquez **Create VNet**. Évitez les plages du réseau local ou du VPN.

![Créer un réseau virtuel](images/workflows/create-vnet.png)

## 21. Créer un sous-réseau

Ouvrez **Subnets → Create**. Choisissez le VNet parent, un nom et une plage incluse, par exemple `10.40.1.0/24`. **Internet · shared NAT / DHCP** donne accès à Internet ; **Isolated** crée un réseau privé. Les réseaux isolés QEMU directs demandent des adresses statiques. Cliquez **Create subnet**.

![Créer un sous-réseau](images/workflows/create-subnet.png)

## 22. Ajouter une carte réseau

Si disponible, ouvrez **Network interfaces**, indiquez nom, modèle et réseau, puis **Create network interface**. Attachez-la à une VM arrêtée. Détachez-la avant modification ou suppression. Pour les cartes propres à une VM, utilisez **Configuration**.

![Ajouter une carte réseau](images/workflows/network-interfaces.png)

## 23. Ajouter un disque de données

Ouvrez **Disks → Create**, choisissez la capacité puis **Create data disk**. Ouvrez le disque, choisissez une VM arrêtée dans **Target VM** et **Attach disk**. Démarrez l’invité et initialisez le disque dans son système. Détacher conserve les données ; **Delete disk** supprime définitivement un disque détaché.

![Ajouter un disque de données](images/workflows/create-data-disk.png)

## 24. Démarrer, arrêter ou supprimer une VM

Ouvrez la VM. Utilisez **Start VM**, **Shut down** ou **Reboot VM**. **Reset VM** est immédiat et peut perdre le travail non enregistré. Pour supprimer, arrêtez la VM puis **Remove VM** : ses disques propres, firmware et TPM sont supprimés. Les disques indépendants et l’ISO originale restent.

Supprimer une VM QEMU directe supprime aussi ses snapshots locaux. Avec libvirt, les références aux snapshots peuvent bloquer la suppression du stockage ; supprimez uniquement les points devenus inutiles avant de réessayer.

![Démarrer, arrêter ou supprimer une VM](images/workflows/vm-overview.png)

## 25. Changer l’apparence

Ouvrez **Settings** et choisissez **Dark**, **Light** ou **High contrast**, ou utilisez le bouton de thème en haut.

![Changer l’apparence](images/workflows/appearance.png)

## 26. Utiliser le terminal et OpenTofu

OpenTofu est inclus dans le programme d’installation et disponible dans le terminal VirtuFold ; aucune installation séparée n’est nécessaire. Choisissez l’**icône du terminal** dans l’en-tête (**Open terminal**), un **Sample configuration**, puis **Start terminal**. Ce vrai shell hôte s’exécute avec votre compte et peut accéder à vos fichiers et programmes. Chaque exemple est copié dans un nouveau dossier persistant sans écraser un laboratoire existant.

Pour une VM, créez `terraform.tfvars` avec un `iso_path` absolu et un `accelerator` disponible. Exécutez `tofu init`, `tofu validate`, `tofu plan -out=lab.plan`, vérifiez puis lancez `tofu apply lab.plan`. **Refresh resources** recharge le portail, également actualisé périodiquement pendant la connexion. Démarrez la VM BIOS créée depuis le portail et installez son système.

Conservez le dossier, l’état et le fichier de verrouillage pour les prochains plans. Modifier une définition exige un remplacement ; l’exemple VM utilise `prevent_destroy`. Pour supprimer un laboratoire jetable, arrêtez sa VM, retirez explicitement cette protection, vérifiez un plan de destruction puis appliquez-le. Les données appartenant à la VM sont définitivement supprimées. Fermer le shell peut interrompre les commandes ; vérifiez inventaire et état avant de réessayer. Seul le propriétaire accède au terminal, jamais via les liens de visualisation invités.

Consultez les [commandes, ressources et limites de récupération](examples/README.md) et les exemples exécutables [réseau](examples/network-only/main.tf) et [VM/réseau](examples/network-vm/main.tf).

![Utiliser le terminal et OpenTofu](images/workflows/terminal.png)

## 27. Déployer un laboratoire complet de deux VM

Sous Linux, utiliser **VirtuFold (QEMU)** ; sous Windows/macOS, utiliser le moteur QEMU direct. Dans le terminal, choisir **Two VMs: OS setup and checks (direct QEMU)**. Renseigner `ssh_public_key` (uniquement la clé publique) et un `accelerator` disponible dans `terraform.tfvars`, puis exécuter init, validate, plan et apply.

L’exemple télécharge une image Ubuntu avec une somme de contrôle fixée, crée `web` et `worker`, puis configure le système, les comptes et les adresses statiques avec cloud-init. Les contrôles exigent SSH authentifié et HTTP ; Worker vérifie sa connexion à Web sur le sous-réseau isolé. Chaque VM dispose aussi de sa propre connexion NAT sortante. Un échec conserve la VM et son état pour inspection. `tofu output lab` affiche la disponibilité et les points d’accès SSH locaux.

Examiner puis appliquer un plan de destruction ; ces VM s’arrêtent proprement avant suppression. Conserver la configuration, l’état et le fichier de verrouillage. Voir les [instructions et la récupération](examples/README.md#fully-automated-two-vm-lab) et la [configuration exécutable](examples/two-vm-lab/main.tf). L’installation automatique exige actuellement QEMU direct ; l’exemple ISO reste disponible avec libvirt.

Les nouveaux espaces de travail à deux VM recherchent la dernière Ubuntu LTS prise en charge et enregistrent l’URL datée et la somme de contrôle dans `ubuntu-lts.auto.tfvars.json`. Apply télécharge et vérifie l’image automatiquement. Les espaces existants conservent leur version ; une reconnexion ne remplace aucun invité. La recherche et le premier téléchargement nécessitent Internet.

![OpenTofu two-VM lab](images/workflows/automated-lab.png)
