# Guide utilisateur VirtuFold

[English](en.md) · [Français](fr.md) · [Español](es.md) · [Italiano](it.md) · [Deutsch](de.md)

Les noms des boutons correspondent à l’interface anglaise. Certaines options dépendent de l’ordinateur et du runtime installé.

Sous Linux, choisissez **VirtuFold (QEMU)** pour les écrans de matériel et réseau présentés ici. Le lanceur **VirtuFold** habituel conserve vos VM libvirt existantes.

## 1. Ouvrir VirtuFold

Ouvrez VirtuFold depuis le menu Démarrer Windows, le menu des applications Linux ou Applications sur macOS. **Lab Overview** affiche vos ressources. **Refresh host** actualise l’affichage.

![Ouvrir VirtuFold](images/workflows/lab-overview.png)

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

## 10. Afficher et contrôler une VM

Ouvrez la VM puis **Connect**. Cliquez sur l’écran pour envoyer clavier et souris. **Open console** ou **Open desktop** ouvre le visualiseur séparé. Le firmware, l’installation et la connexion restent accessibles sans réseau invité.

Si l’écran connecté reste noir, choisissez **Wake display**. S’il reste noir après un redémarrage ou un changement d’affichage, choisissez **Reconnect console**.

Si la souris est imprécise dans une VM libvirt Linux existante, arrêtez la VM, choisissez **Connect → Update console input (requires shutdown)**, puis redémarrez-la.

![Afficher et contrôler une VM](images/workflows/connect.png)

## 11. Afficher depuis un autre ordinateur

Laissez VirtuFold ouvert sur l’hôte. Activez SSH : **Enable remote viewing** dans l’installation Windows, **Remote Login** sur macOS, ou un serveur SSH sous Linux. Sur l’autre ordinateur, exécutez la commande de **Connect from another computer** avec le compte et l’adresse de l’hôte et laissez-la ouverte. Choisissez **Generate viewing link** puis ouvrez ce lien privé dans le navigateur distant. Il expire après 15 minutes. **Revoke viewing links** déconnecte les invités. Ne publiez pas ces liens.

![Afficher depuis un autre ordinateur](images/workflows/remote-viewing.png)

## 12. Démarrer le système installé

Arrêtez l’invité. Ouvrez **Installation media → Eject ISO**, puis **Start VM**. **Continue setup** reprend une installation inachevée. Pour remettre le support, utilisez **Mount ISO** ou **Mount installer copy**, selon l’option proposée.

![Démarrer le système installé](images/workflows/installation-media.png)

## 13. Modifier processeurs, mémoire ou périphériques

Arrêtez la VM, puis **Configuration → Edit hardware** ou **Edit CPU and memory**. Modifiez, enregistrez puis redémarrez. Sauvegardez ensemble disques, variables du firmware et état TPM ; ne supprimez jamais le TPM pour réparer un démarrage.

![Modifier processeurs, mémoire ou périphériques](images/workflows/hardware.png)

## 14. Créer un réseau virtuel

Ouvrez **Virtual Networks → Create**. Saisissez un nom et une plage privée, par exemple `10.40.0.0/16`. Cliquez **Create VNet**. Évitez les plages du réseau local ou du VPN.

![Créer un réseau virtuel](images/workflows/create-vnet.png)

## 15. Créer un sous-réseau

Ouvrez **Subnets → Create**. Choisissez le VNet parent, un nom et une plage incluse, par exemple `10.40.1.0/24`. **Internet · shared NAT / DHCP** donne accès à Internet ; **Isolated** crée un réseau privé. Les réseaux isolés QEMU directs demandent des adresses statiques. Cliquez **Create subnet**.

![Créer un sous-réseau](images/workflows/create-subnet.png)

## 16. Ajouter une carte réseau

Si disponible, ouvrez **Network interfaces**, indiquez nom, modèle et réseau, puis **Create network interface**. Attachez-la à une VM arrêtée. Détachez-la avant modification ou suppression. Pour les cartes propres à une VM, utilisez **Configuration**.

![Ajouter une carte réseau](images/workflows/network-interfaces.png)

## 17. Ajouter un disque de données

Ouvrez **Disks → Create**, choisissez la capacité puis **Create data disk**. Ouvrez le disque, choisissez une VM arrêtée dans **Target VM** et **Attach disk**. Démarrez l’invité et initialisez le disque dans son système. Détacher conserve les données ; **Delete disk** supprime définitivement un disque détaché.

![Ajouter un disque de données](images/workflows/create-data-disk.png)

## 18. Démarrer, arrêter ou supprimer une VM

Ouvrez la VM. Utilisez **Start VM**, **Shut down** ou **Reboot VM**. **Reset VM** est immédiat et peut perdre le travail non enregistré. Pour supprimer, arrêtez la VM puis **Remove VM** : ses disques propres, firmware et TPM sont supprimés. Les disques indépendants et l’ISO originale restent.

![Démarrer, arrêter ou supprimer une VM](images/workflows/vm-overview.png)

## 19. Changer l’apparence

Ouvrez **Settings** et choisissez **Dark**, **Light** ou **High contrast**, ou utilisez le bouton de thème en haut.

![Changer l’apparence](images/workflows/appearance.png)
