# Guía de usuario de VirtuFold

[English](en.md) · [Français](fr.md) · [Español](es.md) · [Italiano](it.md) · [Deutsch](de.md)

VirtuFold ofrece un flujo de trabajo de estilo cloud para las VM: crear o importar, configurar, ejecutar y conectar, proteger y recuperar, y automatizar. Las redes, los discos y las imágenes del sistema sirven a esas VM. Los servicios cloud gestionados más amplios pertenecen al proyecto independiente [Hearthplane](https://github.com/CodeDriveRepeat/Hearthplane). Consulta el [flujo de VM](vm-workflow.md) y el [alcance del producto](../product-scope.md) (en inglés).

Los nombres de los botones corresponden a la interfaz en inglés. Algunas opciones dependen del equipo y del runtime instalado.

En Linux, elija **VirtuFold (QEMU)** para las pantallas de hardware y red de esta guía. El lanzador **VirtuFold** habitual conserva sus VM libvirt existentes.

Las capturas muestran recursos de ejemplo en la interfaz en inglés. Los controles disponibles pueden variar según el equipo anfitrión.

La versión **0.3.8-beta.3** incluye la terminal local, OpenTofu y la configuración automática del laboratorio Ubuntu LTS. **VM overview → Host capacity** muestra los recursos disponibles para desplegar. En **Settings → Minimum host reserve**, los valores predeterminados son **2048 MiB de RAM, 0 CPU lógicas y 5 GiB de disco**. Ajústelos para su equipo antes de desplegar.

## 1. Abrir VirtuFold

Abra VirtuFold desde Inicio en Windows, el menú de aplicaciones de Linux o Aplicaciones en macOS. **VM overview** muestra los recursos. **Refresh host** actualiza la vista.

![Abrir VirtuFold](images/workflows/lab-overview.png)

Consulte [la capacidad y la reserva mínima del host](host-reserve.md) antes de crear más VM (guía en inglés).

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

## 10. Importar: elegir el origen

Abra **Virtual Machines → Import**. En **Source**, indique la ruta absoluta **Source file on host** en el equipo que ejecuta VirtuFold y un **Imported VM name**. Apague completamente la VM de origen y manténgala apagada hasta terminar. Suspenderla o guardar su estado no es suficiente.

![Importar: elegir el origen](images/workflows/import-source.png)

## 11. Importar: configurar el destino

Elija **Next → Destination**. Un `.vbox` proporciona CPU, memoria, BIOS y controlador IDE/SATA. Para importar solo un disco, elija CPU, memoria, firmware y controlador compatibles con el invitado. En QEMU directo, elija un **Accelerator** disponible; la VM importada comienza sin red. En libvirt, elija **Virtual network**; los discos solos admiten BIOS con SATA/VirtIO, y IDE requiere QEMU directo.

![Importar: configurar el destino](images/workflows/import-destination.png)

## 12. Importar: revisar y copiar

Elija **Next → Review + import**. Revise los parámetros, confirme que el origen está apagado y pulse **Import a copy**. Mantenga VirtuFold abierto durante la conversión. El original se conserva; la copia se abre en **Overview**. Revise **Configuration**, configure la red y arranque. Si falla, lea el error y corrija los parámetros; los datos válidos del formulario se conservan.

Se admiten VirtualBox `.vbox` o `.vdi` independiente, Hyper-V `.vhd`/`.vhdx` y VMware `.vmdk` monolítico autocontenido. Un `.vbox` requiere BIOS, un único VDI independiente con ruta relativa dentro de su carpeta, IDE/SATA y ningún TPM. No se admiten configuraciones `.vmx`, `.vmcx`, OVA/OVF, estados guardados, cadenas de snapshots/checkpoints, VMDK divididos ni contenedores cifrados. Consolide o descifre primero en la aplicación de origen.

No se migran historial de snapshots, TPM, variables del firmware, Secure Boot, identificadores de hardware ni red de origen. Los discos importados con QEMU directo pueden usar variables UEFI nuevas sin TPM. Conserve claves de recuperación y copias independientes: pueden necesitarse controladores o reparación del arranque.

![Importar: revisar y copiar](images/workflows/import-review.png)

## 13. Ver y controlar una VM

Abra la VM y **Connect**. Haga clic en la pantalla para enviar teclado y ratón. **Open console** u **Open desktop** abre el visor separado. Firmware, instalación e inicio de sesión no necesitan red del invitado.

Si la pantalla conectada está negra, pulse **Wake display**. Si sigue negra después de reiniciar o cambiar la pantalla, pulse **Reconnect console**.

Si el ratón es impreciso en una VM libvirt Linux existente, apáguela, seleccione **Connect → Update console input (requires shutdown)** y vuelva a iniciarla.

![Ver y controlar una VM](images/workflows/connect.png)

## 14. Ver desde otro equipo

Mantenga VirtuFold abierto en el host. Active SSH: **Enable remote viewing** en el instalador Windows, **Remote Login** en macOS o un servidor SSH en Linux. En el otro equipo ejecute el comando de **Connect from another computer** con la cuenta y dirección del host; déjelo abierto. Pulse **Generate viewing link** y abra ese enlace privado en el otro navegador. Dura 15 minutos. **Revoke viewing links** desconecta los visores compartidos. No publique los enlaces.

![Ver desde otro equipo](images/workflows/remote-viewing.png)

## 15. Arrancar el sistema instalado

Apague el invitado. Abra **Installation media → Eject ISO** y **Start VM**. Use **Continue setup** para continuar una instalación. Para volver a insertar el medio, use **Mount ISO** o **Mount installer copy**, según la opción disponible.

![Arrancar el sistema instalado](images/workflows/installation-media.png)

## 16. Cambiar CPU, memoria o dispositivos

Apague la VM y abra **Configuration → Edit hardware** o **Edit CPU and memory**. Cambie, guarde y reinicie. Respalde juntos discos, variables de firmware y estado TPM; no borre el TPM para reparar un arranque.

![Cambiar CPU, memoria o dispositivos](images/workflows/hardware.png)

## 17. Crear un snapshot

Apague completamente el invitado y abra **Snapshots** en su panel. Introduzca **Snapshot name** (1–100 caracteres), por ejemplo «Antes de actualizar», y pulse **Create snapshot**. Espere **Snapshot created.** y el punto en la tabla; **Refresh snapshots** vuelve a cargar la lista tras un error. Mantenga VirtuFold abierto durante todas las operaciones.

Los snapshots capturan el estado apagado, sin RAM. QEMU directo copia todos los archivos propios de la VM, incluidos parámetros, discos, variables del firmware y TPM. Desconecte primero discos e interfaces de red independientes, gestionados por separado. Libvirt requiere actualmente un único disco BIOS gestionado sin TPM/NVRAM. Los snapshots consumen almacenamiento local y no sustituyen una copia fuera del equipo.

![Crear un snapshot](images/workflows/snapshots-create.png)

![Snapshots](images/workflows/snapshots-list.png)

## 18. Restaurar un snapshot

Con la VM apagada, pulse **Restore** junto al punto deseado y confirme. Se pierden los cambios posteriores: discos, parámetros, firmware y TPM propios se reemplazan juntos. Espere **Snapshot restored. Review the VM configuration before starting.**, revise **Configuration** y arranque. Nunca borre ni regenere el TPM para reparar el arranque.

Si falla una operación, mantenga la VM apagada, lea el error y use **Refresh snapshots**. Conserve los archivos existentes y las copias independientes antes de intentar recuperarla.

![Restaurar un snapshot](images/workflows/snapshots-restore.png)

## 19. Eliminar un snapshot

Apague la VM, pulse **Delete** junto al punto que ya no necesita y confirme la eliminación permanente. Espere **Snapshot deleted. Your current VM is retained.** La VM actual se conserva; el punto eliminado ya no se puede restaurar.

![Eliminar un snapshot](images/workflows/snapshots-delete.png)

## 20. Crear una red virtual

Abra **Virtual Networks → Create**. Introduzca un nombre y un rango privado como `10.40.0.0/16`. Pulse **Create VNet**. Evite rangos de su LAN o VPN.

![Crear una red virtual](images/workflows/create-vnet.png)

## 21. Crear una subred

Abra **Subnets → Create**. Elija VNet padre, nombre y rango contenido, como `10.40.1.0/24`. Use **Internet · shared NAT / DHCP** para salida a Internet o **Isolated** para una red privada. Las redes QEMU directas aisladas necesitan IP estática. Pulse **Create subnet**.

![Crear una subred](images/workflows/create-subnet.png)

## 22. Agregar una interfaz de red

Si está disponible, abra **Network interfaces**, escriba nombre, modelo y red, y pulse **Create network interface**. Adjúntela a una VM apagada. Desconéctela antes de editar o borrar. Use **Configuration** para las NIC propias de una VM.

![Agregar una interfaz de red](images/workflows/network-interfaces.png)

## 23. Agregar un disco de datos

Abra **Disks → Create**, indique capacidad y **Create data disk**. Abra el disco, elija una **Target VM** apagada y **Attach disk**. Arranque e inicialice el disco dentro del invitado. Desconectar conserva datos; **Delete disk** borra permanentemente un disco sin adjuntar.

![Agregar un disco de datos](images/workflows/create-data-disk.png)

## 24. Arrancar, apagar o eliminar una VM

Abra la VM. Use **Start VM**, **Shut down** o **Reboot VM**. **Reset VM** es inmediato y puede perder trabajo sin guardar. Para eliminar, apague y pulse **Remove VM**. Borra sus discos propios, firmware y TPM; conserva discos independientes e ISO original.

Eliminar una VM de QEMU directo también elimina sus snapshots locales. En libvirt, las referencias a snapshots pueden bloquear la eliminación del almacenamiento; elimine solo los puntos que ya no necesite antes de reintentar.

![Arrancar, apagar o eliminar una VM](images/workflows/vm-overview.png)

## 25. Cambiar apariencia

En **Settings** elija **Dark**, **Light** o **High contrast**, o use el botón de tema superior.

![Cambiar apariencia](images/workflows/appearance.png)

## 26. Usar el terminal y OpenTofu

OpenTofu está incluido en el instalador y disponible en el terminal de VirtuFold; no requiere instalación por separado. Pulse el **icono del terminal** en la cabecera (**Open terminal**), elija **Sample configuration** y **Start terminal**. Es un shell real del anfitrión, ejecutado con su cuenta y con acceso a sus archivos y programas. Cada ejemplo se copia a un nuevo espacio persistente sin sobrescribir un laboratorio existente.

Para una VM, cree `terraform.tfvars` con un `iso_path` absoluto y un `accelerator` disponible. Ejecute `tofu init`, `tofu validate`, `tofu plan -out=lab.plan`, revise el plan y ejecute `tofu apply lab.plan`. **Refresh resources** actualiza el portal, que también se actualiza periódicamente mientras está conectado. Arranque la VM BIOS creada desde el portal e instale su sistema.

Conserve el espacio de trabajo, el estado y el archivo de bloqueo para futuros planes. Los cambios de definición requieren reemplazo; el ejemplo VM utiliza `prevent_destroy`. Para eliminar un laboratorio desechable, apague su VM, retire explícitamente esa protección, revise un plan de destrucción y aplíquelo. Los datos propios de la VM se eliminan permanentemente. Cerrar el shell puede interrumpir comandos; revise inventario y estado antes de reintentar. Solo el propietario puede abrir el terminal; los enlaces de visualización de invitados no permiten acceso.

Consulte los [comandos, recursos admitidos y límites de recuperación](examples/README.md) y los ejemplos ejecutables de [red](examples/network-only/main.tf) y [VM/red](examples/network-vm/main.tf).

![Usar el terminal y OpenTofu](images/workflows/terminal.png)

## 27. Desplegar un laboratorio completo con dos VM

En Linux, usar **VirtuFold (QEMU)**; en Windows/macOS, el backend QEMU directo. En el terminal, elegir **Two VMs: OS setup and checks (direct QEMU)**. Crear `terraform.tfvars` con `ssh_public_key` (solo la clave pública) y un `accelerator` disponible; ejecutar init, validate, plan y apply.

El ejemplo descarga una imagen Ubuntu con una suma de comprobación fijada, crea `web` y `worker` y configura el sistema, las cuentas y las direcciones estáticas con cloud-init. La comprobación exige SSH autenticado y HTTP; Worker verifica su conexión con Web por la subred aislada. Cada VM tiene además su propia conexión NAT de salida. Un fallo conserva la VM y su estado para inspección. `tofu output lab` muestra la disponibilidad y los puntos SSH locales.

Revisar y aplicar un plan de destrucción; estas VM se apagan correctamente antes de borrarse. Conservar la configuración, el estado y el archivo de bloqueo. Consultar las [instrucciones y recuperación](examples/README.md#fully-automated-two-vm-lab) y la [configuración ejecutable](examples/two-vm-lab/main.tf). La configuración automática requiere actualmente QEMU directo; el ejemplo ISO sigue disponible con libvirt.

Los nuevos espacios de trabajo de dos VM detectan la última Ubuntu LTS compatible y guardan la URL fechada y su suma de comprobación en `ubuntu-lts.auto.tfvars.json`. Apply descarga y verifica la imagen automáticamente. Los espacios existentes conservan su versión; reconectar no sustituye los sistemas invitados. Se necesita Internet para detectar la versión y para la primera descarga.

![OpenTofu two-VM lab](images/workflows/automated-lab.png)
