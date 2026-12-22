# Guía de usuario de VirtuFold

[English](en.md) · [Français](fr.md) · [Español](es.md) · [Italiano](it.md) · [Deutsch](de.md)

Los nombres de los botones corresponden a la interfaz en inglés. Algunas opciones dependen del equipo y del runtime instalado.

En Linux, elija **VirtuFold (QEMU)** para las pantallas de hardware y red de esta guía. El lanzador **VirtuFold** habitual conserva sus VM libvirt existentes.

## 1. Abrir VirtuFold

Abra VirtuFold desde Inicio en Windows, el menú de aplicaciones de Linux o Aplicaciones en macOS. **Lab Overview** muestra los recursos. **Refresh host** actualiza la vista.

![Abrir VirtuFold](images/workflows/lab-overview.png)

## 2. Elegir o descargar una ISO

Abra **Images → Find latest releases**, elija un sistema y **Download**. Espere a que aparezca **Use ISO**. También puede usar **Browse** o **Use existing ISO** al crear la VM. En Windows, la ruta de ejemplo usa su carpeta Downloads.

![Elegir o descargar una ISO](images/workflows/images.png)

## 3. Crear una VM

Abra **Virtual Machines → Create**. En **Basics**, escriba nombre, perfil, CPU y memoria. Elija explícitamente un acelerador disponible; **TCG** es más lento.

![Crear una VM](images/workflows/create-basics.png)

## 4. Elegir firmware

Para Windows 11 mantenga Secure Boot y TPM 2.0 activados. Si el perfil no está disponible, siga el mensaje de requisitos. Empiece con 4 CPU, 8192 MiB de RAM y 64 GiB de disco.

![Elegir firmware](images/workflows/create-firmware.png)

## 5. Elegir discos

Configure **System disk (GiB)** y un controlador compatible. Mantenga el recomendado salvo que el invitado tenga el controlador de otro dispositivo.

![Elegir discos](images/workflows/create-disks.png)

## 6. Elegir la red de la VM

Seleccione **Offline**, **Internet (NAT)** o una subred compartida. Agregue NIC si hace falta. Las VM que deban compartir red deben elegir la misma subred.

![Elegir la red de la VM](images/workflows/create-networking.png)

## 7. Elegir hardware

Seleccione pantalla y hardware disponible. Mantenga TPM para Windows 11. Puede cambiar las opciones compatibles con la VM apagada.

![Elegir hardware](images/workflows/create-hardware.png)

## 8. Elegir el instalador

En **Installation**, seleccione su ISO o una imagen descargada. En **Review + create**, revise y pulse **Create and start installation**. **Create without starting** permite preparar la VM sin arrancar.

![Elegir el instalador](images/workflows/create-installation.png)

## 9. Revisar e instalar

Compruebe nombre, disco, red e ISO, y pulse **Create and start installation**. Complete la instalación en la consola. Instale solo en el disco virtual nuevo.

![Revisar e instalar](images/workflows/create-review.png)

## 10. Ver y controlar una VM

Abra la VM y **Connect**. Haga clic en la pantalla para enviar teclado y ratón. **Open console** u **Open desktop** abre el visor separado. Firmware, instalación e inicio de sesión no necesitan red del invitado.

Si la pantalla conectada está negra, pulse **Wake display**. Si sigue negra después de reiniciar o cambiar la pantalla, pulse **Reconnect console**.

Si el ratón es impreciso en una VM libvirt Linux existente, apáguela, seleccione **Connect → Update console input (requires shutdown)** y vuelva a iniciarla.

![Ver y controlar una VM](images/workflows/connect.png)

## 11. Ver desde otro equipo

Mantenga VirtuFold abierto en el host. Active SSH: **Enable remote viewing** en el instalador Windows, **Remote Login** en macOS o un servidor SSH en Linux. En el otro equipo ejecute el comando de **Connect from another computer** con la cuenta y dirección del host; déjelo abierto. Pulse **Generate viewing link** y abra ese enlace privado en el otro navegador. Dura 15 minutos. **Revoke viewing links** desconecta los visores compartidos. No publique los enlaces.

![Ver desde otro equipo](images/workflows/remote-viewing.png)

## 12. Arrancar el sistema instalado

Apague el invitado. Abra **Installation media → Eject ISO** y **Start VM**. Use **Continue setup** para continuar una instalación. Para volver a insertar el medio, use **Mount ISO** o **Mount installer copy**, según la opción disponible.

![Arrancar el sistema instalado](images/workflows/installation-media.png)

## 13. Cambiar CPU, memoria o dispositivos

Apague la VM y abra **Configuration → Edit hardware** o **Edit CPU and memory**. Cambie, guarde y reinicie. Respalde juntos discos, variables de firmware y estado TPM; no borre el TPM para reparar un arranque.

![Cambiar CPU, memoria o dispositivos](images/workflows/hardware.png)

## 14. Crear una red virtual

Abra **Virtual Networks → Create**. Introduzca un nombre y un rango privado como `10.40.0.0/16`. Pulse **Create VNet**. Evite rangos de su LAN o VPN.

![Crear una red virtual](images/workflows/create-vnet.png)

## 15. Crear una subred

Abra **Subnets → Create**. Elija VNet padre, nombre y rango contenido, como `10.40.1.0/24`. Use **Internet · shared NAT / DHCP** para salida a Internet o **Isolated** para una red privada. Las redes QEMU directas aisladas necesitan IP estática. Pulse **Create subnet**.

![Crear una subred](images/workflows/create-subnet.png)

## 16. Agregar una interfaz de red

Si está disponible, abra **Network interfaces**, escriba nombre, modelo y red, y pulse **Create network interface**. Adjúntela a una VM apagada. Desconéctela antes de editar o borrar. Use **Configuration** para las NIC propias de una VM.

![Agregar una interfaz de red](images/workflows/network-interfaces.png)

## 17. Agregar un disco de datos

Abra **Disks → Create**, indique capacidad y **Create data disk**. Abra el disco, elija una **Target VM** apagada y **Attach disk**. Arranque e inicialice el disco dentro del invitado. Desconectar conserva datos; **Delete disk** borra permanentemente un disco sin adjuntar.

![Agregar un disco de datos](images/workflows/create-data-disk.png)

## 18. Arrancar, apagar o eliminar una VM

Abra la VM. Use **Start VM**, **Shut down** o **Reboot VM**. **Reset VM** es inmediato y puede perder trabajo sin guardar. Para eliminar, apague y pulse **Remove VM**. Borra sus discos propios, firmware y TPM; conserva discos independientes e ISO original.

![Arrancar, apagar o eliminar una VM](images/workflows/vm-overview.png)

## 19. Cambiar apariencia

En **Settings** elija **Dark**, **Light** o **High contrast**, o use el botón de tema superior.

![Cambiar apariencia](images/workflows/appearance.png)
